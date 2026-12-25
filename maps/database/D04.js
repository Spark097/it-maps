defineLesson("database", "D04", {
  title: "UPDATE 与提交：断电为什么不丢",
  focus: "sa, server, buf, rbuf, lgwr, redo, dbwr, table, undo",
  flows: [
    { name: "一次扣库存，从 UPDATE 到 COMMIT", hint: "提交时到底写了哪个文件", steps: [
      { at: "sa, table", label: "场景：库存 10 扣 1", text: "程序执行 UPDATE stock SET qty = qty - 1 WHERE item = 'A100'，然后 COMMIT。要看的是：COMMIT 返回成功那一刻，磁盘上改了什么。", set: { table: "qty = 10" } },
      { go: "sa>server", label: "程序发来 UPDATE", text: "SQL 经过 JDBC 连接，交给这个会话的服务进程。" },
      { go: "table>buf", label: "数据块读进缓存", text: "要改的那一行在某个数据块里。缓存里没有，就先从磁盘读进来。所有修改都在内存里做，不直接改文件。", set: { buf: "qty = 10" } },
      { go: "server>rbuf", label: "记下改动 redo", text: "在 redo 缓冲里记一笔：哪个块、哪个位置、改成什么。undo 的改动也会记进来。", set: { rbuf: "10 → 9" } },
      { go: "server>buf", label: "改内存里的块", text: "行上加锁，qty 改成 9，同时把旧值 10 记进 undo（undo 的块也在这块缓存里）。现在内存是 9，磁盘上的表还是 10。", set: { buf: "qty = 9，旧值 10" } },
      { go: "sa>server", label: "程序发来 COMMIT", text: "到这里，磁盘上还什么都没变。这时断电，这笔修改就没了，但它本来也没提交，所以不算丢。" },
      { go: "rbuf>lgwr", label: "叫醒 LGWR", text: "服务进程在 redo 缓冲里放一条提交记录，然后等 LGWR。" },
      { go: "lgwr>redo", label: "redo 落盘", text: "LGWR 把这个事务的 redo 连同提交记录写到日志文件。这是提交唯一要等的一次写磁盘，而且是接着文件尾巴写，很快。", set: { redo: "10 → 9 已提交" } },
      { go: "server>sa", label: "COMMIT 返回成功", text: "注意看左边的表：磁盘上还是 10。提交成功的意思是「redo 已经在磁盘上」，不是「表文件已经改好」。" },
      { go: "dbwr>table", label: "DBWn 稍后写表", text: "过一会儿，DBWn 把攒下来的改动块一批写回数据文件。这一步和你的提交没有先后关系，也没人等它。", set: { table: "qty = 9" } }
    ] },
    { name: "提交后马上断电，怎么找回来", hint: "表文件是旧的，靠 redo 补上", steps: [
      { at: "buf, redo, table", label: "场景：提交后断电", text: "接上一个流程，停在 COMMIT 刚返回、DBWn 还没写表的时候，机器断电。期望：重启后库存是 9。磁盘上的表却还是 10。", set: { buf: "内存清空", redo: "10 → 9 已提交", table: "qty = 10" } },
      { go: "redo>server", label: "重启后先读 redo", text: "数据库启动时发现上次不是正常关机，就从日志里找出「可能还没写进表文件」的那一段。真正做这件事的是恢复用的后台进程，图上用服务进程代表。" },
      { go: "table>buf", label: "读出旧的数据块", text: "把涉及的块从表文件读进内存，它还是旧值 10。", set: { buf: "qty = 10" } },
      { go: "server>buf", label: "照 redo 重做一遍", text: "按日志把改动重新做一次，10 变成 9。这叫前滚。", set: { buf: "qty = 9" } },
      { at: "undo, buf", label: "没提交的退回去", text: "日志里也可能有没提交的改动，重做之后再用 undo 里的旧值退回去。这叫回滚。最后的结果是：提交过的都在，没提交的都不在。" },
      { go: "dbwr>table", label: "之后照常写表", text: "恢复完成，DBWn 像平时一样慢慢把块写回文件。", set: { table: "qty = 9" } }
    ] }
  ],
  body: `
**这一课只讲一件事：COMMIT 返回成功时，写到磁盘上的是日志，不是表。**

## 先看一个问题

程序扣了一次库存，然后提交：

~~~
UPDATE stock SET qty = qty - 1 WHERE item = 'A100';   -- 10 变成 9
COMMIT;                                               -- 返回成功
~~~

COMMIT 刚返回，机器断电。这时去看磁盘上的表文件，那一行**很可能还是 10**。

可是重启之后，查出来是 9。旧文件里的 10 是怎么变成 9 的？

## 第一步：改动都先发生在内存里

磁盘慢，所以 Oracle 不会每改一行就写一次表文件。它把数据块读进**数据块缓存**，在内存里改，过后再写回去。

硬件底图 L07 里，操作系统的页缓存也是这样：先写内存，稍后落盘。带来的问题也一样：**断电时内存里的东西会没**。

## 第二步：先把「改了什么」写到磁盘

最直接的办法是：提交时把改过的块全写回表文件。但这样很慢，一个事务可能改了几十个块，它们散在磁盘各处，每个块还要整块写。

Oracle 换了一个办法，只写一条短短的记录：

~~~
 要写的东西          大小        写在哪
 改过的数据块        每块几 KB    散在各处
 redo 记录          很短         接在日志文件末尾
~~~

这条记录叫 **redo**，意思是「照着它能重做一遍」。提交时只等 redo 写到磁盘，表文件以后再说。

[[flow:0]]

播放到第 ⑨ 步停一下，看看图上几处的值：内存是 9，redo 里有 10 → 9，表文件还是 10。**这就是提交成功时的真实状态。**

这条规矩叫**先写日志**：改过的块写回表文件之前，对应的 redo 必须已经在磁盘上。

## 第三步：断电后，用日志补上

表文件旧没关系，因为日志里有补的办法。重启时做两件事：

1. **前滚**：照 redo 重做一遍，把没来得及写进表文件的改动补上。
2. **回滚**：没提交的事务，用 undo 里的旧值退回去。

[[flow:1]]

redo 和 undo 名字像，方向相反：

| | redo | undo |
| --- | --- | --- |
| 记的是 | 改成了什么 | 改之前是什么 |
| 用来 | 补上丢掉的改动 | 退回旧值 |
| 什么时候用 | 断电重启 | 回滚，还有给别人看旧版本（D05） |

**想一想：** 一个事务改了 100 万行，COMMIT 会比改 1 行慢很多吗？

> 通常不会慢很多。UPDATE 执行期间，LGWR 已经陆续把 redo 写出去了，COMMIT 只需要等剩下的一小段。慢的是 UPDATE 本身。反过来，ROLLBACK 会很慢，因为要把 100 万行一行行退回去。

## 用到工作里

批量同步时，**每插一行就提交一次**，等于每行都等一次磁盘。改成攒几百到几千行提交一次，等的次数就少几百倍。

但也不要几百万行才提交一次：锁会占很久，中途失败要全部回滚。

## 常见误区

- **「提交了就是写进表了。」** 写进的是 redo 日志，表文件稍后才更新。
- **「没提交的数据一定不在表文件里。」** 可能在。DBWn 腾内存时，会把还没提交的块也写出去，靠 undo 保证能退回来。

## 小结

- 修改先在内存里做。
- 提交时只等 redo 落盘。
- 断电后，redo 补上已提交的，undo 退掉没提交的。
`,
  terms: { "redo": "改动记录，写着哪个块改成了什么。断电后照着重做。", "undo": "改动之前的旧值。用来回滚，也用来给别的查询看旧版本。", "脏块": "内存里改过、还没写回表文件的数据块。", "SGA": "System Global Area，所有会话共用的内存。" },
  sources: [
    ["Oracle 19c Concepts：Memory Architecture（提交后写 redo，数据块由 DBW 稍后写）", "https://docs.oracle.com/en/database/oracle/oracle-database/19/cncpt/memory-architecture.html"],
    ["Oracle Concepts：Process Architecture（LGWR、DBW 与先写日志）", "https://docs.oracle.com/en/database/oracle/oracle-database/26/cncpt/process-architecture.html"]
  ]
});
