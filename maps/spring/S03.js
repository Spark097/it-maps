defineLesson("spring", "S03", {
  title: "连接池耗尽：不是连接太少，是占得太久",
  focus: "tomcat, proxy, service, pool, txm, db, remote",
  flows: [
    { name: "事务里调外部接口，连接被占住", hint: "连接闲着，却不还", steps: [
      { at: "service, pool, remote", label: "场景：下单时调物流", text: "一个 @Transactional 方法里：插订单，调用物流接口（2 秒），再更新运单号。连接池 10 个。平时没事，促销时大量报错。②–⑥ 看原因，⑦ 是修法。", set: { pool: "空闲 10" } },
      { go: "pool>txm", label: "开事务，借走连接", text: "方法一开始就借了，直到方法结束才还。", set: { pool: "空闲 9" } },
      { go: "repo>db", label: "插订单，5 毫秒", text: "真正用到连接的时间很短。" },
      { go: "service>remote", label: "调物流，等 2 秒", text: "这 2 秒里连接什么也没干，但还在这个事务手里，别人借不到。" },
      { go: "client>tomcat", label: "一下来了 300 个请求", text: "前 10 个把连接借光。之后每 2 秒才还回来 10 个，后面的只能排队。", set: { pool: "空闲 0" } },
      { at: "txm, pool", label: "等 30 秒，报错", text: "每 2 秒放行 10 个，30 秒只能放行约 150 个。排在后面的等满 30 秒（HikariCP 的默认值）还没轮到，就抛 Connection is not available。" },
      { at: "service, remote", label: "修：把接口调用移出去", text: "这一步是修法。拆成三段：事务一插订单；不在事务里调物流；事务二更新运单号。连接每次只占几毫秒。中间失败怎么补，见「数据同步」。", set: { pool: "空闲 9" } }
    ] },
    { name: "REQUIRES_NEW：互相等，谁也走不了", hint: "一个线程要两个连接", steps: [
      { at: "service, pool", label: "场景：写操作日志", text: "下单的事务里，调用 REQUIRES_NEW 的方法记日志，想让日志不受回滚影响。10 个请求同时进来。实际：全部卡住。②–④ 看原因，⑤ 是修法。", set: { pool: "空闲 10" } },
      { go: "pool>txm", label: "10 个线程各借 1 个", text: "外层事务各占一个，正好借光。", set: { pool: "空闲 0" } },
      { go: "service>pool", label: "每个都要第 2 个", text: "内层要另开事务，需要另一个连接。外层的那个不会先还。" },
      { at: "pool, txm", label: "全部互相等", text: "10 个线程都拿着 1 个、等着 1 个，没有人会先还。直到等待超时才一起报错。数据库那边看不出任何问题。" },
      { at: "service, pool", label: "修：少用，或加大池子", text: "这一步是修法。能不用就不用，比如把日志放到外层事务结束之后再写。一定要用，Spring 文档要求连接数至少比并发线程数多 1。" }
    ] }
  ],
  body: `
**这一课只讲一件事：连接池不够用，多半是因为每个连接被占得太久，而不是连接太少。**

## 先看一个问题

促销那天，日志里全是：

~~~
Connection is not available, request timed out after 30000ms
~~~

第一反应是把连接池从 10 调到 100。**数据库的 CPU 却只有 5%，它根本不忙。** 连接都去哪了？

## 第一步：连接是借的，用完要还

建一个数据库连接很慢，所以事先建好一批，谁用谁借，这就是**连接池**。HikariCP 默认最多 10 个。

什么时候借、什么时候还？在 @Transactional 方法里，**方法开始时借，方法结束时还**，不管中间有没有在用。

## 第二步：算一笔账

10 个连接，一秒能服务多少个请求？只取决于每个请求占多久：

| 每次占用 | 一秒最多 |
| --- | --- |
| 20 毫秒 | 10 ÷ 0.02 = 500 个 |
| 2 秒 | 10 ÷ 2 = 5 个 |

同样 10 个连接，差 100 倍。

实测（JDK 21，用 10 个许可的 Semaphore 模拟连接池，50 个请求同时来）：

| 每次占用 | 最后一个请求等了多久 |
| --- | --- |
| 20 毫秒 | 86 毫秒 |
| 2 秒 | 8 秒 |

50 个还能撑住，只是慢。来 300 个，排在最后的就会等过 30 秒，开始报错。

## 第三步：谁把它占成了 2 秒

[[flow:0]]

SQL 只用了几毫秒，其余时间都在等物流接口。连接就这样闲着被占住。

拆开以后大致是这样：

~~~
改造前                              改造后
@Transactional                     create(o):
create(o):                           tx.execute(插订单，状态=待发运单)
  插订单                              no = 物流.下单(o)          // 不占连接
  no = 物流.下单(o)   // 占着连接 2 秒    tx.execute(更新运单号，状态=完成)
  更新运单号
~~~

代价是中间可能断掉，订单停在「待发运单」。所以要有一个任务定时去补，补的时候还要防止重复下单，见「数据同步」Y01、Y02。

**想一想：** 连接池调到 100，这个问题会怎样？

> 一秒能处理的从 5 个变成 50 个，促销再大一点还是会满。而且事务开着 2 秒，订单行上的锁也占 2 秒，这一点加连接解决不了。

## 第四步：一个线程要两个连接

[[flow:1]]

这种卡住叫**死锁**，但发生在连接池里，不在数据库里，所以数据库查不出来。用 jstack 会看到所有线程都停在 HikariPool.getConnection。

## 用到工作里

怀疑连接被占着不还，可以打开 HikariCP 的泄漏检测：

~~~
spring.datasource.hikari.leak-detection-threshold=5000
~~~

借出超过 5 秒没还，就打印是哪行代码借走的。默认是关着的。

## 小结

- 连接在整个事务里都被占着。
- 能处理多少请求 = 连接数 ÷ 每次占用的时间。
- 事务里不要调外部接口、不要做慢计算。
- REQUIRES_NEW 会让一个线程同时占两个连接。
`,
  terms: { "连接池": "事先建好的一批数据库连接，借出去、用完还。", "泄漏": "借走之后忘了还，或者很久不还。", "REQUIRES_NEW": "暂停外面的事务，另开一个独立的事务，需要另一个连接。" },
  sources: [
    ["HikariCP：Configuration（默认 10 个连接、等 30 秒、泄漏检测默认关闭）", "https://github.com/brettwooldridge/HikariCP"],
    ["Spring Framework：Transaction Propagation（REQUIRES_NEW 可能耗尽连接池并死锁）", "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html"]
  ]
});
