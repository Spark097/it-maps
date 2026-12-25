defineLesson("spring", "S04", {
  title: "线程池与事务：换了线程，事务就不跟过来",
  focus: "proxy, service, tls, txm, worker, pool, repo, db",
  flows: [
    { name: "主线程回滚了，子线程的没回滚", hint: "事务绑在线程上", steps: [
      { at: "service, worker", label: "场景：并行写明细", text: "create() 上有 @Transactional。它插订单，再把 1000 条明细交给线程池并行插，然后抛异常。期望：全部回滚。实际：订单没了，明细留下了。②–⑥ 看原因，⑦ 是修法。" },
      { go: "txm>tls", label: "连接放进主线程口袋", text: "事务开始，连接绑在主线程上。口袋是每个线程一个。" },
      { go: "service>worker", label: "明细交给线程池", text: "从这里起，是另外几个线程在干活。" },
      { go: "worker>tls", label: "子线程的口袋是空的", text: "子线程里的 Mapper 也去口袋里找连接，但那是它自己的口袋，里面什么都没有。" },
      { go: "worker>pool", label: "自己另借一个连接", text: "没有事务，就每句 SQL 借一个连接，执行完自动提交，再还回去。明细已经真的写进去了。" },
      { go: "service>proxy", label: "主线程抛异常，回滚", text: "代理回滚的是主线程口袋里那个连接。子线程的早就提交了，退不回去。" },
      { at: "service, repo", label: "修：不跨线程", text: "这一步是修法。要一起成功或失败的 SQL，就放在同一个线程里，用 JDBC 批量插入来提速。1000 条用批量，通常比开线程省事得多。" }
    ] },
    { name: "任务失败了，没有任何日志", hint: "异常藏在 Future 里", steps: [
      { at: "service, worker", label: "场景：submit 之后不管", text: "executor.submit(() -> 扣库存())，扣库存抛了异常。期望：日志里有报错。实际：什么都没有，库存也没扣。②–④ 看原因，⑤ 是修法。" },
      { go: "service>worker", label: "submit 交出任务", text: "马上返回一个 Future，主线程继续往下走，不等结果。" },
      { at: "worker", label: "任务抛异常", text: "线程池接住异常，存进 Future 里，不打印。" },
      { at: "service", label: "没人去看 Future", text: "Future 没人要，异常就跟着消失了。" },
      { go: "worker>service", label: "修：get 或自己 catch", text: "这一步是修法。要结果就调用 future.get()，异常会在这时抛出来。不要结果，就在任务里自己 catch 并记日志。" }
    ] },
    { name: "事务还没提交，后台就去查了", hint: "查不到刚插的订单", steps: [
      { at: "service, worker, db", label: "场景：下单后异步发邮件", text: "create() 在事务里插订单，再调用 @Async 的 sendMail(orderId)。期望：邮件里有订单内容。实际：有时报「订单不存在」。②–④ 看原因，⑤ 是修法。" },
      { go: "repo>db", label: "插订单，还没提交", text: "事务要等方法结束才提交。" },
      { go: "service>worker", label: "交给后台线程", text: "后台线程马上就开始跑。" },
      { go: "worker>db", label: "去查订单，查不到", text: "它用的是另一个连接，看不到没提交的数据（见 D05）。跑得慢一点又能查到，所以时好时坏。" },
      { go: "txm>worker", label: "修：提交之后再触发", text: "这一步是修法。改用 @TransactionalEventListener，默认在提交之后才执行，想放到后台就再加 @Async。但提交后、发邮件前程序崩溃的话，邮件就没了。不能丢的要用 outbox，见 Y03。" }
    ] }
  ],
  body: `
**这一课只讲一件事：事务绑在线程上，活交给别的线程，就等于离开了这个事务。**

## 先看一个问题

~~~
@Transactional
public void create(Order o) {
    orderMapper.insert(o);
    for (Item i : o.items)
        executor.submit(() -> itemMapper.insert(i));   // 想快一点
    if (o.total < 0) throw new IllegalStateException();
}
~~~

抛异常后，订单回滚了，**明细却留在表里，找不到主人**。

## 第一步：事务放在哪

S02 里看到，事务管理器借到连接后，放进当前线程的「口袋」，也就是 **ThreadLocal**。它的特点是每个线程各有一份，互相看不到。

实测，主线程放进去，线程池里去取（JDK 21）：

~~~
主线程看到:   连接#1
线程池里看到: null
~~~

所以子线程里根本没有这个事务。

[[flow:0]]

那给子线程的方法也加 @Transactional 呢？它会开**自己的**事务，和主线程的是两个，照样不能一起回滚。

## 第二步：异常也不会自己跑出来

[[flow:1]]

实测输出：

~~~
主线程继续，没有任何报错
get() 才看到: java.lang.IllegalStateException: 扣库存失败
~~~

几种交任务的方式，出错时的表现不一样：

| 方式 | 异常去哪了 |
| --- | --- |
| execute() | 打印到错误输出，线程换一个新的 |
| submit() | 藏在 Future 里，get() 时才抛 |
| @Async 返回 void | 交给 AsyncUncaughtExceptionHandler，默认记一行日志 |

还有一个容易写错的地方：**submit 之后马上 get**，等于一个一个排队跑。

~~~
4 个任务，每个 300 毫秒，线程池 2 个线程（实测）
 交一个等一个：            1202 毫秒
 先全部交出去，再一起等：    600 毫秒
~~~

**想一想：** shutdown() 之后，还没跑完的任务会怎样？

> 会继续跑完，shutdown 只是不再接新任务，而且它不等人，马上就返回。要等它们跑完，得再调用 awaitTermination。

## 第三步：后台任务跑在了提交前面

[[flow:2]]

## 用到工作里

该不该开线程，按这个顺序想：

1. 这些 SQL 要不要一起成功、一起失败？要，就别跨线程。
2. 只是想快？先试批量插入，多数时候够了。
3. 数据量大到必须并行？每一块自己开事务、自己记进度，失败了只重跑那一块。不要指望一起回滚。

## 练习

先自己想，再点开看答案。

### 练习 1

代码：

~~~
@Transactional
public void sync(List<Row> rows) {
    logMapper.insert("开始");
    rows.parallelStream().forEach(r -> rowMapper.insert(r));
    throw new IllegalStateException();
}
~~~

**想一想：** 抛异常后，rows 插进去的数据都会留下吗？

> 会留下一部分，不是全部。并行流用公共线程池，同时**调用它的主线程自己也会干活**。主线程插的那些在事务里，会回滚；别的线程插的各自提交了，会留下。所以结果每次都不一样，比全部留下更难查。

### 练习 2

代码：

~~~
for (Order o : orders) {
    Future<?> f = pool.submit(() -> send(o));   // 每个约 1 秒
    f.get();
}
~~~

线程池有 10 个线程，orders 有 20 个。

**想一想：** 总共要多久？怎么改？

> 约 20 秒，和不用线程池一样，因为交一个就等一个。先把 20 个都交出去，把 Future 放进列表，再统一 get，约 2 秒。不能干脆不 get，那样 send 失败了你也不知道。

### 练习 3

下单方法在事务里发布事件，监听器给客户发短信：

~~~
@TransactionalEventListener
public void on(OrderCreated e) { smsApi.send(e.phone()); }
~~~

有一天短信接口很慢，每次 5 秒。

**想一想：** 会影响下单接口吗？短信发送失败，订单会回滚吗？

> 会影响速度：它默认在提交之后执行，但还是在同一个线程里，用户要多等 5 秒。不会回滚：订单已经提交了，退不回去。加上 @Async 可以不让用户等，但程序崩溃时短信会丢，不能丢就用 outbox。

## 小结

- 事务放在线程的口袋里，换线程就没有了。
- submit 的异常藏在 Future 里。
- 后台任务要等提交之后再触发。
`,
  terms: { "ThreadLocal": "每个线程各有一份的变量。", "Future": "任务的取货单，结果和异常都存在里面，get() 时拿出来。", "@Async": "让方法在别的线程里跑。也靠代理实现，所以自己调自己同样不生效。" },
  sources: [
    ["Spring Framework：Task Execution and Scheduling（@Async 返回 void 时，异常默认只记日志）", "https://docs.spring.io/spring-framework/reference/integration/scheduling.html"],
    ["Spring Framework：Transaction-bound Events（@TransactionalEventListener 默认在提交后执行）", "https://docs.spring.io/spring-framework/reference/data-access/transaction/event.html"],
    ["Spring Framework：Understanding the Declarative Transaction Implementation（事务绑定当前线程，不会传到新线程）", "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-decl-explained.html"],
    ["Java 21 API：ExecutorService（submit、shutdown、awaitTermination）", "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ExecutorService.html"]
  ]
});
