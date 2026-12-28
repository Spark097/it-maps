defineLesson("database", "D08", {
  title: "联合索引与执行计划：列的顺序决定读几块",
  focus: "server, plan, buf, index, table",
  flows: [
    { name: "日期在前：读了 173 块，只要 7 行", hint: "定位只用得上第一列", steps: [
      { at: "index, table", label: "场景：查一个客户本月的单", text: "WHERE customer_id = 7 AND created_at 在 12 月。orders 100 万行，1 万个客户。索引建成 (created_at, customer_id)。看要读几块。" },
      { go: "server>index", label: "先按日期跳到 12 月 1 日", text: "索引先按 created_at 排，日期是范围条件，只能跳到范围的起点。" },
      { at: "index", label: "整个 12 月从头扫到尾", text: "12 月所有客户的单都挨在一起，约 4 万条。customer_id 是第二列，在这一段里是乱的，只能逐条比。", set: { index: "扫 4 万条" } },
      { go: "index>buf", label: "大部分都白读了", text: "4 万条里只有 7 条是客户 7。PostgreSQL 16 上实测：读了 173 个块。", set: { buf: "173 块" } },
      { go: "server>table", label: "回表 7 次", text: "最后取 7 行。贵的不是回表，是前面在索引里扫了一大段。", set: { table: "7 行" } }
    ] },
    { name: "客户在前：10 块；再把列放进去：4 块", hint: "等值在前，范围在后", steps: [
      { at: "index", label: "场景：换成 (客户, 日期)", text: "同一条 SQL，索引改成 (customer_id, created_at)。", set: { index: "", buf: "", table: "" } },
      { go: "server>index", label: "直接跳到客户 7 的 12 月", text: "先按 customer_id 找到 7，在 7 的范围里日期是排好序的，再跳到 12 月 1 日。" },
      { at: "index", label: "连续读 7 条就停", text: "读到 12 月 31 日以后的第一条就停下，不多读。", set: { index: "读 7 条" } },
      { go: "server>table", label: "回表 7 次", text: "实测一共 10 个块。从 173 到 10，只是换了列的顺序。", set: { buf: "10 块", table: "7 行" } },
      { at: "index", label: "再把要的列放进索引", text: "SELECT 只要 order_id 和 amount。把它们也放进索引，就不用回表。实测 4 个块。", set: { index: "4 块，不回表", table: "" } }
    ] },
    { name: "只按日期查，这个索引用不上", hint: "目录先按客户排", steps: [
      { at: "server, index", label: "场景：查某一天全部的单", text: "WHERE created_at 在 12 月 1 日。只有 (customer_id, created_at) 这一个索引。期望走索引，实际全表扫描。②③ 看原因，④ 是修法。" },
      { go: "server>index", label: "想用索引", text: "这一天的单分散在 1 万个客户里，每个客户各一小段，没法一次跳到。" },
      { go: "server>table", label: "只好全表扫描", text: "实测读了 8334 块，就是整张表。", set: { table: "读全表" } },
      { at: "index", label: "修：按查询建索引", text: "这一步是修法。另建一个以 created_at 开头的索引。一个索引服务一类查询，不要指望它什么都管。" }
    ] }
  ],
  body: `
**这一课只讲一件事：联合索引先按第一列排，再在第一列相同的范围里按第二列排；所以等值条件的列放前面，范围条件的列放后面。**

## 先看一个问题

orders 表上有一个索引 (created_at, customer_id)，两列都在 WHERE 里。执行计划也确实写着走了这个索引。**可是这条 SQL 还是慢。** 索引不是用上了吗？

用上了，但只用上了一半。看执行计划要看它**怎么用**，不能只看**用没用**。

## 第一步：联合索引像电话簿

电话簿先按姓排，同姓的再按名排。找「姓张、名伟」很快；找「名伟」的所有人，只能整本翻。

联合索引一样：

~~~
 (created_at, customer_id) 排出来是这样：
 12-01 00:03  客户 4821
 12-01 00:05  客户 7      ← 客户 7 散在每一天里
 12-01 00:09  客户 133
 …（12 月一共约 4 万条）
~~~

[[flow:0]]

所以「索引用上了」有两种：

| | 用来定位 | 只用来过滤 |
| --- | --- | --- |
| 做什么 | 直接跳到要找的那一段 | 在一段里逐条看，不要的扔掉 |
| 贵不贵 | 便宜 | 那一段有多长就读多长 |

## 第二步：等值在前，范围在后

把顺序反过来：

[[flow:1]]

PostgreSQL 16 上三种写法实测，同一条 SQL、同一份数据（100 万行）：

| 索引 | 读的块数 |
| --- | --- |
| (created_at, customer_id) | 173 |
| (customer_id, created_at) | 10 |
| (customer_id, created_at) 再带上 order_id、amount | 4 |

规律：

1. **等于号的列放前面**。customer_id = 7 能把范围一下缩到很小。
2. **范围条件的列放后面**。> < BETWEEN 之后的列，只能用来过滤，不能用来定位。
3. **ORDER BY 的列接在等值列后面**，排序就省掉了。实测 WHERE customer_id = 7 ORDER BY created_at DESC 取 10 条，直接倒着读索引，13 个块，没有排序这一步。

第三行那个「不回表」的索引，D02 第三步讲过。代价也一样：这个索引 47MB，只有两列的是 30MB，写入时要多维护。

**想一想：** 有一个索引 (status, customer_id)。status 只有「已下单」「已发货」两种值。查 WHERE customer_id = 7，能用上吗？

> 普通情况用不上，因为先按 status 排。但第一列的值种类很少时，Oracle 可以用跳跃扫描：分别在「已下单」和「已发货」两段里各找一次客户 7。PostgreSQL 16 没有这种扫描。能用，但通常不如把 customer_id 放在前面。

## 第三步：读执行计划

**执行计划**（D01 讲过它从哪来）告诉你数据库打算怎么做。Oracle 里，要看实际跑了多少，SQL 里加提示，跑完再取：

~~~
SELECT /*+ gather_plan_statistics */ order_id, amount
  FROM orders
 WHERE customer_id = :c AND created_at >= :d1 AND created_at < :d2;

SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(NULL, NULL, 'ALLSTATS LAST'));
~~~

结果大致长这样。下面是示意：格式照 Oracle，总块数 173 用的是 PostgreSQL 的实测，索引那一行的 166 是减去回表的 7 块推出来的，行数估计 9 也是编的：

~~~
| Id | Operation                            | Name  | E-Rows | A-Rows | Buffers |
|  1 |  TABLE ACCESS BY INDEX ROWID BATCHED | ORDERS|      9 |      7 |     173 |
|* 2 |   INDEX RANGE SCAN                   | IX_CT |      9 |      7 |     166 |

Predicate Information:
   2 - access("CREATED_AT">=:D1 AND "CUSTOMER_ID"=:C AND "CREATED_AT"<:D2)
       filter("CUSTOMER_ID"=:C)
~~~

依次看四样：

| 看什么 | 在哪 | 说明什么 |
| --- | --- | --- |
| 走了哪个索引、怎么走 | Operation、Name | RANGE SCAN 是一段，FULL 是全部 |
| 读了多少块 | Buffers | 这是真正的工作量 |
| 估的行数和实际行数 | E-Rows、A-Rows | 差 10 倍以上，优化器就容易选错（D03 第三步） |
| 列是用来定位还是过滤 | Predicate 的 access 和 filter | 同一列两边都出现，一般就是只能边扫边看 |

最后一行最容易漏。上面 CUSTOMER_ID 同时出现在 access 和 filter 里，意思是它在索引里，但只能拿来逐条比，定位全靠 CREATED_AT 的范围。**返回 7 行、读 166 块**，就是这个信号。

PostgreSQL 的写法是 EXPLAIN (ANALYZE, BUFFERS)。它不分 access 和 filter，只写 Index Cond，看不出这一点，要靠 rows 和 Buffers 的比例来判断。

## 第四步：一个索引管不了所有查询

[[flow:2]]

一张表上常见几类查询，各自需要以不同的列开头。建之前先列出来：

~~~
 按客户查他的单        → (customer_id, created_at)
 按日期查当天全部的单  → (created_at)
 按状态查待处理的单    → 看「待处理」占多少（D02），少才值得建
~~~

索引也不是越多越好。每多一个，插入一行就要多改一棵树（下一课讲这有多贵）。

## 用到工作里

1. 慢 SQL 先取实际执行计划，不要只看 EXPLAIN PLAN 估出来的。
2. 看 A-Rows 和 Buffers 的比例。返回几行却读了几百上千块，多半是列的顺序不对，或者某一列只用来过滤。
3. 建联合索引前，写出这条 SQL 的条件：哪些是等于、哪些是范围、按什么排序。按「等值 → 排序 → 范围」排列。

## 练习

先自己想，再点开看答案。

### 练习 1

查询是：

~~~
SELECT * FROM orders
 WHERE status = '已发货' AND customer_id = 7
 ORDER BY created_at DESC
 FETCH FIRST 20 ROWS ONLY;
~~~

**想一想：** 联合索引的三列怎么排？

> (customer_id, status, created_at) 或者 (status, customer_id, created_at)。前两列都是等于，谁先都能一起用来定位；created_at 放最后，在这两个值固定的范围里已经排好序，倒着读 20 条就停，不用排序。如果把 created_at 放在中间，status 就只能用来过滤了。

### 练习 2

同事给出执行计划：INDEX RANGE SCAN，A-Rows 是 3，Buffers 是 2400。他说「走了索引，没问题」。

**想一想：** 你会看哪里？

> 看 Predicate 部分。返回 3 行却读了 2400 块，多半是某一列出现在 filter 里：定位只用上了前面的列，后面的条件在一大段里逐条比。或者走的索引第一列是范围条件。走了索引不等于走得好，工作量看 Buffers。

### 练习 3

已经有索引 (customer_id)，现在要加 (customer_id, created_at)。

**想一想：** 原来那个还要留着吗？

> 一般可以删掉。(customer_id, created_at) 也是先按 customer_id 排，只按 customer_id 查同样能用来定位。留着两个，每次写入都要改两棵树。例外：外键要求有以它开头的索引（D06），新索引也满足，所以删掉没关系；但删之前要确认没有提示或别的地方指定了旧索引的名字。

## 小结

- 联合索引先按第一列排，第一列相同的再按第二列排。
- 等值在前，排序其次，范围在后。范围后面的列只能过滤。
- 走了索引不等于走得好，看 Buffers 和 A-Rows。
- Oracle 的 Predicate 里，同一列同时出现在 access 和 filter，就是只用来过滤了。
`,
  terms: { "联合索引": "包含多列的索引，先按第一列排，第一列相同再按第二列排。", "最左前缀": "联合索引只能从第一列开始连续地用来定位。跳过第一列，一般就用不上。", "access 谓词": "执行计划里用来在索引中定位的条件。", "filter 谓词": "执行计划里只用来逐条比、把不要的扔掉的条件。", "A-Rows": "这一步实际返回的行数。E-Rows 是优化器估的。", "Buffers": "这一步读了多少个块（不论在不在内存里），是真正的工作量。" },
  sources: [
    ["Oracle 19c PL/SQL Packages：DBMS_XPLAN（DISPLAY_CURSOR、ALLSTATS LAST）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/arpls/DBMS_XPLAN.html"],
    ["Oracle 19c SQL Tuning Guide：Reading Execution Plans", "https://docs.oracle.com/en/database/oracle/oracle-database/19/tgsql/reading-execution-plans.html"],
    ["Oracle 19c SQL Tuning Guide：Optimizer Access Paths（跳跃扫描）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/tgsql/optimizer-access-paths.html"],
    ["PostgreSQL 16：Multicolumn Indexes（只有前面的列等值时最有效）", "https://www.postgresql.org/docs/16/indexes-multicolumn.html"],
    ["PostgreSQL 16：Index-Only Scans and Covering Indexes", "https://www.postgresql.org/docs/16/indexes-index-only-scans.html"]
  ]
});
