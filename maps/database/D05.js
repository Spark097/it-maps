defineLesson("database", "D05", {
  title: "锁等待与读一致性：等到之后按哪个值算",
  focus: "sa, sb, server, buf, undo",
  flows: [
    { name: "A 改了没提交，B 来查", hint: "读不用等，看到的是旧值", steps: [
      { at: "sa, sb, buf", label: "场景：边改边查", text: "库存是 10。A 执行 UPDATE 扣 1，还没提交。这时 B 来 SELECT。B 会等吗？看到 9 还是 10？", set: { buf: "qty = 10" } },
      { go: "sa>server", label: "A 执行扣 1", text: "A 的服务进程给这一行加锁，准备改。" },
      { go: "server>buf", label: "改成 9，旧值进 undo", text: "块里现在是 9，标着「A 的事务，还没结束」。旧值 10 留在 undo 里。", set: { buf: "qty = 9（A 未提交）", undo: "旧值 10" } },
      { go: "sb>server", label: "B 来 SELECT", text: "B 的查询开始了。Oracle 保证：一条 SELECT 只看它开始那一刻已经提交的数据。" },
      { go: "undo>server", label: "用旧值拼出旧版本", text: "发现这一行有未提交的改动，就用 undo 里的旧值，拼出一份改动之前的块。" },
      { go: "server>sb", label: "B 看到 10，没有等", text: "读不等写，写也不等读。B 看到的是提交过的旧值，不会看到 9。" }
    ] },
    { name: "两人同时扣：等到锁，用新值重算", hint: "为什么原子更新是安全的", steps: [
      { at: "sa, sb, buf", label: "场景：都执行 qty - 1", text: "库存 10。A 和 B 都执行 UPDATE stock SET qty = qty - 1 WHERE item = 'A100'。期望最后是 8。注意看 B 等到锁之后，拿 10 还是 9 来减。", set: { buf: "qty = 10" } },
      { go: "sa>server", label: "A 先改成 9", text: "A 拿到这一行的锁，改成 9，还没提交。", set: { buf: "qty = 9（A 的锁）" } },
      { go: "sb>server", label: "B 也要改，等着", text: "写和写要排队。B 停在这里，直到 A 提交或回滚。" },
      { go: "sa>server", label: "A 提交", text: "A 的 9 正式生效，锁放开。", set: { buf: "qty = 9" } },
      { at: "server, buf", label: "B 用最新值再判断一次", text: "B 拿到锁后，不会用等待之前看到的 10。它按现在这一行重新看 WHERE 还成不成立，再用现在的 9 来算。" },
      { go: "server>buf", label: "B 改成 8", text: "9 - 1 = 8。两次都算到了，没有丢。", set: { buf: "qty = 8" } }
    ] },
    { name: "先查出来，在 Java 里减，再写回", hint: "锁也救不了：丢失更新", steps: [
      { at: "sa, sb, buf", label: "场景：读、算、写分开", text: "库存 10。两个请求都先 SELECT 出 10，在 Java 里减 1，再执行 SET qty = 9。期望 8，实际 9。②–⑤ 看原因，⑥ 是修法。", set: { buf: "qty = 10" } },
      { go: "server>sa", label: "A 读到 10", text: "A 的 Java 变量里现在是 10。" },
      { go: "server>sb", label: "B 也读到 10", text: "SELECT 不加锁，所以 B 也马上读到 10。" },
      { go: "sa>server", label: "A 写 9，提交", text: "执行的是 SET qty = 9。", set: { buf: "qty = 9" } },
      { go: "sb>server", label: "B 也写 9", text: "B 的 SQL 里写死了 9，是用旧的 10 算的。数据库只看到「改成 9」，不知道你原来想减 1。A 的那次被盖掉了。", set: { buf: "qty = 9（少扣 1）" } },
      { at: "server, buf", label: "修：让数据库来算", text: "这一步是修法。写成 SET qty = qty - 1 WHERE item = ? AND qty >= 1，再看影响了几行：1 是成功，0 是库存不够。", set: { buf: "qty = 8" } }
    ] },
    { name: "条件更新：等完之后变成 0 行", hint: "只剩 1 件，两个人抢", steps: [
      { at: "sa, sb, buf", label: "场景：最后 1 件", text: "库存 1。A 和 B 都执行 SET qty = qty - 1 WHERE item = 'A100' AND qty >= 1。期望只有一个成功。", set: { buf: "qty = 1" } },
      { go: "sa>server", label: "A 扣成 0，未提交", text: "A 拿着锁。", set: { buf: "qty = 0（A 的锁）" } },
      { go: "sb>server", label: "B 等锁", text: "B 开始执行的时候，看到的已提交值是 1，条件成立，所以才来排队。" },
      { go: "sa>server", label: "A 提交", text: "锁放开，库存确定是 0。", set: { buf: "qty = 0" } },
      { at: "server, buf", label: "B 重新判断 WHERE", text: "现在 qty 是 0，qty >= 1 不成立，这一行不改了。" },
      { go: "server>sb", label: "B 得到「更新 0 行」", text: "没有报错，只是影响行数为 0。Java 里必须检查这个返回值，不检查就会以为扣成功了。" }
    ] }
  ],
  body: `
**这一课只讲一件事：UPDATE 等到锁之后，会按那一行现在的值重新判断、重新计算，不用等待之前看到的值。**

## 先看一个问题

库存 10，两个请求同时扣 1。下面两种写法，哪种会出错？

~~~
写法一：UPDATE stock SET qty = qty - 1 WHERE item = 'A100';

写法二：SELECT qty …;       -- Java 里拿到 10
        UPDATE stock SET qty = 9 WHERE item = 'A100';
~~~

写法二会错。两种都有锁，差别在**谁来算、用哪个值算**。一步步看。

## 第一步：查询不等锁

先看最简单的：一个人在改，另一个人来查。

[[flow:0]]

B 不用等，看到的是提交过的旧值。旧值从 undo 里来，就是 D04 里那个用来回滚的 undo，它的第二个用处就是这个。

一条 SELECT 从头到尾只看**它开始那一刻**已经提交的数据，这叫**语句级读一致性**。哪怕这条查询要跑 10 分钟，中间别人提交的改动它也看不到。

undo 不会永远留着。查询跑得太久，要用的旧值已经被覆盖，就会报 ORA-01555 snapshot too old。

## 第二步：改要排队，轮到时重新看

两个人都要改同一行，后来的必须等。关键在等到之后：

[[flow:1]]

很多人会想：B 等之前看到的是 10，所以会算成 9。**不会。** 如果是那样，锁就白等了。

WHERE 条件也会重新看。只剩最后 1 件时，这一点决定了会不会卖超：

[[flow:3]]

记成一句话：

> 查询看「开始那一刻」的值，更新看「拿到锁那一刻」的值。

这是 Oracle 默认隔离级别（读已提交）下的规则。改成可串行化（SERIALIZABLE）后，同样的情况会直接报 ORA-08177，让你整个重来。

在 PostgreSQL 16 上实际跑的结果（Oracle 装不了，但这两条规则和 Oracle 文档写的一致）：

~~~
 库存 10，两人同时 qty = qty - 1            →  最后是 8
 库存 1，两人同时扣，带 AND qty >= 1        →  后一个 UPDATE 0，最后是 0
 库存 10，两边都先查出 10，再各自写回 9     →  最后是 9，少扣一次
~~~

## 第三步：锁救不了 Java 里的旧值

[[flow:2]]

数据库重新看的是 SQL 里写的东西。写 qty - 1，它就用新的 qty 去减；写死了 9，它就只能写 9。**旧值留在你的 Java 变量里，数据库管不到。**

这种错叫**丢失更新**：同一行，读出来、算、再写回去，中间被别人改了。

三种修法：

| 修法 | 怎么写 | 适合 |
| --- | --- | --- |
| 原子更新 | SET qty = qty - 1 WHERE … AND qty >= 1 | 能用一句 SQL 算出来的，首选 |
| 先锁再读 | SELECT … FOR UPDATE，再算，再 UPDATE | 要在 Java 里做复杂判断 |
| 版本号 | WHERE id = ? AND version = 3，更新 0 行就重试 | 冲突少，或读和写隔得很久 |

版本号要小心：**所有**改这张表的地方都得带上它。批处理里直接写 SQL 改数据、又不加 version，别人就发现不了。JPA 的 @Version 也管不到绕过 JPA 的 SQL。

**想一想：** 值班表规定至少 1 人值班。A 和 B 都查到「现在有 2 人值班」，于是各自把**自己那一行**改成休息。原子更新或行锁能防住吗？

> 防不住。两个人改的是不同的行，谁也不用等谁，结果没人值班了。这不是丢失更新，叫写偏斜。要先锁住一个共同的东西，比如把这一天的所有值班行都 SELECT … FOR UPDATE。

## 分清几种异常

先问「谁在写」，再问「写哪一行」：

~~~
 只有一方在写，另一方只是读 ──▶ 读偏斜（前后读到的对不上）
 两方都写
   ├─ 写同一行，用旧值算的    ──▶ 丢失更新
   └─ 写不同的行，都看了对方的 ──▶ 写偏斜
        （如果是插入新行，挡不住的是当时还不存在的行，叫幻读引起的写偏斜）
~~~

## 死锁

A 锁了商品 1 等商品 2，B 锁了商品 2 等商品 1，谁也等不到。Oracle 会发现，让其中一个报 ORA-00060。

注意：**只撤销报错的那一条 SQL，不是整个事务**，前面拿到的锁还在。所以程序收到这个错，应当回滚整个事务再重试。

预防办法是固定顺序：一次改多个商品时，先按商品编号排好序。

## 练习

先自己想，再点开看答案。

### 练习 1

库存 10。会话 A 执行 UPDATE stock SET qty = qty - 3，还没提交。会话 B 执行 UPDATE stock SET qty = qty - 2，停住了。然后 A **回滚**。

**想一想：** B 执行完是几？

> 是 8。A 回滚后，这一行还是 10，B 拿到锁，用现在的值 10 减 2。如果 A 是提交，这一行是 7，B 算出来就是 5。判断方法只有一个：看拿到锁那一刻的值。

### 练习 2

三种情况，默认隔离级别：

- 情况一：两个请求都读到余额 100，都在 Java 里减 30，都写回 70。
- 情况二：报表先读账户甲，再读账户乙。两次读之间，有人从乙转了 50 到甲并提交。报表的合计少了 50。
- 情况三：规则是「两个账户合计不能小于 0」。A 查了合计后从甲取钱，B 查了合计后从乙取钱，最后合计变成负数。

**想一想：** 分别是什么异常？

> 一是丢失更新：两方都写，写同一行，用旧值算。二是读偏斜：只有一方在写，报表只是读。三是写偏斜：两方都写，但写的是不同的行。判断顺序：先看谁在写，再看写的是不是同一行。

### 练习 3

代码：

~~~
int n = stockMapper.deduct("A100", 1);
   // UPDATE stock SET qty = qty - 1 WHERE item = ? AND qty >= 1
orderMapper.insert(order);
~~~

库存只剩 1，两个请求同时来。

**想一想：** 库存会变成负数吗？这段代码还有什么问题？

> 库存不会变负。后一个请求等到锁后重新判断，qty 已经是 0，更新 0 行。问题是代码没有检查 n：更新 0 行不会报错，订单照样插入，结果是库存 0、订单两个，还是卖超了。要写 if (n == 0) 抛异常回滚。

## 小结

- 查询不等锁，看开始那一刻的值。
- 更新要排队，拿到锁后按新值重新判断和计算。
- 旧值进了 Java 变量，数据库就保护不了。
- 更新完要检查影响行数。
`,
  terms: { "行锁": "改一行时加的锁，提交或回滚才放开。", "读一致性": "一条查询看到的所有数据都属于同一个时刻。", "丢失更新": "两方都用旧值算同一行，后写的盖掉先写的。", "写偏斜": "两方看了同样的数据，各改不同的行，合起来破坏了规则。" },
  sources: [
    ["Oracle Administrator’s Guide：Managing Undo（undo 不够时报 snapshot too old）", "https://docs.oracle.com/en/database/oracle/oracle-database/26/admin/managing-undo.html"],
    ["Oracle Concepts：Data Concurrency and Consistency（读一致性、等锁后不再符合条件则更新 0 行、死锁只撤销一条语句）", "https://docs.oracle.com/en/database/oracle/oracle-database/26/cncpt/data-concurrency-and-consistency.html"]
  ]
});
