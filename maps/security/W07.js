defineLesson("security", "W07", {
  title: "CORS：请求发到了，只是页面不许看",
  focus: "page, code, cookie, other, evil",
  flows: [
    { name: "报错了，数据却改了", hint: "浏览器拦的是「看结果」", steps: [
      { at: "page, code", label: "场景：前后端分开部署", text: "页面在 localhost:9101，接口在 localhost:9102。端口不同，就算两个来源。前端提交一个表单，控制台一片红。" },
      { go: "page>code", label: "请求发出去了", text: "普通表单格式的 POST，浏览器直接就发，不会先问。" },
      { at: "code", label: "接口照常执行", text: "它不知道有 CORS 这回事。订单已经插进数据库了。", set: { code: "已执行" } },
      { go: "code>page", label: "回来时被拦下", text: "响应里没有写「允许 localhost:9101 看」，浏览器就不把内容交给页面，并在控制台报错。" },
      { at: "page", label: "页面只知道「失败了」", text: "Failed to fetch。看不到状态码，也看不到内容。" }
    ] },
    { name: "发 JSON 时，先问一声", hint: "OPTIONS 就是这么来的", steps: [
      { at: "page, code", label: "场景：改成发 JSON", text: "同一个接口，Content-Type 换成 application/json。网络面板里多出一个 OPTIONS 请求。②③ 看原因，④⑤ 是修法。" },
      { go: "page>code", label: "先发 OPTIONS 问一声", text: "「我是 localhost:9101，想用 POST，带 Content-Type，可以吗？」这叫预检。" },
      { go: "code>page", label: "没有得到允许", text: "接口没回答，或者登录检查把它挡成了 401，因为预检不带任何凭证。真正的 POST 根本不会发。" },
      { go: "code>page", label: "修：明确回答允许谁", text: "这一步是修法。响应里写上允许的来源、方法和请求头，并且让 OPTIONS 在登录检查之前就通过。" },
      { go: "page>code", label: "修：真正的 POST 才发", text: "这一步是修法。这一次的响应里，也要写上允许的来源，不然还是看不到结果。", set: { code: "已执行" } }
    ] },
    { name: "为什么要有这条规矩", hint: "防的是别人的页面", steps: [
      { at: "evil, other, code", label: "场景：你登录着网银", text: "又在另一个标签页打开了恶意网站。" },
      { go: "other>code", label: "它替你去查余额", text: "请求从你的浏览器发出，可能还带着你的登录凭证（W03）。" },
      { go: "code>other", label: "浏览器不给它看", text: "网银没有允许过这个网站，所以它拿不到内容。没有这条规矩，任何网页都能读走你在别处的数据。" }
    ] }
  ],
  body: `
**这一课只讲一件事：CORS 是浏览器的规矩，管的是「这个页面能不能看别的来源的响应」。它不保护你的接口，请求很可能已经执行了。**

## 先看一个问题

前端调接口，控制台报：

~~~
Access to fetch at 'http://localhost:9102/none' from origin
'http://localhost:9101' has been blocked by CORS policy: No
'Access-Control-Allow-Origin' header is present on the requested resource.
~~~

用 curl 或 Postman 调同一个接口，完全正常。前端说后端有问题，后端说接口好好的。**谁对？**

都对。拦的人是**浏览器**，curl 没有这条规矩。

## 第一步：什么算「别的来源」

协议、域名、端口，三样都一样，才是同一个来源：

| 页面在 https://shop.example.com | 同一个来源吗 |
| --- | --- |
| https://shop.example.com/api | 是，路径不算 |
| http://shop.example.com | 不是，协议不同 |
| https://api.example.com | 不是，域名不同 |
| https://shop.example.com:8443 | 不是，端口不同 |

## 第二步：拦在哪一步

[[flow:0]]

[[flow:1]]

用真的 Chrome 试过，两个端口，同时看页面和服务器两边：

| 页面做了什么 | 服务器收到 | 页面看到 |
| --- | --- | --- |
| GET，没有允许 | GET | 报错 |
| 表单格式的 POST，没有允许 | **POST，已经执行** | 报错 |
| JSON 的 POST，没有允许 | 只有 OPTIONS | 报错 |
| JSON 的 POST，允许了 | OPTIONS，然后 POST | 正常 |

第二行最重要：**页面报错，不等于没有执行。** 用户再点一次，就是两单。

要不要先问，看请求像不像老式的网页表单。GET、HEAD，或者表单格式的 POST，不带特别的请求头，就直接发。其余的都先问。

**想一想：** 我的接口没有设置 CORS，别的网站就没办法提交数据给它了，对吧？

> 不对。表单格式的 POST 照样能到，只是对方看不到结果，而对方根本不需要看。这正是 CSRF（W03）。CORS 管「看」，CSRF 防护管「做」，两个都要有。

## 第三步：为什么要有它

[[flow:2]]

所以 CORS 其实是在**放宽**：默认谁都不许看，你来写明允许谁看。

## 第四步：在 Spring 里设置

~~~
@Bean
UrlBasedCorsConfigurationSource cors() {
    var c = new CorsConfiguration();
    c.setAllowedOrigins(List.of("https://shop.example.com"));
    c.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
    c.setAllowedHeaders(List.of("Content-Type", "Authorization"));
    c.setAllowCredentials(true);          // 要带 Cookie 才需要
    var s = new UrlBasedCorsConfigurationSource();
    s.registerCorsConfiguration("/**", c);
    return s;
}
~~~

用了 Spring Security，要让 CORS 在登录检查之前处理，不然 OPTIONS 不带凭证，会先被挡掉。当前版本看到上面这个类型的 Bean 会自动处理；老版本要在配置里写上 .cors(...)。实测预检返回 401 时，真正的 POST 就不会发出，而控制台只说缺少响应头，**看不出是登录的问题**。

**要带 Cookie 时，规矩更严：**

- 前端要写明 credentials: "include"。
- 后端要写 Allow-Credentials: true，并且来源**不能写 ***，必须写出具体的。

实测写了 * 又带 Cookie，请求带着 Cookie 到了服务器，页面还是报错。

有人图省事，把请求里的 Origin 原样写回去，等于允许所有网站，还带着登录凭证。这比 * 更危险，因为 * 至少不让带 Cookie。

## 最省事的办法：不要跨

让 Nginx 把页面和接口放在同一个来源下面：

~~~
 https://shop.example.com/          → 前端页面
 https://shop.example.com/api/      → 后端接口
~~~

浏览器看到的只有一个来源，就没有 CORS，也没有预检，Cookie 也简单了。开发时，前端工具（Vite 等）的 proxy 也是同样的道理。

## 用到工作里

- 看到 CORS 报错，**先去看服务器日志**：请求到了没有？是 OPTIONS 还是 POST？返回了什么？
- 接口出错返回 500 时，常常没带上 CORS 的响应头，于是控制台显示成 CORS 错误。真正的问题是那个 500。
- 系统之间用 Java 调用，和 CORS 完全无关，那里要看的是 W05 和 W06。

## 练习

先自己想，再点开看答案。

### 练习 1

前端说：「浏览器报 CORS 错，但我在 Postman 里试是好的，所以不是后端的问题。」

**想一想：** 这个推理哪里不对？

> Postman 不是浏览器，没有这条规矩，它正常只说明接口能用，不能说明响应头写对了。要用 curl -i 加上 -H "Origin: https://页面地址"，看响应里有没有 Access-Control-Allow-Origin。发 JSON 的话，还要试一次 OPTIONS。

### 练习 2

接口平时都正常。某个商品一查就报 CORS 错误，换别的商品又好了。

**想一想：** 是 CORS 配置的问题吗？

> 多半不是，配置不会挑商品。更可能是这个商品让程序抛了异常，返回 500，而出错的响应没有带上 CORS 的头。浏览器只会说缺少响应头。去看服务器日志里这个商品的异常。

### 练习 3

内部系统不想让外人的网站调用，同事说：「我们的 CORS 只允许自己的域名，所以接口是安全的，不用再做登录检查。」

**想一想：** 你怎么回答？

> CORS 只有浏览器会遵守。任何人用 curl 或一段脚本就能直接调用，完全不受影响。它保护的是**用户**的数据不被别的网页读走，不是保护你的接口。接口要靠身份检查和权限检查（W04）。

## 小结

- 拦的是浏览器，拦的是看结果，请求可能已经执行。
- 发 JSON 会先问一声 OPTIONS，它不带凭证，要在登录检查之前放行。
- 带 Cookie 时，来源要写具体的，不能写 *。
- 能放在同一个来源下面，就不要跨。
`,
  terms: { "来源": "origin，协议、域名、端口三样合在一起。", "CORS": "跨来源资源共享，服务器用响应头告诉浏览器：允许哪些来源的页面看我的响应。", "预检": "真正的请求之前，浏览器先发的那个 OPTIONS 请求。" },
  sources: [
    ["MDN：Cross-Origin Resource Sharing（哪些请求不用预检、预检不带凭证、带凭证时不能用 *）", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS"],
    ["Spring Security：CORS（要在身份检查之前处理）", "https://docs.spring.io/spring-security/reference/servlet/integrations/cors.html"]
  ]
});
