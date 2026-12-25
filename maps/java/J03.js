defineLesson("java", "J03", {
  title: "类加载与 jar 冲突：本地好好的，上线就报错",
  focus: "jarOld, jarNew, loader, meta, t1",
  flows: [
    { name: "两个版本，先找到的赢", hint: "启动成功，跑到那行才错", steps: [
      { at: "jarOld, jarNew", label: "场景：线上有两个版本", text: "你的代码用 2.0 编译，用到 2.0 新加的方法。线上的目录里，另一个依赖又带进来一个 1.0。②–⑥ 看原因，⑦ 是修法。" },
      { at: "t1", label: "启动成功", text: "启动时还没用到 Money 这个类，所以什么也没发现。" },
      { go: "t1>loader", label: "第一次用到 Money", text: "类是用到才加载的。这时才去找它在哪个 jar 里。" },
      { go: "loader>jarOld", label: "按顺序找，先遇到 1.0", text: "1.0 排在前面，里面有 lib.Money，找到就停，不会再看后面的 2.0。" },
      { go: "loader>meta", label: "记下 1.0 的结构", text: "以后整个程序用的都是这一份，不会再换。", set: { meta: "Money 1.0" } },
      { go: "t1>meta", label: "找新方法，没有", text: "执行到调用新方法那一行，去查 Money 有没有它。1.0 里没有，抛 NoSuchMethodError。前面的功能都正常。" },
      { at: "jarOld, jarNew", label: "修：只留一个版本", text: "这一步是修法。在构建文件里把版本写死，或排除旧的那个。不要靠调整顺序，换台机器又会变。" }
    ] },
    { name: "真正的原因只出现一次", hint: "后面的报错都是结果", steps: [
      { at: "t1, meta", label: "场景：满屏的同一个错", text: "日志里几千条 NoClassDefFoundError: Could not initialize class Config。可是 Config 明明在 jar 里。②③ 看原因，④ 是修法。" },
      { go: "loader>meta", label: "第一次用，初始化失败", text: "Config 的静态变量要读一个配置，配置写错了，抛异常。这一次报 ExceptionInInitializerError，里面带着真正的原因。", set: { meta: "Config 坏了" } },
      { go: "t1>meta", label: "以后每次直接报错", text: "JVM 记住了它坏了，不会再试，直接抛 NoClassDefFoundError。" },
      { at: "t1", label: "修：往前翻，找第一次", text: "这一步是修法。去日志最早的地方搜 ExceptionInInitializerError，看它的 Caused by。" }
    ] }
  ],
  body: `
**这一课只讲一件事：同一个类有两份时，JVM 用先找到的那份，而且找到就不再换。**

硬件底图 L03 讲过：Java 要跑到那一行才去对方法名。这一课讲：对上的是哪一个 jar 里的，由谁决定。

## 先看一个问题

本地测试全过，上线后启动也正常，只有外币订单报错：

~~~
启动成功
普通订单 ¥100
Exception in thread "main" java.lang.NoSuchMethodError:
    'java.lang.String lib.Money.format(long, java.lang.String)'
~~~

这个方法你昨天刚看过源码，**它明明在那里**。

## 第一步：看它找了哪个 jar

[[flow:0]]

实测，同一份程序，只把两个 jar 的先后换一下（JDK 21）：

| 启动命令 | 外币订单 |
| --- | --- |
| java -cp app:money-1.0.jar:money-2.0.jar | NoSuchMethodError |
| java -cp app:money-2.0.jar:money-1.0.jar | USD 100 |

所以「本地好好的」并不奇怪：本地和线上的 jar 顺序可能不同。写成 lib/* 时，Java 不保证先后。

## 第二步：查出它来自哪里

不要猜，让 JVM 自己说。两种办法：

**1. 启动时加参数**，打印每个类来自哪里（JDK 9 以后；JDK 8 及以前用 -verbose:class）：

~~~
-Xlog:class+load

输出类似：lib.Money source: file:/opt/app/lib/money-1.0.jar
~~~

**2. 在代码里临时打印：**

~~~
Money.class.getProtectionDomain().getCodeSource().getLocation()
~~~

看到 1.0，就找到了。

## 第三步：1.0 是谁带进来的

你没写过 1.0，是别的依赖带进来的。用这个命令看：

~~~
mvn dependency:tree -Dverbose -Dincludes=组名:包名
~~~

Maven 只会留一个版本，规则是**离你的项目最近的赢**，一样近就先写的赢，**不是新的赢**：

~~~
 你的项目
 ├─ A ─ B ─ money 2.0      隔了 3 层
 └─ C ─ money 1.0          隔了 2 层，它赢
~~~

最稳妥的修法是在自己的 pom 里写死版本，它优先于上面的规则：

~~~
<dependencyManagement> … money 2.0 … </dependencyManagement>
~~~

**想一想：** Maven 只留一个版本，那线上怎么还会同时有两个？

> 常见的有三种：手工往 lib 目录里丢了新 jar，旧的没删；包改过名字，Maven 把它们当成两个不同的东西；另一个包把 money 的类整个打进了自己里面。所以光看 pom 不够，要看线上实际的目录，用第二步的办法确认。

## 三个长得像的报错

| 报错 | 意思 | 先查什么 |
| --- | --- | --- |
| ClassNotFoundException | 按名字去找类，没找到 | 少了 jar，或类名写错 |
| NoClassDefFoundError | 编译时有，运行时没有；或者初始化失败过 | 少了 jar；有 Could not initialize 就往前翻日志 |
| NoSuchMethodError | 类找到了，但里面没有这个方法 | 版本不对 |

第二种里的「初始化失败过」最会骗人：

[[flow:1]]

实测连续用两次：

~~~
第1次 java.lang.ExceptionInInitializerError
第2次 java.lang.NoClassDefFoundError : Could not initialize class Fail$C
~~~

## 不止一个加载器

类加载器有好几个，分上下级。默认的规则是**先问上级，上级没有才自己找**，这叫双亲委派。它的作用是保护 JDK 自己的类：你写一个 java.lang.String，不会被用上。

它**管不了**上面的问题：两个 money 归同一个加载器管，比的只是谁排在前面。

Tomcat 里的 war 包是个例外，反过来**先找自己的 WEB-INF**，再找 Tomcat 的 lib。这样同一个 Tomcat 里的两个应用，可以各用各的版本。

## 用到工作里

- NoSuchMethodError 几乎都是版本问题，不用怀疑代码写错。
- 第一步永远是查「线上实际加载的是哪个 jar」，不是看 pom。
- 升级依赖后，跑一遍 mvn dependency:tree，和升级前比一下，看有没有顺带换掉别的版本。

## 练习

先自己想，再点开看答案。

### 练习 1

线上报 NoSuchMethodError。同事说：「不可能，我本地 IDE 里点进去能看到这个方法，编译也过了。」

**想一想：** 他的话说明了什么？没说明什么？

> 说明**编译时**用的版本有这个方法。没说明线上**运行时**加载的是同一个版本。两件事由不同的 jar 决定。要去线上用 -Xlog:class+load 或打印 getCodeSource 看实际来源。

### 练习 2

你的项目依赖 A 和 C：A 需要 json 2.15，C 需要 json 2.9，两个都隔 2 层，pom 里先写的是 C。

**想一想：** 最后用哪个版本？会出什么问题？

> 用 2.9，因为一样近时先写的赢。A 调用 2.15 才有的方法时，就会报 NoSuchMethodError，而且只在用到那个功能时才报。在自己的 pom 里把 json 写死成 2.15，再测一遍 C 的功能，因为 C 没有在新版本上验证过。

### 练习 3

服务启动后，日志里全是 NoClassDefFoundError: Could not initialize class DbConfig。同事检查了 jar，DbConfig 在里面，于是重新打包、重新部署，还是一样。

**想一想：** 哪里想错了？接下来做什么？

> 类没有丢，是它初始化时失败过。重新打包没有用。去日志里找第一次出现的 ExceptionInInitializerError，它的 Caused by 才是原因，比如某个配置项没有值。注意日志可能已经滚动，要去更早的文件里找。

## 小结

- 类用到才加载，先找到的赢，加载后不再换。
- Maven 选最近的，不是选最新的。
- 先查线上实际加载了哪个 jar，再改 pom。
- Could not initialize class 要往前翻，找第一次的原因。
`,
  terms: { "类加载器": "按类名找到 .class 文件并读进来的部件。", "classpath": "找类时按顺序看的一串目录和 jar。", "传递依赖": "你没写、由别的依赖带进来的依赖。", "双亲委派": "加载器先问上级，上级找不到才自己找，保护 JDK 自带的类。" },
  sources: [
    ["Maven：Introduction to the Dependency Mechanism（最近的赢，一样近先写的赢，dependencyManagement 优先）", "https://maven.apache.org/guides/introduction/introduction-to-dependency-mechanism.html"],
    ["Tomcat：Class Loader How-To（Web 应用先找自己的 WEB-INF）", "https://tomcat.apache.org/tomcat-10.1-doc/class-loader-howto.html"],
    ["Java 21：The java Command（类路径用 * 时，不规定 jar 的先后）", "https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html"],
    ["Java 语言规范 12.4.2：Detailed Initialization Procedure（初始化失败后，再用就抛 NoClassDefFoundError）", "https://docs.oracle.com/javase/specs/jls/se21/html/jls-12.html#jls-12.4.2"]
  ]
});
