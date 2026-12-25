defineLesson("security", "W01", {
  title: "SQL 注入：用户的输入变成了 SQL",
  focus: "attacker, code, db",
  flows: [
    { name: "拼字符串：输入改变了 SQL 的意思", hint: "数据库分不清哪些是数据", steps: [
      { at: "attacker, code, db", label: "场景：按订单号查询", text: "代码把用户输入的订单号直接拼进 SQL。期望：只能查到自己的那一个订单。看输入里带了引号会怎样。" },
      { go: "attacker>code", label: "输入里带了引号", text: "输入的不是普通订单号，而是一段带引号和 OR 条件的文字。" },
      { at: "code", label: "拼成一整段 SQL", text: "引号提前结束了字符串，后面的字就从「数据」变成了「SQL 的一部分」。" },
      { go: "code>db", label: "整段交给数据库", text: "数据库收到的只是一段文字，它没办法知道哪几个字是用户输入的。" },
      { go: "db>code", label: "返回所有人的订单", text: "条件变成了永远成立，整张表都查了出来。" }
    ] },
    { name: "绑定变量：输入只能是数据", hint: "SQL 和值分开送", steps: [
      { at: "code, db", label: "场景：改用 ?", text: "接上一个流程，同样的输入，SQL 改成 WHERE order_no = ?，值单独传。" },
      { go: "attacker>code", label: "同样的输入来了", text: "里面还是有引号和 OR。" },
      { go: "code>db", label: "先送 SQL 的骨架", text: "数据库先解析 WHERE order_no = ?，意思在这时已经定下来了。" },
      { go: "code>db", label: "再送值", text: "值只是拿来比较。数据库去找「订单号正好等于这一整串字」的行。" },
      { go: "db>code", label: "查到 0 行", text: "没有这样的订单号。输入再奇怪，也改变不了 SQL 的意思。" }
    ] }
  ],
  body: `
**这一课只讲一件事：把用户输入拼进 SQL，输入就可能变成命令；用绑定变量，输入永远只是数据。**

## 先看一个问题

~~~
String sql = "SELECT * FROM orders WHERE order_no = '" + no + "'";
~~~

输入 1001，一切正常。如果输入是下面这串呢？

~~~
x' OR '1'='1
~~~

拼出来变成：

~~~
SELECT * FROM orders WHERE order_no = 'x' OR '1'='1'
~~~

后半句永远成立，**所有人的订单都被查出来了**。

## 第一步：问题出在哪

[[flow:0]]

不是输入「有毒」，而是**数据和命令混在了一段文字里**。所有的注入都是这个原因：SQL 注入、命令行注入，还有下一课的 XSS，只是解释这段文字的程序不同。

## 第二步：把数据和命令分开

[[flow:1]]

~~~
PreparedStatement ps = c.prepareStatement(
    "SELECT * FROM orders WHERE order_no = ?");
ps.setString(1, no);
~~~

这和 D01 里为了复用执行计划用的是**同一个东西**。一个写法，两个好处。

注意，用了 PreparedStatement 类不等于安全。如果先拼好字符串再传给 prepareStatement，还是注入。

## 第三步：不能用 ? 的地方

表名、列名、ASC 和 DESC 不能用绑定变量，因为它们是 SQL 的骨架。这时用**固定名单**：

~~~
改造前（危险）：
  ORDER BY \${sortColumn}

改造后：
  String col = switch (input) {
      case "date"  -> "created_at";
      case "total" -> "total_amount";
      default -> throw new IllegalArgumentException();
  };
~~~

用户的输入只用来**选**，最后进到 SQL 里的字，永远是你自己写的。

**想一想：** 把输入里的单引号全部替换掉，能代替绑定变量吗？

> 不能依赖它。数字条件里根本不需要引号就能注入，而且各种数据库、各种编码的转义规则不同，总会漏掉一种。OWASP 也明确不建议靠手工转义。

## 第四步：万一漏了，少受点损失

给应用用的数据库账号只开必需的权限。查询报表的账号没有 DELETE 权限，就算被注入，也删不掉数据。这是第二道防线，不能代替第一道。

## 用到工作里

在代码里搜两样东西：

- MyBatis 的 **\${**，每一处都要确认来源不是用户输入，或者走了固定名单。
- Java 里 SQL 字符串后面的 **+**。

从别的系统同步来的数据也要当作外部输入，因为它最早可能就是某个用户填的。

## 练习

先自己想，再点开看答案。

### 练习 1

代码：

~~~
String sql = "SELECT * FROM orders WHERE user_id = " + userId
           + " AND order_no = ?";
PreparedStatement ps = c.prepareStatement(sql);
ps.setString(1, orderNo);
~~~

userId 是从请求参数里直接拿的字符串。

**想一想：** 用了 PreparedStatement，安全吗？

> 不安全。order_no 是绑定的，user_id 却是拼进去的，而且是数字条件，连引号都不需要就能注入。安全的不是 PreparedStatement 这个类，而是每个值都用 ?。

### 练习 2

列表页可以选排序列，前端传 sort=created_at。用 ? 绑定：ORDER BY ?。程序不报错，但排序不起作用。

**想一想：** 为什么？正确的做法是什么？

> 绑定的内容只能当数据，所以这里相当于按一个固定的字符串排序，每行都相同，等于没排。列名是 SQL 的骨架，不能绑定。用 switch 把允许的几个值对应到你自己写的列名，其他一律报错。

### 练习 3

夜间批处理从合作公司的文件里读商品名，拼成 SQL 写入数据库。同事说：「这不是用户输入，是内部批处理，不用管注入。」

**想一想：** 对吗？

> 不对。文件里的内容来自外部，对方系统里的商品名也可能是某个人填的。就算没人使坏，商品名里有一个单引号，比如 L'Oreal，拼出来的 SQL 就会报错，批处理中断。凡是不是你自己写在代码里的值，都用绑定变量。

## 小结

- 注入 = 数据被当成了命令。
- 值用绑定变量，表名列名用固定名单。
- 不要靠过滤引号。
`,
  terms: { "注入": "输入里的文字被当成命令执行。", "绑定变量": "SQL 里的占位符 ?，值单独传，只当数据用。", "最小权限": "只给必需的权限，出事时损失小。" },
  sources: [
    ["OWASP：SQL Injection Prevention Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html"]
  ]
});
