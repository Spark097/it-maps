defineLesson("sync", "Y03", {
  title: "outbox：写库和发消息，怎么不漏掉一个",
  focus: "appA, order, outbox, relay, mq, appB, dedup, stock",
  flows: [
    { name: "先提交，再发消息：会漏", hint: "两件事中间断了", steps: [
      { at: "appA, order, mq", label: "场景：下单后发消息", text: "先把订单写进数据库并提交，再往消息队列发一条「订单已创建」。期望两件都成。看中间断掉会怎样。" },
      { go: "appA>order", label: "订单提交了", text: "数据库里有订单 1001。", set: { order: "1001" } },
      { at: "appA", label: "此刻程序被杀掉", text: "可能是发布重启，可能是内存不够。" },
      { at: "mq, appB", label: "消息没发出去", text: "库存系统永远不知道有 1001 这个订单。没有报错，也没有人会去补。" }
    ] },
    { name: "先发消息，再提交：会多", hint: "调换顺序也不行", steps: [
      { at: "appA, order, mq", label: "场景：换个顺序", text: "接上一个流程：那就先发消息，再提交订单。" },
      { go: "appA>mq", label: "消息发出去了", text: "库存系统马上开始扣库存。" },
      { go: "appA>order", label: "订单提交失败", text: "违反约束、数据库断开，都会让它回滚。", set: { order: "没有 1001" } },
      { go: "mq>appB", label: "扣了不存在的订单", text: "消息收不回来。库存少了，订单却没有。写成一个 @Transactional 也没用，它管不到消息队列。" }
    ] },
    { name: "outbox：消息先写进自己的库", hint: "把两件事变成一件", steps: [
      { at: "appA, order, outbox", label: "场景：用 outbox", text: "接上两个流程：问题在于要写两个地方。改成只写一个：把要发的消息也存进自己的数据库。" },
      { go: "appA>order", label: "插订单", text: "开事务，插订单 1001。", set: { order: "1001" } },
      { go: "appA>outbox", label: "插待发消息，一起提交", text: "同一个事务里，往待发消息表插一行「1001 已创建，未发送」。要么两行都有，要么都没有。" },
      { go: "outbox>relay", label: "搬运任务来取", text: "一个独立的任务，每隔一两秒查一次没发送的消息。" },
      { go: "relay>mq", label: "发到消息队列", text: "发失败了没关系，那一行还是未发送，下次再来。" },
      { go: "relay>outbox", label: "标记为已发送", text: "如果发完之后、标记之前崩溃，重启后会再发一次。所以消息可能重复，但不会漏。" },
      { go: "mq>appB", label: "库存服务收到", text: "可能收到两次。" },
      { go: "appB>dedup", label: "靠编号去重", text: "和 Y02 一样：编号和扣库存在同一个事务里，第二次会被拦下。" }
    ] }
  ],
  body: `
**这一课只讲一件事：一个事务管不住两个系统，所以把「要发的消息」先存进自己的数据库，和业务数据一起提交，再慢慢发。**

## 先看一个问题

~~~
@Transactional
public void create(Order o) {
    orderMapper.insert(o);
    kafka.send("order-created", o.id);
}
~~~

看着在一个事务里，其实不是。**事务只管数据库**，消息队列不归它管。

## 第一步：两种顺序都不行

[[flow:0]]

[[flow:1]]

只要是写两个地方，中间就可能断开，断在哪都会对不上。这个问题叫**双写**。

那能不能让两边一起提交？有这样的协议，叫两阶段提交，但它要求两边都支持，很多消息队列不支持，而且一方卡住时，另一方也得锁着等。所以多数时候不用。

## 第二步：把两件事变成一件

[[flow:2]]

关键在于：订单和「待发消息」在**同一个数据库**，一个普通的本地事务就能保证它们一致。发送这件事变成了可以反复做、直到成功的事。

~~~
 待发消息表
 id | 编号          | 内容                    | 已发送
 1  | order-1001    | {"item":"A100","qty":1} | 是
 2  | order-1002    | {"item":"B200","qty":3} | 否   ← 下次会发
~~~

## 第三步：它保证了什么，没保证什么

| | |
| --- | --- |
| 保证 | 订单提交了，消息早晚会发出去 |
| 保证 | 订单回滚了，消息不会发 |
| 不保证 | 只发一次。可能重复，接收方必须去重 |
| 不保证 | 立刻。会晚一两秒 |

「不漏，但可能重复」叫**至少一次**。加上接收方的去重，效果上就等于正好一次。

**想一想：** 不用消息队列，对方只提供 HTTP 接口，outbox 还有用吗？

> 有用。搬运任务改成去调对方的接口就行，道理完全一样：本地先记下要做的事，再反复去做，直到对方明确说成功。你们如果用中间表做同步，其实已经很像 outbox 了。

## 用到工作里

自己写搬运任务时注意：

- 部署了多台机器，会同时取到同一行。Oracle 里用 SELECT … FOR UPDATE SKIP LOCKED，跳过别人锁住的行，每台各取各的。代价是发出去的顺序不再有保证，怎么处理见 Y04。
- 已发送的要定期清理，不然表越来越大，查询越来越慢。
- 监控「最老的一条未发送消息是多久以前的」。这个数一直变大，就是搬运停了。

除了定时查表，还有一种做法是直接读数据库的日志（就是 D04 的 redo），代表工具是 Debezium。延迟更低，但要多维护一套东西。

## 练习

先自己想，再点开看答案。

### 练习 1

代码：

~~~
@Transactional
public void create(Order o) {
    orderMapper.insert(o);
    mq.send(new OrderCreated(o.id));    // 已经发出去了
    pointMapper.add(o.userId, 10);      // 抛异常
}
~~~

**想一想：** 最后数据库和消息队列各是什么状态？

> 数据库里没有订单，全部回滚了。消息队列里有一条「订单已创建」，收不回来，下游会去处理一个不存在的订单。@Transactional 只管数据库。把 mq.send 换成往 outbox 表插一行，就会跟着一起回滚。

### 练习 2

搬运任务的步骤是：取出未发送的消息，**先标记为已发送并提交**，再发到消息队列。

**想一想：** 和「先发送，再标记」比，差别在哪？该选哪个？

> 先标记，中间崩溃就会漏：表里写着已发送，实际没发，再也不会补。先发送，中间崩溃会重复发一次。重复可以靠接收方去重解决，漏掉很难发现。所以选先发送，再标记。

### 练习 3

上线 outbox 之后，有人问：「既然消息不会漏，对账任务可以停掉了吧？」

**想一想：** 你怎么回答？

> 不能停。outbox 只保证「写进了 outbox 的消息会发出去」。如果有人直接用 SQL 改了订单、某处代码忘了插 outbox、或者接收方处理时有 bug，它都发现不了。对账检查的是最后的结果，不管中间是怎么错的。

## 小结

- 写两个系统，任何顺序都可能断在中间。
- outbox 把消息和业务数据写进同一个事务。
- 结果是不漏但可能重复，接收方要去重。
`,
  terms: { "双写": "一次操作要写两个互不相干的系统。", "outbox": "待发消息表，和业务表在同一个数据库。", "至少一次": "消息不会漏，但可能收到多次。", "两阶段提交": "先问大家能不能提交，都说能再一起提交。需要各方都支持。" },
  sources: [
    ["Oracle Development Guide：Explicitly Acquiring Row Locks（SKIP LOCKED）", "https://docs.oracle.com/en/database/oracle/oracle-database/26/adfns/sql-processing-for-application-developers.html"],
    ["microservices.io：Transactional outbox", "https://microservices.io/patterns/data/transactional-outbox.html"]
  ]
});
