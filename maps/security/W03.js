defineLesson("security", "W03", {
  title: "CSRF 与会话：凭证是对的，但不是用户想发的",
  focus: "page, cookie, auth, origin, evil, other, code",
  flows: [
    { name: "登录之后，凭证自动带上", hint: "先看正常的情况", steps: [
      { at: "page, cookie, auth", label: "场景：登录后操作", text: "HTTP 本身不记得你是谁，每个请求都是独立的。看网站怎么认出登录过的用户。" },
      { go: "page>auth", label: "送用户名和密码", text: "只送这一次。" },
      { go: "auth>cookie", label: "发一个凭证", text: "服务器生成一串猜不到的随机编号，让浏览器存进 Cookie。" },
      { go: "cookie>auth", label: "以后每次自动带上", text: "之后只要是发给这个网站的请求，浏览器都会自动带上它。你的前端代码什么都不用做。这个「自动」就是问题的来源。" }
    ] },
    { name: "恶意网站借用你的登录", hint: "用户没点，请求却发出去了", steps: [
      { at: "other, cookie, code", label: "场景：开着两个标签页", text: "用户登录了你的后台，又在另一个标签页点开了恶意网站。期望：互不影响。实际：后台的数据被改了。②–⑤ 看原因，⑥ 是修法。" },
      { go: "evil>other", label: "恶意网页打开了", text: "页面里藏着一个表单，会自动提交，目标地址是你的后台接口。" },
      { go: "other>cookie", label: "浏览器准备发请求", text: "目标是你的网站，而浏览器里正好有你网站的 Cookie。" },
      { go: "cookie>auth", label: "凭证自动带上了", text: "恶意网站读不到 Cookie 的内容，但不需要读，浏览器会替它带上。" },
      { go: "auth>code", label: "身份检查通过", text: "凭证是真的，用户也是真的。只看身份，看不出这不是他本人想做的。" },
      { at: "origin", label: "修：再查从哪来", text: "这一步是修法。要求请求里带一个只有你自己的页面才知道的 token。恶意网站拿不到，就被挡下。再给 Cookie 加上 SameSite，跨站的提交就不带它。" }
    ] }
  ],
  body: `
**这一课只讲一件事：浏览器会自动带上 Cookie，所以「凭证正确」只说明是这个用户的浏览器，不说明是用户自己想发的。**

## 先看一个问题

后台日志显示，管理员在 14:03 修改了收款账号。登录凭证是真的，IP 是他的，**他说自己没做过**。日志没错，他也没说谎。怎么回事？

## 第一步：网站怎么记住你

[[flow:0]]

发给浏览器的那串随机编号叫**会话 ID**，服务器那边存着「这个编号是谁」。拿到编号的人就等于是你，所以 Cookie 要加几个标记：

| 标记 | 作用 |
| --- | --- |
| HttpOnly | 页面脚本读不到，防 XSS 偷走 |
| Secure | 只走 HTTPS，防路上被看到 |
| SameSite | 限制从别的网站发起的请求带不带它 |

登录成功后还要**换一个新的编号**，免得别人事先塞给你一个他知道的编号，再等你登录。Spring Security 默认就会换。

## 第二步：自动带上，也会被别人利用

[[flow:1]]

这种攻击叫 **CSRF**，跨站请求伪造。它需要两个条件：用户正登录着，并且凭证是浏览器**自动**带上的。

## 第三步：怎么防

1. **CSRF token。** 服务器给自己的页面一个随机值，提交时要带回来。恶意网站读不到你页面的内容，所以拿不到。Spring Security 对修改类的请求默认开启。
2. **SameSite=Lax 或 Strict。** 从别的网站发起的提交不带 Cookie。这是很好的第二层，但不能单独依赖，因为各浏览器的默认行为不同，同一主域名下的别的子站也算「同站」。
3. **GET 不要改数据。** Lax 允许点链接过来的 GET 带上 Cookie。所以「删除」写成一个 GET 链接，就挡不住。

**想一想：** 前后端分离，登录凭证放在请求头 Authorization: Bearer 里，由前端代码自己加上。还需要防 CSRF 吗？

> 一般不需要。浏览器不会自动加这个头，恶意网站也没办法替你加，第二个条件不成立。代价是这个凭证要存在脚本读得到的地方，被 XSS 之后更容易被偷走。

## XSS 和 CSRF 别混

| | XSS | CSRF |
| --- | --- | --- |
| 恶意代码在哪 | 在**你的**页面里 | 在**别人的**页面里 |
| 能看到响应吗 | 能 | 不能，只能发 |
| 主要防法 | 输出转义 | token、SameSite |

有 XSS，CSRF 的防护就没用了：脚本就在你的页面里，直接能读到 token。所以先防 XSS。

## 用到工作里

看到代码里写着 csrf().disable()，先问一句：这个系统是用 Cookie 登录的吗？是，就不该关；只用请求头里的 token，才可以关。

## 练习

先自己想，再点开看答案。

### 练习 1

两个系统：

- 甲：传统网页，登录后用 Cookie。
- 乙：给手机 App 用的接口，凭证放在 Authorization 请求头里，由 App 自己加。

两边的代码里都写了 csrf().disable()。

**想一想：** 哪个有问题？

> 甲有问题。浏览器会自动带上 Cookie，别的网站就能借用。乙可以关，因为浏览器不会自动加 Authorization 头。判断的标准是：凭证是不是浏览器自动带上的。

### 练习 2

后台有一个链接：GET /admin/users/7/delete，点了就删除用户。Cookie 设了 SameSite=Lax。

**想一想：** 还会被 CSRF 吗？

> 会。Lax 只挡跨站的提交，从别的网站点链接跳过来的 GET，还是会带上 Cookie。攻击者只要让管理员点一个链接就行。Spring Security 默认也不检查 GET。修法是改数据的操作一律不用 GET，改成 POST 或 DELETE，再配合 token。

### 练习 3

网站的 CSRF token 做得很完整。后来在评论区发现了一个 XSS。

**想一想：** token 还能防住伪造的请求吗？先修哪个？

> 防不住。脚本就在你自己的页面里，能直接读到 token，再带着它发请求，在服务器看来和正常操作没有区别。先修 XSS。CSRF 的防护建立在「自己的页面是可信的」这个前提上。

## 小结

- 会话 ID 等于身份，要保护好。
- Cookie 自动带上，所以还要检查请求从哪来。
- token 为主，SameSite 为辅，GET 不改数据。
`,
  terms: { "会话 ID": "登录后发给浏览器的随机编号，代表你的身份。", "CSRF": "跨站请求伪造，别的网站借用你的登录状态发请求。", "SameSite": "Cookie 的标记，控制跨站请求带不带它。" },
  sources: [
    ["Spring Security：Session Management（登录时更换会话编号）", "https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html"],
    ["OWASP：Cross-Site Request Forgery Prevention Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html"],
    ["Spring Security：Cross Site Request Forgery (CSRF)", "https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html"]
  ]
});
