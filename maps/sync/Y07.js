defineLesson("sync", "Y07", {
  title: "方法与状态码：哪些请求敢自动重发",
  focus: "appA, net, appB, dedup, stock",
  flows: [
    { name: "扣库存写成了 GET，中间的代理替你重发了", hint: "GET 在规范里是「随便发几次都行」", steps: [
      { at: "appA, appB", label: "场景：用 GET 扣库存", text: "接口写成 GET /deduct?item=A100，图省事。库存服务前面有 Nginx，后面两台。期望扣 1 件，实际扣了 2 件。②–④ 看原因，⑤ 是修法。", set: { stock: "qty = 10" } },
      { go: "net>appB", label: "转给第一台，超时了", text: "第一台其实已经扣成 9，只是回得慢。", set: { stock: "qty = 9" } },
      { at: "net", label: "Nginx 换一台重发", text: "Nginx 默认遇到连接错误或超时会换一台再试。GET 被当作可以重发的，它就重发了。" },
      { go: "net>appB", label: "第二台又扣一次", text: "请求是 Nginx 发的，订单服务根本不知道发了两次。", set: { stock: "qty = 8 错" } },
      { at: "appA, appB", label: "修：改数据就不用 GET", text: "这一步是修法。扣库存用 POST，或者用 PUT 并带上编号。Nginx 默认不会替 POST 重发。" }
    ] },
    { name: "PUT 带上编号：重发几次都一样", hint: "「把这一笔设成」，而不是「再来一笔」", steps: [
      { at: "appA", label: "场景：编号由调用方定", text: "订单服务先定好编号 order-1001，再发 PUT /reservations/order-1001，内容是 A100 扣 1 件。", set: { stock: "qty = 10", dedup: "" } },
      { go: "net>appB", label: "第一次：没有这一笔，建出来", text: "库存服务发现 order-1001 不存在，记下它并扣库存，同一个事务（Y02）。", set: { dedup: "order-1001", stock: "qty = 9" } },
      { go: "appA>net", label: "没收到回话，重发", text: "同一个地址、同样的内容。" },
      { go: "appB>dedup", label: "第二次：已经是这样了", text: "order-1001 已经存在，内容也一样，直接回成功，不再扣。PUT 的意思本来就是「让它变成这样」。" }
    ] },
    { name: "看状态码，决定下一步", hint: "4xx 先别急着重试", steps: [
      { at: "appA, appB", label: "场景：几种不同的失败", text: "同一个接口，可能回 429、409、503、400。重试逻辑不能只看「成功还是失败」。" },
      { go: "appB>net", label: "429：你发得太快了", text: "对方在限流（S06）。看响应头 Retry-After 说等几秒，等够了再发。" },
      { go: "appB>net", label: "409：和现在的状态冲突", text: "比如同一个编号，这次内容和上次不一样；或者版本号过期了。重发多少次都一样，要先弄清楚哪边不对。" },
      { go: "appB>net", label: "503：对方暂时不行", text: "可以重试，隔开时间（Y02 第三步），有 Retry-After 就按它来。" },
      { at: "dead", label: "400、404：别重试", text: "请求本身有问题，记下来交给人看。" }
    ] }
  ],
  body: `
**这一课只讲一件事：HTTP 方法是一份约定，告诉沿途的程序「这个请求能不能自动重发」；状态码告诉你「失败以后该等、该改，还是该放弃」。**

## 先看一个问题

扣库存的接口偶尔会扣两次。查订单服务的日志，只发了一次。**第二次是谁发的？**

[[flow:0]]

不是你的代码，是中间的程序按约定办事。约定就写在 HTTP 规范里。

## 第一步：两个性质

HTTP 规范给每个方法定了两个性质：

- **安全**：只读，不改服务器上的东西。
- **幂等**：发一次和发多次，效果一样（Y02 讲过这个词）。

| 方法 | 安全 | 幂等 | 常见用法 |
| --- | --- | --- | --- |
| GET、HEAD | 是 | 是 | 查 |
| PUT | 否 | 是 | 整个替换，「让它变成这样」 |
| DELETE | 否 | 是 | 删除 |
| POST | 否 | 否 | 新建、提交、触发一个动作 |
| PATCH | 否 | 否 | 部分修改 |

规范明确说：**幂等的请求，客户端可以在没收到回话时自动重发**。浏览器、代理、负载均衡、HTTP 客户端库都照这个来。Nginx 默认会替 GET、PUT、DELETE 换一台重发，不替 POST 重发。

所以用 GET 去改数据，等于告诉所有人「这个随便重发」。

注意：幂等是**接口作者的承诺**，不是方法自己会做到的。DELETE 写成「删除最早的一条」，就不幂等了。规范只是告诉别人可以这样期待你。

**想一想：** DELETE /orders/1001 第二次调用时，订单已经删了，该回什么？还算幂等吗？

> 可以回 404，也可以回 204。还算幂等：幂等说的是服务器上的效果一样（订单都是不存在），不是每次回话一样。调用方要把「第二次回 404」当成正常情况。

## 第二步：让「新建」也能安全重发

POST 新建不幂等：发两次建两笔。两种办法：

[[flow:1]]

| 做法 | 怎么写 | 编号从哪来 |
| --- | --- | --- |
| 用 PUT，编号在地址里 | PUT /reservations/order-1001 | 调用方 |
| 用 POST，编号放在请求头 | POST /reservations，头里 Idempotency-Key: order-1001 | 调用方 |

两种都要求：编号在第一次发之前就定好，重发时不变（Y02 的「想一想」）。服务端都要靠唯一约束去重。Idempotency-Key 这个头目前是 IETF 的草案，很多支付接口（比如 Stripe）早就这样用了。

## 第三步：看状态码

[[flow:2]]

| 状态码 | 意思 | 该怎么办 |
| --- | --- | --- |
| 400 | 请求格式不对 | 不重试，修代码或数据 |
| 401 | 不知道你是谁 | 重新拿令牌（W06） |
| 403 | 知道你是谁，但不让做 | 不重试，查权限 |
| 404 | 没有这个东西 | 不重试；如果是重发的 DELETE，当成功 |
| 409 | 和现在的状态冲突 | 不盲目重试，先查现状再决定 |
| 429 | 发得太快 | 按 Retry-After 等，再重试 |
| 500 | 对方出错了 | 幂等的可以重试，次数要少 |
| 502、503、504 | 对方或中间暂时不行（P04） | 隔开时间重试 |

409 和 429 常被搞混，因为都「不是你的请求写错了」：

- **409** 是你和数据冲突了。比如两个人基于同一个版本改，后提交的那个；或者同一个 Idempotency-Key 带了不同的内容。等多久都一样。
- **429** 是你和速度冲突了。等一会儿就好。

## 用到工作里

1. 改数据的接口不用 GET。审查接口设计时专门看这一条。
2. 重试逻辑按状态码分开写：429、503 等；409、400、403、404 不重试；超时和连接错误，只有幂等的才自动重试。
3. 提供接口时，返回 429 和 503 就带上 Retry-After，告诉别人等多久。

## 练习

先自己想，再点开看答案。

### 练习 1

接口设计：

~~~
GET  /api/stock/A100              查库存
GET  /api/stock/A100/deduct?n=1   扣库存
POST /api/stock/A100/query        查库存（参数多，放在请求体里）
~~~

**想一想：** 哪里有问题？

> 第二个最危险：用 GET 改数据，代理、客户端、甚至浏览器预加载都可能替你重发。第三个只是不规范：查询用了 POST，中间的程序不敢替它重发，也不会缓存，但不会出错。改法：扣库存用 POST 加 Idempotency-Key，或者 PUT 带编号。

### 练习 2

调对方接口回了 409，重试代码隔 1 秒、2 秒、4 秒重发了 10 次，一直是 409。

**想一想：** 问题出在哪？

> 409 是状态冲突，原样重发，结果不会变。重试代码不该对 409 重试。应该读响应内容，看冲突在哪：是不是同一个编号带了不同的内容（自己这边重发时内容变了），或者版本号旧了（要先重新查最新的再决定）。

### 练习 3

库存服务被限流，回 429，头里 Retry-After: 30。订单服务的重试代码按 1、2、4 秒重试。

**想一想：** 会怎样？

> 前几次重试都在 30 秒内，全部又是 429，白白增加对方的压力，可能还被当成恶意流量。收到 429 应该优先按 Retry-After 等；没有这个头时，再用自己的退避间隔。

## 小结

- 安全 = 只读；幂等 = 发几次效果一样。GET、PUT、DELETE 幂等，POST 不是。
- 幂等的请求会被沿途的程序自动重发。改数据不要用 GET。
- 新建要能重发：PUT 带编号，或 POST 加 Idempotency-Key。
- 409 是和数据冲突，别重试；429 是太快，按 Retry-After 等。
`,
  terms: { "安全方法": "只读、不改服务器状态的方法，比如 GET、HEAD。", "幂等方法": "发一次和发多次效果一样的方法：GET、HEAD、PUT、DELETE 等。", "Idempotency-Key": "请求头，调用方给这次操作定的编号，服务端用它去重。目前是 IETF 草案。", "409 Conflict": "请求和资源当前的状态冲突，比如版本过期。", "429 Too Many Requests": "一段时间里发得太多，被限流。", "Retry-After": "响应头，告诉调用方隔多久再试，可用于 429 和 503。" },
  sources: [
    ["RFC 9110：HTTP Semantics 第 9.2 节（安全与幂等方法；幂等请求可自动重发）", "https://www.rfc-editor.org/rfc/rfc9110#section-9.2"],
    ["RFC 9110 第 15.5.10 节：409 Conflict", "https://www.rfc-editor.org/rfc/rfc9110#section-15.5.10"],
    ["RFC 6585 第 4 节：429 Too Many Requests", "https://www.rfc-editor.org/rfc/rfc6585#section-4"],
    ["MDN：Idempotent（PUT、DELETE 幂等，POST、PATCH 不保证）", "https://developer.mozilla.org/en-US/docs/Glossary/Idempotent"],
    ["Nginx：proxy_next_upstream（默认不对非幂等请求换一台重发）", "https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream"],
    ["IETF 草案：The Idempotency-Key HTTP Header Field", "https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/"]
  ]
});
