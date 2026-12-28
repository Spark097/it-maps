defineLesson("spring", "S01", {
  title: "请求经过哪些层：出错时先看走到哪了",
  focus: "client, tomcat, filter, dispatch, ctrl, proxy, service, repo, db",
  flows: [
    { name: "一次下单请求，从头走到尾", hint: "一个线程走完全程", steps: [
      { at: "client, ctrl", label: "场景：POST /orders", text: "调用方发来一个下单请求。看它进到你写的代码之前，先经过了哪些东西。" },
      { go: "client>tomcat", label: "Tomcat 分一个线程", text: "从线程池里拿一个线程，比如 exec-3。这个请求后面所有的活，都由 exec-3 一个人干。" },
      { go: "tomcat>filter", label: "先过过滤器", text: "检查登录、设编码、记日志。Spring Security 就在这里，没登录的在这一层就被挡回去。" },
      { go: "filter>dispatch", label: "分发器找方法", text: "按 URL 和请求方法，找到对应的是 OrderController.create()。" },
      { go: "dispatch>ctrl", label: "转参数，调 Controller", text: "把 JSON 转成 Java 对象，做 @Valid 检查，再调用你的方法。JSON 格式不对的话，你的方法根本不会被调用。" },
      { go: "ctrl>proxy", label: "调 Service，先到代理", text: "Controller 手里的 orderService 其实是一个代理对象。它先开事务，再叫真正的 Service。" },
      { go: "proxy>service", label: "执行业务代码", text: "这才到你写的业务逻辑。" },
      { go: "service>repo", label: "执行 SQL", text: "Mapper 用当前事务的那个连接，把 SQL 发出去。" },
      { go: "repo>db", label: "等数据库", text: "exec-3 停在这里等结果。等的时候不耗 CPU，但这个线程也干不了别的。" },
      { go: "tomcat>client", label: "原路返回", text: "结果按相反的顺序一层层退回去：代理提交事务，分发器把对象转成 JSON，过滤器收尾，线程还给线程池。" }
    ] },
    { name: "数据库变慢，整个系统没反应", hint: "线程都在等，新请求排不上", steps: [
      { at: "tomcat, db", label: "场景：一条慢 SQL", text: "有个报表接口的 SQL 突然要 30 秒。期望：只有报表慢。实际：连登录都卡住了。②–④ 看原因，⑤ 是修法。" },
      { go: "repo>db", label: "线程停着等 30 秒", text: "每个报表请求占住一个线程，等的时候不放手。" },
      { go: "client>tomcat", label: "请求继续来", text: "用户刷新，又占一个。Spring Boot 里 Tomcat 默认最多 200 个线程（没开虚拟线程时），迟早占满。" },
      { at: "tomcat, client", label: "登录请求在排队", text: "登录本身很快，但没有空闲线程来跑它。CPU 几乎是闲着的，系统却像死了一样。" },
      { at: "repo, db, tomcat", label: "修：限时，加隔离", text: "这一步是修法。给 SQL 和外部调用都设超时，到时间就放手；慢的报表放到单独的线程池，满了只影响它自己。" }
    ] },
    { name: "带事务的请求：连接借来、放进口袋、再还回去", hint: "线程、事务、连接是绑在一起的", steps: [
      { at: "tomcat, txm, pool, tls", label: "场景：带事务的下单", text: "OrderService.create() 上有 @Transactional，里面两条 SQL：插订单、扣库存。看数据库连接从哪来、放在哪、什么时候还。", set: { tomcat: "exec-3 在干活" } },
      { go: "ctrl>proxy", label: "先撞上代理", text: "Controller 调的是代理。代理在调你的方法之前，先去开事务。" },
      { go: "proxy>txm", label: "叫事务管理器开事务", text: "开事务要有一条数据库连接，事务管理器去借。" },
      { go: "txm>pool", label: "从连接池借一条", text: "连接池里是事先建好的连接，默认最多 10 条。借一条，记作 #3，执行 begin。", set: { pool: "借出 1 条" } },
      { go: "txm>tls", label: "放进线程的口袋", text: "把 #3 放进 exec-3 自己的口袋（ThreadLocal）。别的线程看不到这个口袋。", set: { tls: "连接 #3" } },
      { go: "proxy>service", label: "执行你的业务代码", text: "现在才进入你写的 create()。" },
      { go: "service>repo", label: "第一条 SQL：插订单", text: "Mapper 要发 SQL，但它不自己借连接。" },
      { go: "repo>tls", label: "从口袋里取连接", text: "到 exec-3 的口袋里取出 #3。第二条扣库存的 SQL 也一样取 #3，所以两条在同一个事务里。" },
      { go: "repo>db", label: "两条 SQL 都用 #3", text: "exec-3 停下来等数据库回结果。" },
      { go: "txm>tls", label: "提交，清空口袋", text: "方法正常结束，代理叫事务管理器从口袋取出 #3，执行 commit，然后清空口袋。抛了异常就是 rollback。", set: { tls: "" } },
      { go: "txm>pool", label: "连接还回连接池", text: "#3 回到池子里，别的请求可以借了。", set: { pool: "" } },
      { go: "tomcat>client", label: "线程也还回去", text: "返回结果，exec-3 回到 Tomcat 线程池。一个请求借了两样东西：一个线程、一条连接。", set: { tomcat: "" } }
    ] }
  ],
  body: `
**这一课只讲一件事：一个请求由一个线程从头走到尾，中间一层套一层，出错时先分清走到了哪一层。**

## 先看一个问题

接口返回 400，你在 Controller 第一行打了断点，**断点没进去**。日志里也没有你的任何输出。请求去哪了？

它在到达你的代码之前就被挡回去了。先看前面有什么。

## 第一步：到你的代码之前有三层

~~~
 框架的代码   Tomcat 线程池 → 过滤器 → 分发器
 你的代码     → Controller → 代理 → Service → SQL
                             └ 这一层也是框架加的
~~~

[[flow:0]]

现在可以回答开头的问题：400 多半是第 ⑤ 步出的错，JSON 转不成对象，或者 @Valid 没通过，所以断点进不去。

## 第二步：按现象找到层

| 现象 | 多半停在哪层 |
| --- | --- |
| 连不上，或一直没响应 | Tomcat 线程占满，或请求没到这台机器 |
| 401、403，断点没进 | 过滤器（登录、权限） |
| 404 | 分发器，没有对应的地址 |
| 405 | 分发器，地址有，但不接受这种请求方法，比如该用 POST 却用了 GET |
| 400、415，断点没进 | 分发器转参数 |
| 过滤器有日志，断点没进，也不是上面几种 | 拦截器：在分发器里面，找到方法之后、调用之前，它可以直接挡回去 |
| 500，有你的类名 | Controller 之后，看堆栈 |

堆栈里会看到很多带 CGLIB 或 $Proxy 的类名，那就是代理，不用怕。

## 第三步：一个线程走到底

整个过程只用**一个线程**，没有接力。好处是简单，堆栈从头到尾是连着的。坏处是：它在等数据库时，也占着位置。

[[flow:1]]

所以「系统没反应，CPU 却很闲」，先想到线程都在等。用 jstack 看一眼，如果几百个线程停在同一个地方，那里就是原因。硬件底图 L11 讲过怎么看。

**想一想：** 把 Tomcat 的线程数从 200 调到 2000，能解决上面的问题吗？

> 只能晚一点卡住。请求还在不断进来，2000 个也会占满，而且 2000 个线程一起压向数据库，数据库会更慢。先解决「等太久」，再谈线程数。

## 第四步：事务和连接挂在线程身上

图是按常见的三层分的：Web 层、业务层、数据访问层，请求从上往下走。左边一列不是一层，是**线程**：同一个线程从 Web 层一直跑到数据访问层，所以它贯穿各层。事务管理器、连接池和线程的口袋，就是靠「一个请求一个线程」串起来的：

[[flow:2]]

先分清两种池：

| | Tomcat 线程池 | 连接池 |
| --- | --- | --- |
| 池里是什么 | 线程，干活的 | 数据库连接，通往数据库的线 |
| 默认多少 | 200 个 | HikariCP 10 条 |
| 什么时候借 | 请求进来 | 开事务，或者执行 SQL 时 |

连接借来以后放在**当前线程的口袋**里，所以同一个线程上的几条 SQL 能共用一个事务。这也解释了后面几课的问题：

| 出事的地方 | 样子 | 哪一课 |
| --- | --- | --- |
| 代理 | 自己调自己，没经过代理，就没人去开事务 | S02 |
| 连接池 | 连接借出去太久，别的请求借不到 | S03 |
| 自建线程池 | 换了一个线程，它的口袋是空的，事务跟不过去 | S04 |

## 用到工作里

写接口时，凡是要等别人的地方（数据库、别的接口）都要有**超时时间**。没有超时，就等于把自己的线程交给别人保管。

## 练习

先自己想，再点开看答案。

### 练习 1

接口返回 415，你在 Controller 第一行的断点没有进去，日志里也没有你的输出。过滤器里打的「请求进来了」有打印。

**想一想：** 请求走到了哪一层？接下来查什么？

> 过了过滤器，停在分发器那一层。415 是说请求的内容类型不被接受，所以查请求头里的 Content-Type，比如发的是表单，接口却要 JSON。不用去看 Service。

### 练习 2

系统突然没反应。CPU 3%，内存正常。jstack 里 200 个 Tomcat 线程，有 195 个停在同一行：调用物流接口时读 socket。

**想一想：** 发生了什么？重启能解决吗？

> 物流接口变慢了，每个请求都停在那里等，把线程占满，别的请求也排不上。重启会好一会儿，新请求进来又会占满。要给调用设超时，并限制同时调用物流的数量，让它满了也只影响自己。

### 练习 3

同事建议把所有慢操作都用 @Async 放到后台，「这样 Tomcat 线程马上就放出来了，系统就不会卡」。

**想一想：** 对一半，错在哪？

> Tomcat 线程确实放出来了，但活没有少，只是换了一个线程池去等。后台线程池满了，任务就在队列里越积越多，积在内存里，重启就丢。而且调用方拿不到结果，得另想办法通知。适合不急、可以晚点做的事，不能代替超时和限流。

## 小结

- 请求先过框架的几层，才到你的代码。
- 断点没进去，就往前面几层找。
- 一个请求占一个线程，等的时候也占着。
`,
  terms: { "过滤器": "请求到达分发器之前先经过的代码，可以直接拦下请求。", "拦截器": "HandlerInterceptor。在分发器里面运行，比过滤器晚一步，知道将要调用哪个方法。", "分发器": "Spring MVC 的入口，类名 DispatcherServlet，决定调用哪个方法。", "代理": "包在你的对象外面的一层，方法前后可以多做一些事，比如开关事务。", "线程池": "一批反复使用的线程，数量有上限。" },
  sources: [
    ["Spring Javadoc：HandlerInterceptor（找到方法之后、调用之前执行）", "https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/web/servlet/HandlerInterceptor.html"],
    ["Spring Framework：DispatcherServlet", "https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-servlet.html"],
    ["Spring Boot：Common Application Properties（server.tomcat.threads.max 默认 200）", "https://docs.spring.io/spring-boot/appendix/application-properties/index.html"]
  ]
});
