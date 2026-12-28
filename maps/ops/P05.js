defineLesson("ops", "P05", {
  title: "负载均衡在哪一层：转发字节，还是拆开请求",
  focus: "user, lb, v1, v2",
  flows: [
    { name: "换了服务器 IP，还有人往旧地址发", hint: "域名查到的 IP 会被记住一段时间", steps: [
      { at: "user, lb", label: "场景：迁到新的负载均衡", text: "域名 api.example.com 原来指向旧负载均衡的 IP，今天改指向新的。旧的一停，部分调用方马上报连不上。②③ 看原因，④ 是修法。", set: { user: "记着旧 IP" } },
      { at: "user", label: "查域名，得到 IP", text: "调用方先问 DNS：这个域名是哪个 IP。回答里带一个有效期（TTL），比如 3600 秒。" },
      { go: "user>lb", label: "有效期内不再问", text: "这一小时里，调用方（还有中间的 DNS 服务器）都用记住的旧 IP，DNS 改了它也不知道。Java 程序自己还会再缓存一层。" },
      { at: "lb", label: "修：提前调短有效期", text: "这一步是修法。迁移前一两天先把 TTL 改成 60 秒，等旧的一小时过完；切换后旧的再留一阵，确认没流量了才停。", set: { lb: "新旧都留着" } }
    ] },
    { name: "四层和七层：看不看得懂请求的内容", hint: "七层要先解开 HTTPS", steps: [
      { at: "user, lb", label: "场景：同一个负载均衡，两种做法", text: "用户发 HTTPS 请求：GET /stock/A100。负载均衡要决定交给哪一台。", set: { user: "", lb: "" } },
      { go: "user>lb", label: "四层：只看地址和端口", text: "四层（L4）只知道「从哪个 IP 端口来、要去 443」。内容是加密的字节，它看不懂，也不需要懂。" },
      { go: "lb>v1", label: "四层：原样转过去", text: "挑一台，把这条连接的字节原样转过去。HTTPS 由后面的应用自己解开，证书装在每台应用上。", set: { lb: "只转字节" } },
      { at: "lb", label: "七层：先把 HTTPS 解开", text: "七层（L7）先用自己的证书完成 TLS 握手，看到明文的 HTTP：方法、路径、请求头都能读。这叫 TLS 终止。", set: { lb: "解开 HTTPS" } },
      { go: "lb>v2", label: "七层：按内容选，另发一次", text: "可以按路径选：/stock 去新版本。再自己向后端发一个新的请求。后端看到的是负载均衡发来的，一般是明文 HTTP。" }
    ] },
    { name: "Nginx 到后端：每个请求都新建连接", hint: "七层自己也是一个客户端", steps: [
      { at: "lb, v2", label: "场景：Nginx 做七层转发", text: "用户这边只用一条长连接发了 1000 个请求。看 Nginx 到后端用了几条连接。②③ 看原因，④ 是修法。", set: { lb: "", v2: "" } },
      { go: "lb>v2", label: "默认：每个请求一条新连接", text: "Nginx 向后端默认用 HTTP/1.0，回完就关。实测 1000 个请求，后端看到约 1000 条连接。", set: { v2: "约 1000 条连接" } },
      { at: "lb", label: "短连接堆在 Nginx 上", text: "这正是 Y08 的短连接。量大了，Nginx 这台机器连后端的端口会用光。" },
      { go: "lb>v2", label: "修：给后端留连接池", text: "这一步是修法。upstream 里加 keepalive，再设 proxy_http_version 1.1 并清掉 Connection 头。同样 1000 个请求，只用了 1 条连接。", set: { v2: "1 条连接" } }
    ] }
  ],
  body: `
**这一课只讲一件事：四层负载均衡只按地址和端口转发字节，看不懂请求；七层负载均衡要先解开 HTTPS、读懂 HTTP，再自己向后端发一个新请求，所以它要管证书、要传原始 IP、还要管自己到后端的连接。**

## 先看一个问题

应用前面加了一层 Nginx 之后，出了三件事：

1. 日志里所有请求的来源 IP 都变成了 Nginx 的 IP。
2. 代码里判断 request.isSecure() 总是 false，生成的跳转地址变成了 http://。
3. 压测时 Nginx 那台机器上堆了几万个 TIME_WAIT。

**三件事看着无关，其实是同一个原因。**

## 第一步：先用 DNS 查到地址

请求在到达负载均衡之前，先要知道它的 IP，这一步靠 DNS：

[[flow:0]]

Java 程序自己也缓存查到的 IP，由 networkaddress.cache.ttl 控制。所以「DNS 改了」要过一阵才对所有调用方生效，迁移要提前准备。

## 第二步：四层和七层

[[flow:1]]

| | 四层（L4） | 七层（L7） |
| --- | --- | --- |
| 看得到什么 | IP、端口 | 方法、路径、请求头、Cookie |
| HTTPS 在哪解开 | 后面的应用 | 负载均衡自己（TLS 终止） |
| 证书装在哪 | 每台应用 | 负载均衡 |
| 能按路径、头分流吗 | 不能 | 能 |
| 到后端的连接 | 和用户那条一一对应 | 自己另开，和用户那条无关 |
| 常见的产品 | AWS NLB、F5 的四层模式、Kubernetes Service | Nginx、AWS ALB、Kubernetes Ingress |

开头的三件事都来自最后一行：七层是**重新发了一个请求**。后端看到的连接，是从 Nginx 来的。

## 第三步：后端怎么知道原来的样子

既然后端只看得到 Nginx，原始信息就要由 Nginx 写进请求头带过去：

~~~
proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;   # 原始 IP
proxy_set_header X-Forwarded-Proto $scheme;                      # 原来是 https 还是 http
proxy_set_header Host              $host;                        # 原来的域名
~~~

本机实测（Nginx 1.24 转给一个只回显请求信息的后端，用户从 127.0.0.5 发）：

| Nginx 配置 | 后端看到的来源 | X-Forwarded-For |
| --- | --- | --- |
| 默认 | 127.0.0.1（Nginx） | 没有 |
| 加上面几行 | 127.0.0.1（Nginx） | 127.0.0.5 |

来源地址永远是 Nginx，原始 IP 只能从请求头里拿。Spring Boot 里设 server.forward-headers-strategy，框架会按这些头还原 getRemoteAddr()、isSecure() 和生成的链接。

**想一想：** 用户自己在请求里加一个 X-Forwarded-For: 1.2.3.4，会怎样？

> 这个头谁都能写。$proxy_add_x_forwarded_for 会把真实来源接在用户写的后面，变成「1.2.3.4, 真实 IP」。如果后端直接取第一个，就被骗了。按 IP 限流、记审计日志时，要只信自己的代理加上去的那部分；Spring 和 Tomcat 的相关设置也要配上「哪些代理可信」。

## 第四步：七层自己也是客户端

[[flow:2]]

Nginx 向后端默认用 HTTP/1.0、每次新建连接，本机实测：

| 配置 | 1000 个请求，Nginx 到后端用了 |
| --- | --- |
| 默认 | 约 1000 条连接 |
| upstream 加 keepalive、HTTP/1.1、清掉 Connection 头 | 1 条连接 |

~~~
upstream app {
    server 10.0.0.11:8080;
    keepalive 16;                      # 每个工作进程最多留 16 条空闲连接
}
location / {
    proxy_pass http://app;
    proxy_http_version 1.1;
    proxy_set_header Connection "";    # 不把用户的 Connection 头传下去
}
~~~

Y06 说客户端要复用连接，Y08 说不复用会用光端口。Nginx 在这里就是那个客户端，道理一样。

## 用到工作里

1. 前面有七层代理时，要配齐 X-Forwarded-* 头，后端开启转发头支持，并且只信任自己的代理。
2. Nginx 反向代理，upstream 一定配 keepalive 那三行。
3. 迁移域名、换 IP 前，先把 DNS 的 TTL 调短，旧地址保留到确认没有流量。
4. 问清楚前面是四层还是七层：证书装在哪、能不能按路径分流、超时（P04）在哪一层设置，都取决于它。

## 练习

先自己想，再点开看答案。

### 练习 1

应用按客户端 IP 限流，每个 IP 每秒 10 次（S06）。前面加了 Nginx 以后，所有用户一起被限住了。

**想一想：** 为什么？怎么改？

> 应用用 getRemoteAddr() 取 IP，拿到的全是 Nginx 的地址，所有用户被当成了同一个 IP。改法：Nginx 加 X-Forwarded-For，应用开启转发头支持，按还原后的真实 IP 限流，并且只信任来自 Nginx 的头。或者干脆把限流放在 Nginx 那一层做。

### 练习 2

想做灰度发布：URL 带 /v2/ 的请求去新版本，其余去旧版本。前面只有一个四层负载均衡。

**想一想：** 能做到吗？

> 做不到。四层看不到 URL，HTTPS 的内容它也解不开，只能按地址和端口分。要按路径分流，就要七层：在四层后面再加一层 Nginx 或 Ingress，或者换成七层的负载均衡。

### 练习 3

证书在七层负载均衡上终止，负载均衡到后端走明文 HTTP，都在同一个内网。安全检查的人说这样不行。

**想一想：** 他担心的是什么？有什么办法？

> 内网里的流量也可能被别人看到或篡改：同一网段里被攻破的机器、云上配错的网络。而且后端完全相信请求头里写的身份。要求高时，负载均衡到后端也用 HTTPS（重新加密），或者双向 TLS 让后端确认请求确实来自负载均衡。代价是多一次加解密和证书管理。

## 小结

- 先靠 DNS 找到地址，查到的 IP 会被缓存到 TTL 过期。
- 四层只转字节，看不懂内容；七层解开 HTTPS、读懂请求，再重新发一个。
- 七层后面看到的都是代理，原始 IP 和协议靠 X-Forwarded-* 头带过去，只信自己的代理。
- 七层自己也是客户端，到后端要配 keepalive，否则每个请求一条新连接。
`,
  terms: { "DNS TTL": "DNS 回答里的有效期，期间调用方和中间服务器都用缓存的 IP。", "四层负载均衡": "只按 IP 和端口转发 TCP 连接的字节，看不到 HTTP 内容。", "七层负载均衡": "解开 HTTPS、读懂 HTTP 后再按内容转发，自己向后端另发请求。", "TLS 终止": "在负载均衡上完成 TLS 握手和解密，后面拿到的是明文。", "X-Forwarded-For": "代理写进请求头的原始客户端 IP 列表，每过一层代理往后追加一个。", "upstream keepalive": "Nginx 给后端保留的空闲长连接，避免每个请求都新建连接。" },
  sources: [
    ["Nginx：ngx_http_upstream_module 的 keepalive（需配合 proxy_http_version 1.1 与清空 Connection 头）", "https://nginx.org/en/docs/http/ngx_http_upstream_module.html#keepalive"],
    ["Nginx：ngx_http_proxy_module（proxy_http_version 默认 1.0、proxy_set_header、$proxy_add_x_forwarded_for）", "https://nginx.org/en/docs/http/ngx_http_proxy_module.html"],
    ["Spring Boot：Running Behind a Front-end Proxy Server（server.forward-headers-strategy）", "https://docs.spring.io/spring-boot/how-to/webserver.html#howto.webserver.use-behind-a-proxy-server"],
    ["Java 21：Networking Properties（networkaddress.cache.ttl）", "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/net/doc-files/net-properties.html"],
    ["MDN：X-Forwarded-For（可以被伪造，只信可信代理加的部分）", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For"],
    ["AWS：Elastic Load Balancing 产品比较（ALB 七层、NLB 四层）", "https://aws.amazon.com/elasticloadbalancing/features/"]
  ]
});
