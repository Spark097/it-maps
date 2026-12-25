defineLesson("java", "J02", {
  title: "内存泄漏与 OOM：找到是谁拿着不放",
  focus: "t1, statics, eden, old, gc, dump",
  flows: [
    { name: "静态 Map 只放不删", hint: "有 GC，也收不掉", steps: [
      { at: "t1, statics", label: "场景：加了个小缓存", text: "代码里有一个 static Map，处理过的订单都放进去，想着下次能快一点。上线三天后内存溢出。②–⑥ 看原因，⑦ 是修法。" },
      { go: "t1>eden", label: "每单放进去一个", text: "请求结束，线程 1 不再用这个订单了。本来它该变成垃圾。" },
      { go: "eden>old", label: "一直活着，进了老年代", text: "Map 还指着它，所以每次回收它都算活的。", set: { old: "越来越多" } },
      { go: "statics>old", label: "静态变量指着 Map", text: "静态变量一直都在，Map 就一直在，Map 里的每个订单也一直在。" },
      { go: "gc>old", label: "回收，一个也收不掉", text: "GC 从静态变量出发，顺着走，每个订单都走得到，所以都算有用。它不知道你其实不用了。", set: { old: "满了" } },
      { go: "old>dump", label: "溢出时留下快照", text: "启动时加了 -XX:+HeapDumpOnOutOfMemoryError，就会在这一刻把整个堆写成文件。没加，就只剩一行报错。" },
      { at: "statics, old", label: "修：有上限，会过期", text: "这一步是修法。换成有大小上限和过期时间的缓存，比如 Caffeine 的 maximumSize 和 expireAfterWrite。" }
    ] },
    { name: "线程的口袋没清空", hint: "任务完了，线程还活着", steps: [
      { at: "t1, old", label: "场景：线程池里的任务", text: "任务开头往 ThreadLocal 放了一份 5MB 的数据，方便各处取用。任务做完了，内存没降。②–④ 看原因，⑤ 是修法。" },
      { go: "t1>eden", label: "放进自己的口袋", text: "ThreadLocal 的内容挂在线程身上。" },
      { at: "t1", label: "任务结束，线程没结束", text: "线程池里的线程做完一个任务，就回去等下一个。口袋里的东西没人动。" },
      { go: "gc>old", label: "收不掉", text: "活着的线程也是出发点。从它走得到那份数据，所以算有用。20 个线程就是 20 份。", set: { old: "20 份" } },
      { at: "t1", label: "修：用完就 remove", text: "这一步是修法。用完一定要清，放在 finally 里，出异常也会执行。", set: { old: "" } }
    ] }
  ],
  body: `
**这一课只讲一件事：Java 的内存泄漏，是你不用了，但还有东西指着它。查泄漏就是查「谁指着它」。**

## 先看一个问题

服务每次重启后都很好，内存慢慢涨，三天后报错：

~~~
java.lang.OutOfMemoryError: Java heap space
~~~

报错的那一行每次都不一样，有时在下单，有时在查询。**照着报错的位置去改，改了几次都没用。** 为什么？

因为报错的地方只是**最后一个来要内存的**，不是把内存占满的那个。

## 第一步：看它是怎么占满的

[[flow:0]]

GC 判断一个对象有没有用，只看一件事：**从出发点走不走得到它**。出发点主要有两种：活着的线程，和静态变量。

静态变量指着的对象，本身和别的对象一样，放在**堆**里。放在元空间里的只是类的结构。实测给静态变量放一个 50MB 的数组：老年代从 1MB 涨到 49MB，元空间几乎没变。

## 第二步：另一个常见的，ThreadLocal

[[flow:1]]

实测，20 个线程的线程池，每个任务放 5MB，任务全部做完后再回收一次：

| 写法 | 堆里还占 |
| --- | --- |
| 没有 remove | 106 MB |
| finally 里 remove | 1 MB |

除了占内存，还有更糟的：下一个任务会读到上一个用户的数据。

**想一想：** 换成每个任务都新建一个线程，不用线程池，还会泄漏吗？

> 不会。线程结束，它的口袋也一起没了。但代价是每次都要新建线程，请求一多就撑不住。所以正确的做法是用线程池加 remove。

## 第三步：怎么找到是谁

**1. 先看什么东西在涨。** 隔一段时间各看一次，比较数量：

~~~
jcmd 进程号 GC.class_histogram
~~~

实测上面的静态 Map，每处理一单放一个 1 万字节的数组：

~~~
              个数       占用
 2000 单后    12094    20449608   [B
 4000 单后    16094    40545608   [B
~~~

[B 就是 byte 数组。涨的量和单数对得上。可是**这里看不出是谁拿着它们**，几乎每个程序排第一的都是 byte 数组。

**2. 再看是谁指着它。** 这要用堆转储。提前加上启动参数：

~~~
-XX:+HeapDumpOnOutOfMemoryError
-XX:HeapDumpPath=/data/dump/
~~~

也可以随时手动要一份：

~~~
jcmd 进程号 GC.heap_dump /data/dump/now.hprof
~~~

**3. 用 Eclipse MAT 打开它**，按这个顺序看：

1. 打开 Dominator Tree，按大小排序，看最大的是哪个对象。
2. 右键，选 Path To GC Roots，看它是被谁一路指着的。
3. 走到头，通常就是你代码里的某个静态变量，或者某个线程。

两条命令都会让程序停一会儿，堆越大越久。转储文件和堆一样大，里面还有**真实的客户数据**，不要随便发给别人。

## 还有几种 OOM，不是堆满了

报错里冒号后面的字很重要，先看它：

| 冒号后面 | 哪里满了 | 先查什么 |
| --- | --- | --- |
| Java heap space | 堆 | 按上面的步骤 |
| Metaspace | 元空间 | 是不是一直在生成新的类 |
| 带 direct buffer memory | 堆外内存 | NIO、Netty 的缓冲有没有释放 |
| unable to create native thread | 线程太多 | 是不是到处 new Thread，或线程池没上限 |

**老系统要注意：** JDK 7 及以前没有元空间，类的结构放在永久代，满了报 PermGen space，要调的是 -XX:MaxPermSize。JDK 8 起，这个参数已经没有作用。

## 用到工作里

- 看到 static Map 或 static List，先问：**谁来删？** 答不上来就是隐患。
- 生产环境都加上 HeapDumpOnOutOfMemoryError。平时没有代价，出事时没有它就只能等下一次。
- 重启后内存就好了，过几天又满，不要满足于定时重启，趁还没满要一份转储。

## 练习

先自己想，再点开看答案。

### 练习 1

~~~
public class PriceService {
    private static final Map<String, Price> CACHE = new ConcurrentHashMap<>();
    public Price get(String item, LocalDateTime now) {
        return CACHE.computeIfAbsent(item + now, k -> load(item));
    }
}
~~~

商品一共只有 500 个。

**想一想：** 商品这么少，会泄漏吗？

> 会。键是「商品 + 当前时间」，每次都不一样，所以每次都新放一条，从来不会命中。缓存既没起作用，又一直在涨。键应该只用 item，再加上过期时间。看缓存先看键有多少种，不是看东西有多少种。

### 练习 2

内存溢出了，堆栈显示在生成 PDF 的那一行。同事说 PDF 库有泄漏，要换掉。

**想一想：** 证据够吗？还要看什么？

> 不够。堆栈只说明 PDF 是最后来要内存的，前面占满的可能是别人。要看堆转储里最大的是谁、被谁指着。如果最大的是某个静态 Map，换 PDF 库没有任何用。

### 练习 3

监听器这样写：

~~~
void open(Session s) {
    eventBus.register(new SessionListener(s));   // eventBus 是全局唯一的
}
void close(Session s) { s.close(); }
~~~

**想一想：** 会话都关了，为什么 Session 对象还越来越多？

> 注册进去就没有取消。eventBus 一直活着，它指着每个监听器，监听器又指着 Session，所以从出发点都走得到。close 里要把监听器取消注册。凡是「注册」「订阅」「添加」，都要想好什么时候取消。

## 小结

- 泄漏就是不用了，但还有人指着。
- 报错的位置是最后来要内存的，不是占满内存的。
- 先看什么在涨，再用堆转储看谁指着它。
- 静态集合要有上限，ThreadLocal 要 remove，注册了要取消。
`,
  terms: { "GC Roots": "回收时的出发点，主要是活着的线程和静态变量。从它们走不到的对象才会被收走。", "堆转储": "heap dump，把某一刻堆里所有对象写成一个文件。", "MAT": "Eclipse Memory Analyzer，打开堆转储、找出谁占内存的免费工具。", "永久代": "JDK 7 及以前放类信息的地方，JDK 8 起换成了元空间。" },
  sources: [
    ["JEP 122：Remove the Permanent Generation（类信息移到堆外，静态变量移到堆里）", "https://openjdk.org/jeps/122"],
    ["Java 21 Troubleshooting：Troubleshoot Memory Leaks（heap space 和 Metaspace 两种报错的含义）", "https://docs.oracle.com/en/java/javase/21/troubleshoot/troubleshooting-memory-leaks.html"],
    ["Eclipse Memory Analyzer", "https://eclipse.dev/mat/"]
  ]
});
