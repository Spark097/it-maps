defineLesson("database", "D02", {
  title: "索引与回表：有索引为什么不用",
  focus: "server, buf, index, table",
  flows: [
    { name: "走索引查 1 个订单", hint: "先查目录，再按地址取", steps: [
      { at: "index, table", label: "场景：按订单号查", text: "SELECT * FROM orders WHERE order_id = 1001。表有 100 万行，占 1 万个块。order_id 上有索引。看要读几个块。" },
      { go: "server>index", label: "从索引的根往下找", text: "索引是一棵矮而宽的树，每层读 1 个块。100 万行的索引一般 3 层左右。", set: { index: "读 3 块" } },
      { at: "index", label: "拿到行地址", text: "最底层写着：1001 这一行在哪个文件、哪个块、第几行。这个地址叫 rowid。" },
      { go: "server>table", label: "按地址取行", text: "直接去读那 1 个块。这一步叫回表。", set: { table: "读 1 块" } },
      { at: "server, buf", label: "一共约 4 个块", text: "整张表 1 万个块，只读了 4 个。查一行时，索引的好处非常大。（为了图清楚，省略了经过数据块缓存的那一段。）" }
    ] },
    { name: "走索引查 30 万个订单", hint: "回表 30 万次，不如全扫", steps: [
      { at: "index, table", label: "场景：查「已发货」", text: "SELECT * FROM orders WHERE status = '已发货'，占 30%，就是 30 万行。status 上有索引。期望：有索引就快。看实际要读多少。" },
      { go: "server>index", label: "读索引", text: "符合的有 30 万条，在索引里是连着的，读几百个块就够。这部分不贵。", set: { index: "几百块" } },
      { go: "server>table", label: "回表 30 万次", text: "贵在这里。30 万个地址散在整张表里，一个一个去取。最坏的情况下，每一行都要访问一次块。", set: { table: "最多 30 万次" } },
      { at: "table", label: "同一块反复读", text: "表总共才 1 万个块，却访问了 30 万次，而且每次只读 1 块，跳着读。" },
      { go: "table>server", label: "对比：全表扫描", text: "从头到尾读一遍，1 万个块，而且一次能连着读很多块。所以优化器选全表扫描，是对的。", set: { table: "1 万块，连着读" } }
    ] },
    { name: "对列做计算，索引就用不上", hint: "目录按原值排，不按计算后的值排", steps: [
      { at: "server, index", label: "场景：查某一天", text: "WHERE TRUNC(created_at) = DATE '2026-12-25'。created_at 上有索引。期望：走索引。实际：全表扫描。②③ 看原因，④ 是修法。" },
      { go: "server>index", label: "想用索引", text: "索引是按 created_at 的原值排的，比如 12-25 09:13:05。你要找的却是 TRUNC 之后的值。" },
      { go: "server>table", label: "只能一行行算", text: "索引里没有 TRUNC 之后的值，没法直接跳到某一处，只好把每一行拿出来算一遍再比。" },
      { go: "server>index", label: "修：把计算移到右边", text: "这一步是修法。改成 created_at >= DATE '2026-12-25' AND created_at < DATE '2026-12-26'。左边是原值，就能直接跳到那一段。" }
    ] }
  ],
  body: `
**这一课只讲一件事：走索引之后还要一行行回表取数据，行数一多，就不如把表从头读一遍。**

## 先看一个问题

orders 表 100 万行，status 列上建了索引。查「已发货」的订单，执行计划却显示 TABLE ACCESS FULL，**没走索引**。是数据库选错了吗？

多半没错。先看索引是怎么帮忙的。

## 第一步：索引像书后面的目录

索引把某一列的值**排好序**，每个值后面写着那一行在哪。查一行时：先在目录里找到，再翻到那一页。

~~~
 索引（按 order_id 排好序）          表（按写入先后放）
 1000 → 第 52 块第 3 行
 1001 → 第 917 块第 8 行  ─────────▶  第 917 块：…, 1001, …
 1002 → 第 52 块第 9 行
~~~

拿着地址去表里取行，这一步叫**回表**。执行计划里写作 TABLE ACCESS BY INDEX ROWID。

[[flow:0]]

## 第二步：贵的是回表，不是查索引

查 1 行，回表 1 次，很划算。查 30 万行呢？

[[flow:1]]

两种读法的差别：

| | 走索引再回表 | 全表扫描 |
| --- | --- | --- |
| 一次读几块 | 1 块 | 很多块连着读 |
| 顺序 | 跳来跳去 | 从头到尾 |
| 总量看什么 | 要取多少行 | 表有多大 |

所以判断标准不是「有没有索引」，而是**要取的行占多大比例**。

没有一个固定的分界线，常听到的「超过 5% 就不走索引」不可靠。因为还要看**这些行是不是挨着放的**：订单按时间写入，查「今天的订单」，这些行大多在相邻的块里，回表就便宜；查「某个客户的订单」，散在各处，就贵。Oracle 用一个统计值来描述这件事，叫 clustering factor。

**想一想：** 同样查 30 万行，SELECT COUNT(*) 和 SELECT * 哪个更可能走 status 的索引？

> COUNT(*)。数个数只看索引就够，不用回表，最贵的那步没了。

## 第三步：不回表，或者少回表

如果要的列索引里全都有，就不用回表。比如经常这样查：

~~~
SELECT order_id, created_at FROM orders WHERE customer_id = ?
~~~

建一个 (customer_id, created_at, order_id) 的索引，三列都在里面。代价是索引变大，写入时要多维护一份。

## 第四步：索引用不上的几种写法

[[flow:2]]

| 写法 | 为什么用不上 | 改法 |
| --- | --- | --- |
| TRUNC(created_at) = … | 索引里是原值 | 改成范围 |
| 字符列 = 1001（没加引号） | 数据库悄悄把列转成数字，等于对列做了计算 | 类型写对：'1001' |
| LIKE '%100' | 目录按开头排，不知道开头没法找 | 尽量写成 '100%' |
| 索引是 (a, b)，只查 b | 先按 a 排，再按 b 排（a 的值种类很少时，Oracle 可能用跳跃扫描，但效率通常不如正经的索引） | 调整列的顺序，或另建索引 |

第二行最隐蔽：SQL 看着完全正常。执行计划的谓词部分出现 TO_NUMBER(列名)，就是它。

## 用到工作里

看到全表扫描，先问两件事：

1. 这条 SQL 本来要取多少行？取得多，全扫就是对的。
2. 取得少还全扫，看是不是上面表里的写法，再看统计信息是不是太旧。

## 练习

先自己想，再点开看答案。

### 练习 1

orders 有 100 万行。customer_id 上有索引，某个客户有 200 个订单，分散在两年里。查询是 SELECT * FROM orders WHERE customer_id = 7。

**想一想：** 大约要访问多少次表的块？能怎样减少？

> 最多约 200 次，因为 200 个订单分散在各处，每个都要回表一次。要减少，可以把需要的列都放进索引，就不用回表；前提是不要写 SELECT *，只查用到的列。

### 练习 2

同事说：「status 上的索引没被用到，数据库有问题，我加个提示强制走索引。」这条 SQL 要取全表 40% 的行。

**想一想：** 你怎么回答他？

> 数据库没错。取 40% 的行，走索引要回表几十万次，全表扫描只要连着读一遍。强制走索引多半更慢。真正该问的是：为什么需要一次取 40% 的行？是不是可以先汇总，或者分批？

### 练习 3

表里 order_no 是字符类型 VARCHAR2，上面有索引。Java 里这样传参：

~~~
ps.setLong(1, 1001L);     // WHERE order_no = ?
~~~

**想一想：** 会走索引吗？为什么 SQL 看起来完全正常？

> 多半不会。字符和数字比较时，数据库会把字符那一边转成数字，等于对列做了计算 TO_NUMBER(order_no)，而索引里存的是原来的字符。SQL 看着正常，是因为转换是数据库悄悄加的，要在执行计划的谓词部分才看得到。改成 setString 就好。

## 小结

- 索引 = 排好序的目录 + 行地址。
- 贵的是回表的次数。
- 取的行少走索引，取的行多全表扫描。
- 不要对列做计算。
`,
  terms: { "rowid": "一行的物理地址：哪个文件、哪个块、第几行。", "回表": "从索引拿到 rowid 后，再去表里取整行。", "全表扫描": "从头到尾读整张表，一次连着读多个块。", "选择性": "符合条件的行占的比例。比例越小，越适合走索引。", "clustering factor": "描述索引顺序和表里存放顺序有多一致的统计值。越接近表的块数，回表越便宜。" },
  sources: [
    ["Oracle Performance Tuning Guide：Index Skip Scans", "https://docs.oracle.com/cd/E25178_01/server.1111/e16638/optimops.htm"],
    ["Oracle 19c SQL Tuning Guide：Optimizer Access Paths（全表扫描的理由、rowid、索引范围扫描）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/tgsql/optimizer-access-paths.html"],
    ["Oracle Performance Tuning Guide：The Query Optimizer（按块而不是按行估算、clustering factor）", "https://docs.oracle.com/cd/B14117_01/server.101/b10752/optimops.htm"]
  ]
});
