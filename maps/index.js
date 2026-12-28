defineIndex([
  { id: "database", short: "数据库", title: "Oracle 数据库内部", desc: "一条 SQL 进去以后，经过哪些内存、哪些进程，最后落到哪个文件。", lessons: ["D01", "D02", "D03", "D04", "D05", "D06", "D07", "D08", "D09", "D10"] },
  { id: "java", short: "Java", title: "Java / JVM：一个进程里的内存", desc: "对象放在哪、什么时候收走，类从哪个 jar 来，内存满了怎么找原因。", lessons: ["J01", "J02", "J03"] },
  { id: "spring", short: "Spring", title: "Spring：一个请求的旅程", desc: "请求经过哪些层，事务由谁开，连接和线程什么时候会用光。", lessons: ["S01", "S02", "S03", "S04", "S05", "S06"] },
  { id: "cache", short: "缓存", title: "缓存：同一份数据有了两份", desc: "改了数据库，缓存怎么跟上；缓存失效时，数据库怎么不被压垮；多台机器怎么看到同样的值。", lessons: ["C01", "C02", "C03", "C04", "C05"] },
  { id: "sync", short: "数据同步", title: "两个系统之间的数据同步", desc: "网络会断、消息会重复也会乱序，怎么让两边最后对得上。", lessons: ["Y01", "Y02", "Y03", "Y04", "Y05", "Y06", "Y07", "Y08"] },
  { id: "replica", short: "多副本", title: "多副本与分片：一份数据放在好几处", desc: "从库为什么读到旧值，加一台库要搬多少数据，网络断了两边该听谁的。", lessons: ["R01", "R02", "R03"] },
  { id: "security", short: "Web 安全", title: "Web 安全：从浏览器到数据库", desc: "一个请求要过哪几道检查，每种攻击钻的是哪一道的空子；系统之间怎么互相确认身份。", lessons: ["W01", "W02", "W03", "W04", "W05", "W06", "W07", "W08", "W09"] },
  { id: "ops", short: "上线之后", title: "上线之后：部署与排查", desc: "发布时怎么不丢请求，系统慢了怎么一步步缩小范围，改表结构怎么不影响正在跑的程序。", lessons: ["P01", "P02", "P03", "P04", "P05", "P06"] },
  { id: "agent", short: "AI agent", title: "AI agent：一轮一轮的循环", desc: "模型只会写字，它怎么替你改文件、查订单，又会在哪里出错。", lessons: ["A01", "A02", "A03", "A04", "A05", "A06"] }
]);
