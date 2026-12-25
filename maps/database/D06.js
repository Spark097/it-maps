defineLesson("database", "D06", {
  title: "外键没建索引：删一行，锁住整张子表",
  focus: "sa, sb, server, index, table",
  flows: [
    { name: "删一个客户，全公司下不了单", hint: "锁的不是一行，是整张表", steps: [
      { at: "sa, sb, table", label: "场景：清理测试客户", text: "订单表的 customer_id 是外键，指向客户表，但没建索引。A 删一个没有订单的客户，B 在给别的客户下单。②–⑤ 看原因，⑥ 是修法。" },
      { go: "sa>server", label: "A：删除客户 900", text: "数据库要先确认：没有订单还指着他，不然就不能删。" },
      { go: "server>table", label: "没有索引，只能全扫", text: "把订单表从头看到尾。扫的时候不能有人偷偷插一个客户 900 的订单，所以要把整张订单表锁住。", set: { table: "整张表锁住" } },
      { go: "sb>server", label: "B 下单，等着", text: "B 的订单和客户 900 没有任何关系，但表被锁了，一样要等。" },
      { at: "sa, sb", label: "反过来也会等", text: "如果 B 先插了订单还没提交，A 就要等 B；A 在排队时，后面所有要改订单表的人又排在 A 后面。" },
      { go: "server>index", label: "修：给外键建索引", text: "这一步是修法。有了索引，直接看 900 那个位置有没有订单，不用扫，也不用锁整张表。", set: { table: "不锁" } }
    ] },
    { name: "两个人都没错，却死锁了", hint: "ORA-00060，锁的类型是 TM", steps: [
      { at: "sa, sb, table", label: "场景：各做各的", text: "A 和 B 都是先给自己的客户改一个订单，再删一个作废的客户。改的行不同，删的客户也不同。②–⑤ 看原因，⑥ 是修法。" },
      { go: "sa>server", label: "A 改了订单 1", text: "A 在订单表上有了改动，还没提交。", set: { table: "A 有改动" } },
      { go: "sb>server", label: "B 改了订单 2", text: "不同的行，互不影响。", set: { table: "A、B 都有改动" } },
      { go: "sa>server", label: "A 删客户，等 B", text: "要锁整张订单表，可是 B 有没提交的改动。" },
      { go: "sb>server", label: "B 删客户，等 A", text: "B 也要锁整张表，A 也有没提交的改动。互相等，其中一个报 ORA-00060。" },
      { go: "server>index", label: "修：还是建索引", text: "这一步是修法。不用锁整张表，两个人就碰不到一起。", set: { table: "不锁" } }
    ] }
  ],
  body: `
**这一课只讲一件事：Oracle 不会自动给外键建索引；少了它，删父表的一行，会锁住整张子表。**

## 先看一个问题

有人在白天删了一个测试客户，只有一行，他名下一个订单都没有。那几秒里，**所有人下单都卡住了**。

~~~
DELETE FROM customers WHERE id = 900;
~~~

删的是客户表，为什么订单表动不了？

## 第一步：看它要确认什么

[[flow:0]]

主键和唯一约束，Oracle 会自动建索引。**外键不会**，要自己建。很多人以为会，所以这个坑很常见。

哪些操作会触发？按 Oracle 文档：

| 对父表做什么 | 外键没索引时，会锁子表吗 |
| --- | --- |
| DELETE 一行 | 会 |
| UPDATE 主键 | 会 |
| MERGE | 会 |
| INSERT | 不会 |
| UPDATE 别的列 | 不会 |

锁只持续到这一条语句结束，不是整个事务。听起来很短，但是：

- 子表很大时，这一条语句本身就要很久。
- 一次删 100 个客户，就要锁 100 次，每次都可能要等别人。

**有一个隐藏的触发条件：** 有些 ORM 更新时，把所有列都写进 UPDATE，包括没有变的主键。看着只改了名字，其实也在「更新主键」。

## 第二步：为什么会变成死锁

[[flow:1]]

D05 讲过，死锁是顺序相反造成的，固定顺序就能避免。这里两个人的顺序一样，改的行也不同，**怎么调整代码都没用**，因为问题在表结构上。

区分的办法，看 ORA-00060 生成的跟踪文件里锁的名字：

| 开头 | 锁的是 | 先查什么 |
| --- | --- | --- |
| TX | 行 | 代码里加锁的顺序 |
| TM | 表 | 外键有没有索引 |

## 慢，也是同一个原因

就算没有人和你抢，没索引也很慢，因为每删一行父表，都要扫一遍子表。

实测（PostgreSQL 16，子表 100 万行，删 20 个没有子行的父行）：

| 外键 | 用时 |
| --- | --- |
| 没有索引 | 738 毫秒 |
| 有索引 | 12 毫秒 |

PostgreSQL 不会因此锁整张子表，所以在它上面只是慢。锁表是 Oracle 的行为，依据是官方文档，没有在 Oracle 上实测。

**想一想：** 是不是所有外键都要建索引？

> 多数要。例外是父表**从来不删、也不改主键**，比如国家、币种，而且也不会从父表连到子表去查。索引不是免费的：每次插入子表都要多维护一个。拿不准就建，锁表的代价大得多。

## 用到工作里

找出没有索引的外键，大致是这样查（只看外键的第一列，复合外键要再核对）：

~~~
SELECT c.table_name, cc.column_name
FROM   user_constraints c
JOIN   user_cons_columns cc ON cc.constraint_name = c.constraint_name
WHERE  c.constraint_type = 'R' AND cc.position = 1
AND NOT EXISTS (
    SELECT 1 FROM user_ind_columns i
    WHERE i.table_name = c.table_name
    AND   i.column_name = cc.column_name
    AND   i.column_position = 1);
~~~

- 新建外键时，把建索引写在同一个脚本里。
- 复合索引也算，但外键列必须排在**最前面**。
- 清理主数据的批处理放到没人用的时间，也不能代替建索引，因为夜间的批处理也在写订单表。

## 练习

先自己想，再点开看答案。

### 练习 1

订单表有索引 (order_date, customer_id)。外键是 customer_id。

**想一想：** 删客户时，这个索引能用上吗？

> 不能。索引先按 order_date 排，同一个客户的订单散落在各处（D02）。外键列要排在最前面。改成 (customer_id, order_date)，既能防锁表，又能用来查「某客户最近的订单」，一个顶两个。

### 练习 2

系统里从来没有「删除客户」的功能，客户只会改状态为停用。但 DBA 还是看到了 TM 锁的死锁。

**想一想：** 可能是谁触发的？

> 除了删除，更新主键和 MERGE 也会。先查 ORM 生成的 UPDATE 是不是带上了主键列；再查同步任务，是不是用 MERGE 往客户表里写。夜间从别的系统同步主数据，很常见的就是 MERGE。

### 练习 3

有人报 ORA-00060，同事说：「按 D05 的办法，改成按订单号排序再更新就好了。」跟踪文件里写着 TM-0001a2b3。

**想一想：** 他的办法有用吗？

> 没用。TM 是表锁，和更新哪些行、按什么顺序无关。排序只能解决行锁（TX）的死锁。跟踪文件里的对象编号能查出是哪张表，再看它的外键有没有索引。

## 小结

- 外键不会自动有索引，要自己建。
- 没有它，删父表的行会锁住整张子表，还会造成改代码也修不好的死锁。
- ORA-00060 先看是 TX 还是 TM。
`,
  terms: { "父表、子表": "外键指向的是父表（客户），带着外键列的是子表（订单）。", "TM 锁": "加在整张表上的锁。", "TX 锁": "一个事务对它改过的行加的锁。" },
  sources: [
    ["Oracle Concepts：Data Concurrency and Consistency — Locks and Foreign Keys（外键没索引时锁整张子表，语句结束就放开）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/cncpt/data-concurrency-and-consistency.html"]
  ]
});
