defineMap("java", {
  title: "Java / JVM：一个进程里的内存", width: 1200, height: 640,
  zones: [
    { x: 20,  y: 20,  w: 230, h: 600, title: "磁盘" },
    { x: 290, y: 20,  w: 240, h: 280, title: "类：加载器、元空间（堆外）" },
    { x: 570, y: 20,  w: 610, h: 280, title: "堆：线程共享，-Xmx 只管这一块" },
    { x: 290, y: 340, w: 610, h: 170, title: "线程：各有自己的栈" },
    { x: 930, y: 340, w: 250, h: 170, title: "堆外内存：不归 -Xmx 管" }
  ],
  nodes: {
    jarOld:  { x: 45,  y: 60,  w: 180, h: 80, label: "money-1.0.jar\n旧版本", group: "disk", desc: "一个依赖包的旧版本，里面少一个方法" },
    jarNew:  { x: 45,  y: 190, w: 180, h: 80, label: "money-2.0.jar\n新版本", group: "disk", desc: "同一个依赖包的新版本" },
    dump:    { x: 45,  y: 510, w: 180, h: 80, label: "堆转储文件\n堆的一张快照", group: "disk", desc: "heap dump：把某一刻堆里所有对象写成一个文件，用来查谁占了内存" },
    loader:  { x: 320, y: 60,  w: 180, h: 80, label: "类加载器\n按顺序找类", group: "proc", desc: "第一次用到某个类时，去 jar 里把它找出来" },
    meta:    { x: 320, y: 190, w: 180, h: 80, label: "元空间\n类的结构", group: "mem", desc: "放类有哪些方法、哪些字段。在堆外面。JDK 7 及以前叫永久代" },
    t1:      { x: 320, y: 390, w: 180, h: 80, label: "线程 1\n局部变量在栈上", group: "app", desc: "正在跑你的代码的线程。栈上的变量指着堆里的对象" },
    t2:      { x: 520, y: 390, w: 180, h: 80, label: "线程 2\n另一个请求", group: "app", desc: "同时在处理的另一个请求" },
    eden:    { x: 600, y: 70,  w: 160, h: 80, label: "Eden\n新对象在这里", group: "mem", desc: "年轻代的一部分，new 出来的对象先放这里" },
    surv:    { x: 800, y: 70,  w: 160, h: 80, label: "Survivor\n活过几次的", group: "mem", desc: "年轻代的一部分，放刚刚活过回收的对象" },
    old:     { x: 1000, y: 70, w: 160, h: 80, label: "老年代\n活了很久的", group: "mem", desc: "活过多次回收的对象搬到这里" },
    statics: { x: 600, y: 190, w: 160, h: 80, label: "静态变量\n一直都在", group: "mem", desc: "static 字段。类不卸载，它就一直在，它指着的对象也一直在" },
    gc:      { x: 720, y: 390, w: 160, h: 80, label: "GC 线程\n回收没人用的", group: "proc", desc: "从线程栈和静态变量出发，找出还有用的对象，其余的清掉" },
    direct:  { x: 965, y: 390, w: 160, h: 80, label: "堆外内存\n网络、文件缓冲", group: "mem", desc: "直接内存。NIO、Netty 用它收发数据，不归 -Xmx 管" }
  },
  wires: ["jarOld>loader", "jarNew>loader", "loader>meta", "t1>eden", "t2>eden", "eden>surv", "surv>old", "statics>old", "gc>old", "t2>direct", "old>dump"]
});
