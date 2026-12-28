defineMap("database", {
  title: "Oracle 数据库内部", width: 1200, height: 640,
  zones: [
    { x: 240, y: 8, w: 600, h: 132, title: "服务进程：每个会话一个，PGA 归它私有" },
    { x: 240, y: 165, w: 930, h: 130, title: "共享内存 SGA：所有会话共用" },
    { x: 240, y: 325, w: 930, h: 100, title: "后台进程：负责写磁盘" },
    { x: 240, y: 470, w: 930, h: 140, title: "磁盘" }
  ],
  nodes: {
    sa:     { x: 30,  y: 50,  w: 150, h: 70, label: "会话 A\n你的 Java 程序", group: "app", desc: "一个数据库连接，对应一个会话" },
    sb:     { x: 30,  y: 200, w: 150, h: 70, label: "会话 B\n另一个连接", group: "app", desc: "另一个连接，和 A 同时在跑" },
    server: { x: 270, y: 45,  w: 200, h: 80, label: "服务进程\n替会话干活", group: "proc", desc: "替会话解析 SQL、读块、改块的进程。默认每个会话一个，图上只画一个" },
    pga:    { x: 600, y: 45,  w: 210, h: 80, label: "私有内存 PGA\n排序、哈希", group: "mem", desc: "服务进程自己的内存，别的会话看不到" },
    plan:   { x: 270, y: 200, w: 200, h: 75, label: "执行计划缓存", group: "mem", desc: "属于 shared pool，存解析过的 SQL 和它的执行计划" },
    buf:    { x: 580, y: 200, w: 230, h: 75, label: "数据块缓存", group: "mem", desc: "buffer cache：磁盘上数据块的内存副本，表、索引、undo 的块都在这里" },
    rbuf:   { x: 920, y: 200, w: 210, h: 75, label: "redo 缓冲", group: "mem", desc: "redo log buffer：还没写到磁盘的改动记录" },
    dbwr:   { x: 580, y: 353, w: 230, h: 60, label: "DBWn 写数据块", group: "proc", desc: "后台慢慢把改过的数据块写回数据文件" },
    lgwr:   { x: 920, y: 353, w: 210, h: 60, label: "LGWR 写日志", group: "proc", desc: "把 redo 缓冲写到 redo 日志文件，提交时马上写" },
    index:  { x: 270, y: 505, w: 170, h: 80, label: "索引", group: "disk", desc: "按键值排好序，每一项带着行的地址 rowid" },
    table:  { x: 480, y: 505, w: 190, h: 80, label: "表", group: "disk", desc: "订单表 orders、库存表 stock 的数据块" },
    undo:   { x: 710, y: 505, w: 160, h: 80, label: "undo 旧值", group: "disk", desc: "改动之前的旧值，用来回滚和给别人看旧版本" },
    redo:   { x: 920, y: 505, w: 210, h: 80, label: "redo 日志文件", group: "disk", desc: "按顺序记下的所有改动，断电后靠它恢复" }
  },
  wires: ["sa>server", "sb>server", "server>pga", "server>plan", "server>buf", "server>rbuf", "index>buf", "table>buf", "undo>buf", "buf>dbwr", "dbwr>table", "rbuf>lgwr", "lgwr>redo"]
});
