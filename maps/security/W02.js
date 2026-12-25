defineLesson("security", "W02", {
  title: "XSS：别人写的脚本在你的页面里跑",
  focus: "attacker, code, db, out, page, cookie",
  flows: [
    { name: "一条留言，变成了脚本", hint: "存进去时没事，显示时出事", steps: [
      { at: "attacker, page, db", label: "场景：订单备注", text: "订单可以写备注，客服在后台页面里看。期望：看到一段文字。看备注里写的是一段 script 标签会怎样。" },
      { go: "attacker>code", label: "提交带标签的备注", text: "备注内容是一段 HTML，里面有脚本。" },
      { go: "code>db", label: "原样存进数据库", text: "对数据库来说只是一段文字，用了绑定变量，没有注入。这一步没有错。" },
      { go: "db>code", label: "客服打开订单", text: "过了几天，客服查看这个订单，备注被取了出来。" },
      { go: "code>out", label: "直接拼进 HTML", text: "模板把备注原样放进页面。问题出在这一步。" },
      { go: "out>page", label: "浏览器当成脚本执行", text: "浏览器只看到一个 script 标签，不知道它是用户写的。它就在你的网站里、用客服的身份运行了。" },
      { go: "page>auth", label: "用客服的身份发请求", text: "脚本能做客服在页面上能做的任何事：看订单、改数据。Cookie 会自动带上。" }
    ] },
    { name: "输出时转义，标签变成文字", hint: "在哪里显示，就在哪里处理", steps: [
      { at: "out, page", label: "场景：同样的备注", text: "接上一个流程，数据库里的内容不变，只改输出这一步。" },
      { go: "db>code", label: "取出备注", text: "还是那段带标签的文字。" },
      { go: "code>out", label: "转义", text: "把 < 换成 &lt;，> 换成 &gt;，& 和引号也要换。这是告诉浏览器：这是要显示的字，不是标签。" },
      { go: "out>page", label: "原样显示成文字", text: "客服看到的是一段奇怪的字，没有任何东西被执行。" }
    ] }
  ],
  body: `
**这一课只讲一件事：把用户写的内容放进网页时，必须告诉浏览器「这是文字，不是代码」。**

## 先看一个问题

W01 说用绑定变量就不会被注入。那这条备注存进数据库，完全安全：

~~~
<script>……</script>
~~~

可是客服打开订单页面，**脚本就运行了**。数据库没被注入，是谁被注入了？

是**浏览器**。

## 第一步：看它怎么跑起来的

[[flow:0]]

和 SQL 注入是同一个道理：数据和代码混在一段文字里，只是这次解释文字的是浏览器。

| | SQL 注入 | XSS |
| --- | --- | --- |
| 谁把数据当成了代码 | 数据库 | 浏览器 |
| 谁受害 | 你的数据库 | 打开页面的其他用户 |
| 在哪里防 | 送 SQL 的时候 | 输出页面的时候 |

## 第二步：在输出时转义

[[flow:1]]

大多数时候不用自己写，框架默认就会做：

| | 默认转义 | 会绕过转义的写法，要小心 |
| --- | --- | --- |
| Thymeleaf | th:text | th:utext |
| React | {备注} | dangerouslySetInnerHTML |
| Vue | {{ 备注 }} | v-html |
| 原生 JS | textContent | innerHTML |
| JSP | c:out | 直接写 \${备注} |

右边那一列，在代码里搜一遍，每一处都要问：内容是谁写的？

**想一想：** 为什么不在存进数据库之前就转义好，一劳永逸？

> 因为存的时候不知道以后用在哪。放进 HTML、放进 JavaScript、导出 CSV，需要的处理都不同。存了转义过的内容，导出到 Excel 就会看到一堆 &lt;，搜索也搜不到。所以存原文，用的时候再处理。

## 第三步：必须允许一部分 HTML 怎么办

比如富文本编辑器，用户要能加粗、加链接。这时不能全部转义，要用专门的清理库，只留下允许的标签（前端常用 DOMPurify，Java 有 OWASP Java HTML Sanitizer）。不要自己写正则去删 script，绕过的办法太多了。

## 第四步：第二道防线

- Cookie 加 **HttpOnly**：脚本读不到它。但脚本还是能用用户的身份发请求，所以这只是减轻损失。
- **CSP**：在响应头里告诉浏览器只能运行哪些来源的脚本。

## 用到工作里

内部系统也要防。客服后台、管理后台显示的，往往正是外部用户填的内容，而打开它们的人权限最高。

## 练习

先自己想，再点开看答案。

### 练习 1

用户昵称存进数据库前，程序把 < 换成了 &lt;。网页显示正常。后来做了导出 Excel 和手机 App，昵称显示成 &lt;小明&gt;。

**想一想：** 错在哪一步？怎么改？

> 错在存的时候就转义。转义是为了放进 HTML，Excel 和 App 不是 HTML，就会原样显示出来。应该存原文，网页输出时才转义。已经存进去的数据还要转换回来。

### 练习 2

React 页面：

~~~
<div>{comment.text}</div>
<div dangerouslySetInnerHTML={{ __html: comment.html }} />
<a href={comment.link}>链接</a>
~~~

三个值都是用户填的。

**想一想：** 哪几行有风险？

> 第二行和第三行。第一行 React 会自动转义。第二行直接当 HTML，要先用 DOMPurify 清理。第三行容易漏：转义挡不住以 javascript: 开头的链接，点了就会执行。要检查链接只能以 https: 或 http: 开头。

### 练习 3

Cookie 已经加了 HttpOnly，同事说：「脚本读不到 Cookie，所以就算有 XSS 也没事。」

**想一想：** 他漏了什么？

> 脚本不需要读到 Cookie。它就在你的页面里，直接发请求，浏览器会自动带上 Cookie，照样能以用户的身份改数据、看数据，还能在页面上画一个假的登录框骗密码。HttpOnly 只是让凭证不容易被偷走，不能代替转义。

## 小结

- XSS = 用户内容被浏览器当成脚本。
- 存原文，输出时转义。
- 用框架默认的写法，小心绕过转义的那几个。
`,
  terms: { "XSS": "跨站脚本，别人写的脚本在你的页面里运行。", "转义": "把有特殊含义的字符换成只用来显示的写法。", "HttpOnly": "Cookie 的一个标记，加上之后页面脚本读不到它。", "CSP": "响应头里的一份规则，限制页面能运行哪些脚本。" },
  sources: [
    ["OWASP：Cross Site Scripting Prevention Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html"]
  ]
});
