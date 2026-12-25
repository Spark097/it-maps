defineMap("ops", {
  title: "上线之后：部署与排查", width: 1200, height: 640,
  zones: [
    { x: 470, y: 20,  w: 230, h: 310, title: "你的应用，两个版本" },
    { x: 470, y: 440, w: 710, h: 180, title: "观测：系统留下的三种记录" }
  ],
  nodes: {
    user:   { x: 20,  y: 220, w: 160, h: 80, label: "用户\n一直在发请求", group: "app", desc: "浏览器、手机，或别的系统。你发布的时候他们不会停" },
    deploy: { x: 245, y: 60,  w: 165, h: 80, label: "发布系统\n停旧的、起新的", group: "proc", desc: "Kubernetes、Jenkins 脚本，或者手工操作的人" },
    lb:     { x: 245, y: 220, w: 165, h: 80, label: "负载均衡\n把请求分出去", group: "proc", desc: "Nginx、F5、Kubernetes Service。隔一会儿检查一次每台还能不能用" },
    v1:     { x: 495, y: 60,  w: 180, h: 80, label: "旧版本实例\n正在运行", group: "app", desc: "发布之前在跑的那一份程序" },
    v2:     { x: 495, y: 220, w: 180, h: 80, label: "新版本实例\n正在运行", group: "app", desc: "这次要上线的程序。发布过程中，它和旧版本同时在跑" },
    db:     { x: 790, y: 60,  w: 180, h: 80, label: "数据库\n客户表", group: "disk", desc: "两个版本共用同一个数据库" },
    stock:  { x: 790, y: 220, w: 180, h: 80, label: "库存接口\n别的系统", group: "app", desc: "你的应用要调用的另一个系统" },
    you:    { x: 245, y: 490, w: 165, h: 80, label: "你\n在查问题", group: "app", desc: "接到「系统很慢」这句话的人" },
    metric: { x: 495, y: 490, w: 180, h: 80, label: "指标\n每分钟一个数字", group: "disk", desc: "请求数、错误率、耗时、CPU。看整体，看不到某一个请求" },
    trace:  { x: 735, y: 490, w: 180, h: 80, label: "链路\n一个请求的各段", group: "disk", desc: "一个请求经过哪些系统，每一段用了多久" },
    log:    { x: 975, y: 490, w: 180, h: 80, label: "日志\n当时发生了什么", group: "disk", desc: "程序打印的文字，细节最多，也最难找" }
  },
  wires: ["user>lb", "lb>v1", "lb>v2", "deploy>v1", "deploy>v2", "v1>db", "v2>db", "v2>stock", "v2>metric", "v2>trace", "v2>log", "you>metric"]
});
