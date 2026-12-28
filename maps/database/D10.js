defineLesson("database", "D10", {
  title: "隔离级别与写偏斜：各改各的行，合起来超卖了",
  focus: "sa, sb, server, table, undo",
  flows: [
    { name: "两人都看到还剩 2 件，都预留了 2 件", hint: "读的是同一处，写的是不同的行", steps: [
      { at: "sa, sb, table", label: "场景：预留库存", text: "A100 库存 10，预留表里已有 8 件。规则：预留合计不能超过 10。代码先查合计，没超就插一行。A、B 同时各要 2 件。", set: { table: "已预留 8" } },
      { go: "sa>server", label: "A 查合计：8", text: "SELECT SUM(qty) FROM reserve WHERE item = 'A100'。8 + 2 不超过 10，可以。" },
      { go: "sb>server", label: "B 查合计：也是 8", text: "A 还没提交，B 看不到 A 的那一行（D05：查询看开始那一刻已提交的值）。也判断可以。" },
      { go: "server>table", label: "A 插一行，提交", text: "插的是新的一行，没有和谁争同一行的锁。", set: { table: "已预留 10" } },
      { go: "server>table", label: "B 也插一行，提交", text: "也是新的一行，不用等任何锁。PostgreSQL 16 默认级别下实测：合计 12。", set: { table: "已预留 12 错" } }
    ] },
    { name: "换成 SERIALIZABLE：Oracle 还是 12", hint: "它看的是开始时的快照", steps: [
      { at: "sa, sb, undo", label: "场景：两个事务都设成最高级别", text: "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE。期望：像排队一样，第二个看到第一个的结果。", set: { table: "已预留 8" } },
      { go: "sa>server", label: "整个事务看同一个时刻", text: "Oracle 的 SERIALIZABLE：事务里所有查询都看事务开始那一刻，旧值从 undo 里拼出来。" },
      { go: "undo>server", label: "B 看到的还是 8", text: "B 开始时 A 没提交，B 整个事务都看不到 A 的那一行。" },
      { go: "server>table", label: "两人各插一行", text: "ORA-08177 只在你要改的行被别人在你开始后改过时才报。这里各插各的新行，不会报。", set: { table: "已预留 12" } },
      { at: "server", label: "PostgreSQL 会挡住", text: "它的 SERIALIZABLE 会记下谁读了什么。实测：其中一个提交时报 could not serialize access，合计 10。Oracle 没有实测，按文档的规则推出。" }
    ] },
    { name: "修：两人先抢同一行的锁", hint: "把冲突变成同一行", steps: [
      { at: "sa, sb, table", label: "场景：锁住商品那一行", text: "每次预留前，先锁住库存表里 A100 那一行，再查合计。所有人都要抢这一行，就只能一个一个来。", set: { table: "已预留 8" } },
      { go: "sa>server", label: "A 锁住 A100", text: "SELECT qty FROM stock WHERE item = 'A100' FOR UPDATE。拿到锁。" },
      { go: "sb>server", label: "B 也要锁，停住", text: "同一行，B 只能等 A 提交或回滚。" },
      { go: "server>table", label: "A 查合计 8，插 2，提交", text: "提交后锁放开。", set: { table: "已预留 10" } },
      { go: "sb>server", label: "B 拿到锁，重新查", text: "这时才查合计，读到 10，再加 2 就超了，拒绝。查询是拿到锁之后才发的，所以看得到 A 的结果。" }
    ] }
  ],
  body: `
**这一课只讲一件事：隔离级别只定义了几种挡得住的异常；两个人读同一份数据、各写各的行，Oracle 的任何级别都挡不住，要自己让他们抢同一把锁。**

## 先看一个问题

D05 说过：两个人改**同一行**，后一个会等锁，等到后按新值重算，不会算错。**那如果两个人改的不是同一行呢？**

[[flow:0]]

两个事务都没做错：查的时候确实只有 8，插的也确实是 2。错在合在一起。这叫**写偏斜**（D05 最后一节的分类）。

## 第一步：隔离级别是什么

SQL 标准按「挡得住哪些异常」分了四级：

| 级别 | 读到别人没提交的 | 同一行前后读到不同的值 | 前后查出的行数不同（幻读） |
| --- | --- | --- | --- |
| READ UNCOMMITTED | 可能 | 可能 | 可能 |
| READ COMMITTED | 不会 | 可能 | 可能 |
| REPEATABLE READ | 不会 | 不会 | 可能 |
| SERIALIZABLE | 不会 | 不会 | 不会 |

各家实际提供的不一样：

| 数据库 | 有哪些 | 默认 |
| --- | --- | --- |
| Oracle | READ COMMITTED、SERIALIZABLE，另有 READ ONLY | READ COMMITTED |
| PostgreSQL | READ COMMITTED、REPEATABLE READ、SERIALIZABLE | READ COMMITTED |
| MySQL InnoDB | 四种都有 | REPEATABLE READ |

注意这张表里**没有写偏斜**。标准是按三种读的现象定义的，写偏斜不在里面，所以「叫 SERIALIZABLE」不等于「真的像排队一样」。

## 第二步：Oracle 的 SERIALIZABLE 是快照

[[flow:1]]

Oracle 的 SERIALIZABLE，意思是整个事务只看开始那一刻的数据，像拍了一张快照。别的数据库里这种做法一般叫**快照隔离**。它会报 ORA-08177 的情况只有一种：你要改的行，在你开始之后被别人改过并提交了。

写偏斜改的是不同的行，所以挡不住。

PostgreSQL 16 上用这个例子实测三种级别：

| 级别 | 结果 |
| --- | --- |
| READ COMMITTED | 两个都成功，合计 12 |
| REPEATABLE READ（也是快照） | 两个都成功，合计 12 |
| SERIALIZABLE | 一个成功，另一个提交时报错 could not serialize access，合计 10 |

PostgreSQL 的 SERIALIZABLE 多做了一件事：记下每个事务读过哪些数据，发现「两个事务互相读了对方要写的」就让一个失败。代价是报错多，程序要准备好重试整个事务。

**想一想：** 既然 PostgreSQL 的 SERIALIZABLE 能挡住，为什么默认不用它？

> 要记录每个事务读过什么，有开销；冲突时会让事务失败，程序必须捕获错误、整个重试。很多事务其实不需要，统一开了，失败和重试会变多。一般只在少数必须保证规则的事务里用。

## 第三步：让冲突落在同一行

既然数据库只在**同一行**上排队，就人为制造一个所有人都要抢的行：

[[flow:2]]

常见的三种做法：

| 做法 | 怎么写 | 适合 |
| --- | --- | --- |
| 先锁一个共同的行 | 查之前 SELECT … FOR UPDATE 锁住商品那一行 | 有天然的「上级」行，比如商品、账户、日期 |
| 把合计存成一行 | stock 表加一列 reserved，用 UPDATE … SET reserved = reserved + 2 WHERE reserved + 2 <= qty | 规则就是一个数字的上限 |
| 用 PostgreSQL 的 SERIALIZABLE | 级别设好，捕获 40001 错误后整个事务重试 | 规则复杂，找不到共同的行 |

第二种其实就是 D05 的「条件更新」：把规则写进一条 UPDATE，等锁后重新判断。返回 0 行就说明超了，**记得检查影响行数**。

## 用到工作里

看到这种写法就要警惕：

~~~
long sum = mapper.sumReserved(item);   // 先查
if (sum + n <= limit) {
    mapper.insertReserve(item, n);      // 再写另一行
}
~~~

「先查合计，再插入或改另一行」是写偏斜的典型样子。只靠 @Transactional 不够，它用的是数据库默认级别，Oracle 下就是 READ COMMITTED。

类似的场景：同一时段的会议室不能被订两次、一个值班表至少要留一个人、一个客户的信用额度总和不能超。

## 练习

先自己想，再点开看答案。

### 练习 1

会议室预订：查「这个房间这个时段有没有预订」，没有就插一行。两个人同时订同一个房间同一个时段。

**想一想：** 会出什么问题？有没有比加锁更简单的办法？

> 两人都查到没有，都插入，重复预订了。如果时段是固定的格子（比如每小时一格），可以在 (房间, 日期, 时段) 上建唯一约束，第二个插入直接报重复。这是让冲突落在同一个「行」上：唯一索引里的同一个位置。时段长短不固定、会互相重叠时，唯一约束就管不了，要锁房间那一行。

### 练习 2

同事把事务改成 Oracle 的 SERIALIZABLE，说：「现在最安全了，预留不会超了。」

**想一想：** 他说得对吗？

> 不对。Oracle 的 SERIALIZABLE 是快照：两个事务都看开始时的数据，各插各的新行，不会报 ORA-08177，照样超。而且它还多了一种报错：要改的行被别人在你开始后改过，就报 ORA-08177，程序要重试。在这里它没解决问题，只多了一种失败。

### 练习 3

用「把合计存成一行」的写法：

~~~
UPDATE stock SET reserved = reserved + 2
 WHERE item = 'A100' AND reserved + 2 <= qty
~~~

然后在 Java 里插一行预留明细。

**想一想：** 明细的插入要放在这条 UPDATE 之前还是之后？两者要在同一个事务里吗？

> 要在同一个事务里，放在之后。先执行 UPDATE，检查影响行数是 1，再插明细，一起提交。影响 0 行就说明超了，直接回滚。如果分成两个事务，UPDATE 成功、插入失败时，reserved 就多算了 2 件，和明细对不上。

## 小结

- 改同一行会排队；改不同的行不会，就可能写偏斜。
- 四种隔离级别是按读的现象定义的，不包括写偏斜。
- Oracle 的 SERIALIZABLE 是快照，挡不住写偏斜；PostgreSQL 的能挡，但要准备重试。
- 修法：让所有人抢同一行的锁，或者把规则写进一条条件更新。
`,
  terms: { "隔离级别": "规定一个事务能看到别的事务多少改动，按挡得住哪些异常分级。", "快照隔离": "事务里所有查询都看开始那一刻的数据。Oracle 的 SERIALIZABLE 和 PostgreSQL 的 REPEATABLE READ 都是这种。", "写偏斜": "两个事务读了同样的数据，各改不同的行，合起来破坏了规则。", "幻读": "同样的条件再查一次，多出或少了行，因为别人插入或删除了。", "ORA-08177": "Oracle 的 SERIALIZABLE 事务要改的数据，在事务开始后被别人改过时报的错。" },
  sources: [
    ["Oracle 19c Concepts：Data Concurrency and Consistency（支持的隔离级别、SERIALIZABLE 看事务开始时刻）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/cncpt/data-concurrency-and-consistency.html"],
    ["Oracle 错误说明：ORA-08177", "https://docs.oracle.com/error-help/db/ora-08177/"],
    ["Oracle LiveSQL 教程：Transaction Isolation（别的数据库把 Oracle 的 SERIALIZABLE 叫快照隔离）", "https://livesql-stg.oracle.com/ords/livesql/file/tutorial_GXA9ZDN9ODAIUOHO5LRWCPPQT.html"],
    ["PostgreSQL 16：Transaction Isolation（REPEATABLE READ 是快照、SERIALIZABLE 会报 40001）", "https://www.postgresql.org/docs/16/transaction-iso.html"],
    ["MySQL 8.0：Transaction Isolation Levels（InnoDB 默认 REPEATABLE READ）", "https://dev.mysql.com/doc/refman/8.0/en/innodb-transaction-isolation-levels.html"]
  ]
});
