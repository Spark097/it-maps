defineMap("cache", {
  title: "缓存：同一份数据有了两份", width: 1200, height: 640,
  zones: [
    { x: 430, y: 50,  w: 460, h: 150, title: "应用 1 的进程：本地缓存只有它看得到" },
    { x: 430, y: 410, w: 460, h: 150, title: "应用 2 的进程：另一份内存" },
    { x: 945, y: 20,  w: 240, h: 295, title: "Redis：所有应用共用" },
    { x: 945, y: 345, w: 240, h: 140, title: "数据库：以它为准" }
  ],
  nodes: {
    user:   { x: 20,  y: 270, w: 150, h: 80, label: "用户\n查库存", group: "app", desc: "不停地刷新页面的人" },
    lb:     { x: 220, y: 270, w: 165, h: 80, label: "负载均衡\n轮流分", group: "proc", desc: "把请求轮流分给两台应用" },
    app1:   { x: 460, y: 90,  w: 170, h: 80, label: "应用 1\n你的代码", group: "app", desc: "第一台应用服务器" },
    local1: { x: 690, y: 90,  w: 170, h: 80, label: "本地缓存 1\n在应用的内存里", group: "mem", desc: "比如 Caffeine，或一个 Map。最快，但只有这一台看得到" },
    app2:   { x: 460, y: 450, w: 170, h: 80, label: "应用 2\n同样的代码", group: "app", desc: "第二台应用服务器，代码完全一样，内存是分开的" },
    local2: { x: 690, y: 450, w: 170, h: 80, label: "本地缓存 2\n另一份内存", group: "mem", desc: "第二台自己的那份，和第一台互不知道" },
    redis:  { x: 970, y: 60,  w: 190, h: 80, label: "Redis\n大家共用的缓存", group: "mem", desc: "单独的缓存服务，所有应用看到的是同一份。要走一次网络" },
    chan:   { x: 970, y: 215, w: 190, h: 80, label: "广播频道\nRedis 发布订阅", group: "proc", desc: "发一条消息，所有正在听的应用都会收到。没在听的就错过了" },
    db:     { x: 970, y: 385, w: 190, h: 80, label: "数据库\n以它为准", group: "disk", desc: "真正的数据在这里。缓存丢了可以再读，它不能丢" },
    job:    { x: 970, y: 520, w: 190, h: 80, label: "批处理\n直接改数据库", group: "app", desc: "另一个程序，不知道有缓存这回事" }
  },
  wires: ["user>lb", "lb>app1", "lb>app2", "app1>local1", "app2>local2", "app1>redis", "app1>db", "app2>db", "redis>chan", "chan>local1", "chan>local2", "job>db"]
});
