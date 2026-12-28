defineMap("replica", {
  title: "多副本与分片：一份数据放在好几处", width: 1200, height: 640,
  zones: [
    { x: 430, y: 20,  w: 425, h: 250, title: "机房 A" },
    { x: 995, y: 20,  w: 185, h: 250, title: "机房 B" },
    { x: 430, y: 310, w: 750, h: 310, title: "分片：一份数据拆成几份" }
  ],
  nodes: {
    user:     { x: 20,  y: 270, w: 150, h: 80, label: "用户\n下单、查订单", group: "app", desc: "发请求的人，不知道后面有几个库" },
    app:      { x: 220, y: 270, w: 170, h: 80, label: "订单服务\n决定读写哪里", group: "app", desc: "你的代码：写去主库，读可以去从库；分片时还要先找到在哪个库" },
    primary:  { x: 455, y: 60,  w: 190, h: 80, label: "主库\n只有它能写", group: "disk", desc: "所有写入都先在这里完成" },
    stream:   { x: 455, y: 170, w: 190, h: 80, label: "复制流\n按顺序发改动", group: "proc", desc: "主库把改了什么（WAL、redo）按顺序发给从库" },
    replica1: { x: 665, y: 60,  w: 180, h: 80, label: "从库 1\n同机房，只读", group: "disk", desc: "收到改动后照着做一遍，总比主库晚一点" },
    wan:      { x: 865, y: 170, w: 120, h: 80, label: "跨机房网络\n可能断开", group: "bad", desc: "两个机房之间的线路，会慢，也会断" },
    replica2: { x: 1010, y: 60,  w: 160, h: 80, label: "从库 2\n另一个机房", group: "disk", desc: "离机房 B 的用户近；跨机房复制，晚得更多" },
    appB:     { x: 1010, y: 170, w: 160, h: 80, label: "机房 B 的服务\n离那边的用户近", group: "app", desc: "部署在机房 B 的同一套订单服务" },
    router:   { x: 455, y: 340, w: 190, h: 80, label: "分片路由\n这一行在哪个库", group: "proc", desc: "按分片键算出数据在哪个分片" },
    ring:     { x: 690, y: 340, w: 190, h: 80, label: "分配表\n取模、范围或哈希环", group: "mem", desc: "规定哪些键归哪个分片" },
    shard1:   { x: 460, y: 500, w: 160, h: 80, label: "分片 1", group: "disk", desc: "一部分订单" },
    shard2:   { x: 640, y: 500, w: 160, h: 80, label: "分片 2", group: "disk", desc: "另一部分订单" },
    shard3:   { x: 820, y: 500, w: 160, h: 80, label: "分片 3", group: "disk", desc: "又一部分订单" },
    shard4:   { x: 1000, y: 500, w: 160, h: 80, label: "分片 4\n新加的", group: "disk", desc: "扩容时新加的库，要从别的分片搬数据过来" }
  },
  wires: ["user>app", "app>primary", "app>replica1", "primary>stream", "stream>replica1", "stream>wan", "wan>replica2", "appB>replica2", "appB>wan", "app>router", "router>ring", "router>shard1", "router>shard2", "router>shard3", "router>shard4"]
});
