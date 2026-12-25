defineMap("agent", {
  title: "AI agent：一轮一轮的循环", width: 1200, height: 640,
  zones: [
    { x: 230, y: 20,  w: 570, h: 600, title: "你的程序" },
    { x: 890, y: 20,  w: 290, h: 150, title: "模型服务商" },
    { x: 890, y: 195, w: 290, h: 425, title: "外面的东西" }
  ],
  nodes: {
    user:  { x: 25,  y: 60,  w: 160, h: 80, label: "你\n提出要求", group: "app", desc: "用 agent 的人" },
    loop:  { x: 265, y: 60,  w: 200, h: 80, label: "循环程序\n一轮一轮地转", group: "proc", desc: "你写的 while 循环：问模型、执行工具、把结果送回去" },
    ctx:   { x: 265, y: 210, w: 200, h: 80, label: "对话记录\n每次全部重发", group: "mem", desc: "这次对话里的所有内容，也叫上下文" },
    sub:   { x: 265, y: 360, w: 200, h: 80, label: "子 agent\n另开一份记录", group: "proc", desc: "同样的循环，但有自己单独的对话记录" },
    note:  { x: 265, y: 510, w: 200, h: 80, label: "笔记文件\n下次还在", group: "disk", desc: "写在磁盘上的记录，换一次对话也能读到" },
    perm:  { x: 560, y: 210, w: 200, h: 80, label: "权限检查\n放行、拒绝、问人", group: "proc", desc: "工具执行之前的关口，由代码判断，不由模型判断" },
    run:   { x: 560, y: 360, w: 200, h: 80, label: "工具\n你写的函数", group: "proc", desc: "真正动手的地方：读文件、查库、调接口" },
    index: { x: 560, y: 510, w: 200, h: 80, label: "资料索引\n切块、可检索", group: "disk", desc: "事先把资料切成小块，建好索引" },
    model: { x: 935, y: 60,  w: 200, h: 80, label: "模型\n只会输出文字", group: "app", desc: "收到一段文字，输出一段文字。不记得上一次请求" },
    files: { x: 935, y: 235, w: 200, h: 80, label: "文件和命令\n代码、终端", group: "disk", desc: "你电脑上的文件和命令行" },
    web:   { x: 935, y: 365, w: 200, h: 80, label: "网页和邮件\n别人写的内容", group: "bad", desc: "内容由别人控制，不能完全相信" },
    biz:   { x: 935, y: 500, w: 200, h: 80, label: "订单系统\n会改真数据", group: "disk", desc: "数据库、公司内部接口，改了就是真的改了" }
  },
  wires: ["user>loop", "loop>model", "loop>ctx", "loop>perm", "perm>run", "run>files", "run>web", "run>biz", "run>index", "loop>sub", "run>note"]
});
