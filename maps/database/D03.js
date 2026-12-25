defineLesson("database", "D03", {
  title: "多表连接：一行行找，还是先建表再对",
  focus: "server, pga, buf, index, table",
  flows: [
    { name: "嵌套循环：2 个订单配客户", hint: "外面有几行，就去里面找几次", steps: [
      { at: "table, index", label: "场景：今天的 2 个订单", text: "SELECT … FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.created_at >= 今天。今天只有 2 个订单，客户表有 10 万行。" },
      { go: "server>table", label: "取出 2 个订单", text: "先处理行数少的一边。它叫驱动表。", set: { table: "2 个订单" } },
      { go: "server>index", label: "拿客户号查索引", text: "第 1 个订单的客户号是 7，去客户表的主键索引里找 7。" },
      { go: "server>table", label: "取出客户 7", text: "按地址回表，拿到客户名，拼成一行结果。" },
      { go: "server>index", label: "第 2 个订单再来一遍", text: "外面有几行，里面就找几次。这里 2 次，一共只读十来个块。客户表的 10 万行基本没碰。" }
    ] },
    { name: "哈希连接：100 万订单配客户", hint: "先把小表做成查找表", steps: [
      { at: "table, pga", label: "场景：全年订单", text: "同一条 SQL，条件改成全年，有 100 万个订单。还用嵌套循环的话，要去索引里找 100 万次。看换一种做法。" },
      { go: "table>server", label: "读小的那张表", text: "把客户表 10 万行整张读一遍，用全表扫描，连着读，很快。" },
      { go: "server>pga", label: "在内存里建哈希表", text: "以客户号为键，客户名为值，放进服务进程的私有内存。和 Java 里建一个 HashMap 是一回事。", set: { pga: "10 万个客户" } },
      { go: "table>server", label: "读大的那张表", text: "把订单表从头到尾读一遍，也是连着读。" },
      { go: "server>pga", label: "每行去哈希表里取", text: "拿订单的客户号去取客户名，一步就到。两张表各读一遍就完成了。" }
    ] },
    { name: "估错行数，选错做法", hint: "以为 2 行，其实 100 万行", steps: [
      { at: "server, plan", label: "场景：批处理突然变慢", text: "昨晚同步导入了 100 万个订单，今天的报表从 1 分钟变成几小时。SQL 没改过。②–④ 看原因，⑤ 是修法。" },
      { go: "server>plan", label: "照旧的统计来估", text: "表的行数统计还是导入之前收集的，优化器以为只有 2 行，于是选了嵌套循环。", set: { plan: "估计 2 行" } },
      { go: "server>table", label: "实际有 100 万行", text: "取出来才发现有 100 万行。新版 Oracle 有时能在执行中途换成哈希连接，但不是每种计划都能换，这里假设没换成。", set: { table: "实际 100 万行" } },
      { go: "server>index", label: "找 100 万次", text: "一次很快，乘以 100 万就很慢。嵌套循环的时间几乎和外面的行数成正比。" },
      { at: "server, plan", label: "修：更新统计信息", text: "这一步是修法。大批导入之后，用 DBMS_STATS 重新收集这张表的统计。优化器知道有 100 万行，就会改用哈希连接。", set: { plan: "估计 100 万行" } }
    ] }
  ],
  body: `
**这一课只讲一件事：连接两张表有两种主要做法，行少用一种，行多用另一种，选错会慢很多。**

## 先看一个问题

一张报表平时 1 分钟，某天突然跑几个小时（数字是举例）。SQL 没改，索引还在。**什么变了？**

先用 Java 想一想，怎么把订单和客户配起来。

## 第一步：最直接的写法

~~~
for (Order o : orders) {               // 外面：订单
    Customer c = index.find(o.customerId);   // 里面：每次去索引找
    output(o, c);
}
~~~

这就是**嵌套循环**（NESTED LOOPS）。订单只有 2 个时，它又快又省。

[[flow:0]]

## 第二步：行多了，换一种写法

订单有 100 万个时，要去索引里找 100 万次。写 Java 的话，你会先把客户放进 HashMap：

~~~
Map<Long, Customer> m = new HashMap<>();
for (Customer c : customers) m.put(c.id, c);     // 小表读一遍
for (Order o : orders) output(o, m.get(o.customerId));  // 大表读一遍
~~~

这就是**哈希连接**（HASH JOIN）。两张表各读一遍就完。

[[flow:1]]

| | 嵌套循环 | 哈希连接 |
| --- | --- | --- |
| 适合 | 外面的行少 | 两边行都多 |
| 里面那张表 | 要有索引 | 不需要索引 |
| 时间随什么涨 | 外面的行数 | 两张表的大小 |
| 占内存 | 几乎不占 | 要放下小表 |
| 条件限制 | 什么条件都行 | 至少有一个等号条件 |

小表放不进内存时，会分批写到磁盘的临时空间，还能做完，但会明显变慢。

**想一想：** 你在 Java 里循环 1 万个订单，每次用 MyBatis 查一次客户。这像哪一种？比数据库里的那种更慢还是更快？

> 像嵌套循环，而且慢得多，因为每次还要多一趟网络往返。这就是常说的 N+1 问题。改成一条 JOIN，或者用 IN 一次查一批。

## 第三步：数据库怎么决定用哪种

执行之前，优化器先**估计**会有多少行，再选做法。估计靠的是统计信息，也就是之前收集的行数、不同值的个数等等。**估错了，就会选错。**

[[flow:2]]

开头那张报表就是这样：变的是数据量，统计信息没跟上。

Oracle 12c 起有**自适应计划**，默认打开：执行时发现行数超过预想，可以当场从嵌套循环换成哈希连接。所以这个问题比以前少了，但它只能换计划里事先准备好的部分，连接顺序估错了救不回来，统计信息还是要准。

## 用到工作里

多表 SQL 慢，看执行计划时先找这一处：**估计行数（E-Rows）和实际行数（A-Rows）差很多的那一步**。从那一步往后，选择都可能是错的。

要看到实际行数，可以加 GATHER_PLAN_STATISTICS 提示执行一次，再用 DBMS_XPLAN.DISPLAY_CURSOR 查看。

三张以上的表，也是两张两张连起来的：先连两张，结果再和第三张连。所以前面估错一点，后面会越错越大。

## 常见误区

- **「嵌套循环就是慢。」** 行少时它最快，页面上的查询大多应该用它。
- **「哈希连接也需要索引。」** 不需要，它就是整张读。所以给大报表加索引常常没用。

## 小结

- 外面行少：嵌套循环，一次次去索引里找。
- 两边都多：哈希连接，各读一遍。
- 选哪种靠估计，估计靠统计信息。
`,
  terms: { "驱动表": "嵌套循环里外面那张表，先取它的行。", "哈希表": "按键直接找到值的结构，Java 的 HashMap 就是一种。", "优化器": "决定执行计划的部分，比较各种做法的估计代价。", "统计信息": "事先收集的行数、不同值个数、分布等，用来估计。" },
  sources: [
    ["Oracle 19c SQL Tuning Guide：Query Optimizer Concepts（自适应计划）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/tgsql/query-optimizer-concepts.html"],
    ["Oracle 19c SQL Tuning Guide：Joins（两种连接的适用条件、哈希表放在 PGA、放不下时用临时空间）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/tgsql/joins.html"]
  ]
});
