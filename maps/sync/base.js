defineMap("sync", {
  title: "两个系统之间的数据同步", width: 1200, height: 640,
  zones: [
    { x: 20,  y: 20, w: 420, h: 440, title: "订单系统（A）" },
    { x: 760, y: 20, w: 420, h: 440, title: "库存系统（B）" }
  ],
  nodes: {
    appA:   { x: 130, y: 60,  w: 200, h: 80, label: "订单服务\n发起方", group: "app", desc: "收到下单请求，要让库存系统扣库存" },
    order:  { x: 45,  y: 210, w: 170, h: 80, label: "订单表", group: "disk", desc: "订单系统自己的业务表" },
    outbox: { x: 250, y: 210, w: 170, h: 80, label: "待发消息表\noutbox", group: "disk", desc: "和订单表在同一个数据库，存「要告诉别人的事」" },
    relay:  { x: 250, y: 360, w: 170, h: 80, label: "搬运任务\n定时发送", group: "proc", desc: "反复读待发消息表，发出去，再标记已发" },
    net:    { x: 505, y: 60,  w: 190, h: 80, label: "网络\nHTTP 调用", group: "proc", desc: "请求和响应都可能丢，也可能很慢" },
    mq:     { x: 505, y: 360, w: 190, h: 80, label: "消息队列\nKafka、MQ", group: "proc", desc: "先存下消息，再交给接收方" },
    appB:   { x: 870, y: 60,  w: 200, h: 80, label: "库存服务\n接收方", group: "app", desc: "收到请求或消息，扣库存" },
    dedup:  { x: 785, y: 210, w: 170, h: 80, label: "已处理表\n防重复", group: "disk", desc: "记下处理过的请求编号，编号上有唯一约束" },
    stock:  { x: 990, y: 210, w: 170, h: 80, label: "库存表", group: "disk", desc: "库存系统自己的业务表" },
    dead:   { x: 875, y: 360, w: 190, h: 80, label: "待人工处理\n死信队列", group: "bad", desc: "试了很多次都不成功的消息放这里，等人看" },
    recon:  { x: 505, y: 520, w: 190, h: 80, label: "对账任务\n每天比一遍", group: "proc", desc: "拿两边的数据来比，找出对不上的" }
  },
  wires: ["appA>net", "net>appB", "appA>order", "appA>outbox", "outbox>relay", "relay>mq", "mq>appB", "appB>dedup", "appB>stock", "recon>order", "recon>stock", "recon>dead"]
});
