defineMap("spring", {
  title: "Spring：一个请求的旅程", width: 1200, height: 640,
  zones: [
    { x: 200, y: 20,  w: 230, h: 490, title: "线程：贯穿各层" },
    { x: 460, y: 20,  w: 720, h: 150, title: "Web 层（表现层）" },
    { x: 460, y: 190, w: 720, h: 150, title: "业务层" },
    { x: 460, y: 360, w: 720, h: 150, title: "数据访问层" }
  ],
  nodes: {
    client:   { x: 20,  y: 65,  w: 160, h: 80, label: "调用方\n浏览器、别的系统", group: "app", desc: "发来 HTTP 请求的一方" },
    tomcat:   { x: 220, y: 65,  w: 190, h: 80, label: "Tomcat 线程池\n每个请求一个线程", group: "proc", desc: "接收请求，分一个工作线程从头跑到尾" },
    filter:   { x: 490, y: 65,  w: 185, h: 80, label: "过滤器\n登录、编码、日志", group: "proc", desc: "Servlet Filter，Spring Security 也在这里" },
    dispatch: { x: 725, y: 65,  w: 185, h: 80, label: "分发器\nDispatcherServlet", group: "proc", desc: "按 URL 找到该调用哪个 Controller 方法" },
    ctrl:     { x: 960, y: 65,  w: 175, h: 80, label: "Controller\n收参数、给结果", group: "app", desc: "你写的接口入口" },
    tls:      { x: 220, y: 235, w: 190, h: 80, label: "线程的口袋\nThreadLocal", group: "mem", desc: "每个线程自己的一份存放处，别的线程看不到。事务和连接就绑在这里" },
    txm:      { x: 490, y: 235, w: 185, h: 80, label: "事务管理器\n开始、提交、回滚", group: "proc", desc: "TransactionManager：借连接、开事务、提交或回滚" },
    proxy:    { x: 725, y: 235, w: 185, h: 80, label: "事务代理\n包在外面的壳", group: "proc", desc: "Spring 生成的对象，包着你的 Service，方法前后处理事务" },
    service:  { x: 960, y: 235, w: 175, h: 80, label: "Service\n你的业务代码", group: "app", desc: "真正的业务对象，代理里面包着的就是它" },
    worker:   { x: 220, y: 405, w: 190, h: 80, label: "自建线程池\n@Async、Executor", group: "proc", desc: "你自己开的后台线程，和 Tomcat 的线程不是同一批" },
    pool:     { x: 725, y: 405, w: 185, h: 80, label: "连接池\nHikariCP", group: "mem", desc: "事先建好的一批数据库连接，借出去、用完还回来" },
    repo:     { x: 960, y: 405, w: 175, h: 80, label: "Mapper / JDBC\n执行 SQL", group: "app", desc: "MyBatis Mapper、JdbcTemplate、JPA Repository" },
    db:       { x: 960, y: 545, w: 185, h: 85, label: "数据库\n订单、库存", group: "disk", desc: "内部结构见「数据库」那张图" },
    remote:   { x: 725, y: 545, w: 185, h: 85, label: "别的接口\n物流、支付", group: "disk", desc: "你的代码要调用的外部 HTTP 接口" }
  },
  wires: ["client>tomcat", "tomcat>filter", "filter>dispatch", "dispatch>ctrl", "ctrl>proxy", "proxy>service", "proxy>txm", "txm>tls", "txm>pool", "service>repo", "repo>db", "service>worker", "service>remote"]
});
