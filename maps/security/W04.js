defineLesson("security", "W04", {
  title: "越权访问：登录了，不等于什么都能看",
  focus: "attacker, auth, authz, code, db",
  flows: [
    { name: "把 1001 改成 1002", hint: "每一步都正常，数据却泄露了", steps: [
      { at: "attacker, code, db", label: "场景：查自己的订单", text: "用户甲登录后，访问 /orders/1001 看自己的订单。他把地址改成 1002，那是乙的。期望：看不到。实际：看到了。②–④ 看原因，⑤ 是修法。" },
      { go: "attacker>auth", label: "身份检查通过", text: "甲是正常用户，凭证是真的。这里的「攻击者」就是一个普通登录用户。" },
      { go: "auth>code", label: "没有查归属", text: "代码只确认了「登录了」，没有问「这个订单是不是你的」。" },
      { go: "code>db", label: "按编号查出来", text: "执行 SELECT * FROM orders WHERE id = 1002。没有注入，SQL 完全正常，乙的地址和电话就返回给了甲。" },
      { go: "code>db", label: "修：条件里带上用户", text: "这一步是修法。WHERE id = 1002 AND user_id = 甲。查到 0 行就返回 404。user_id 从登录会话里取，不能用请求里传来的。" }
    ] },
    { name: "按钮藏起来了，接口没锁", hint: "前端隐藏不是权限", steps: [
      { at: "page, attacker, code", label: "场景：管理员功能", text: "普通用户的页面上不显示「导出全部客户」按钮。期望：他们用不了。实际：客户名单被导出了。②–④ 看原因，⑤ 是修法。" },
      { at: "page", label: "按钮确实看不见", text: "前端判断了角色，没有显示按钮。" },
      { go: "attacker>auth", label: "直接请求接口", text: "接口地址就写在前端的 JS 文件里，谁都看得到。不用页面，直接发请求就行。" },
      { go: "auth>code", label: "服务器没有查角色", text: "开发者以为按钮藏起来就够了。" },
      { go: "auth>authz", label: "修：服务器上检查", text: "这一步是修法。每个接口都在服务器上检查角色，比如 @PreAuthorize(\"hasRole('ADMIN')\")，要先用 @EnableMethodSecurity 打开。默认全部拒绝，再逐个放开。" }
    ] }
  ],
  body: `
**这一课只讲一件事：「你是谁」和「你能不能动这条数据」是两个问题，第二个要对每一条数据都问一遍。**

## 先看一个问题

~~~
@GetMapping("/orders/{id}")
public Order get(@PathVariable long id) {
    return orderMapper.findById(id);
}
~~~

要登录才能访问，SQL 用了绑定变量，输出也转义了。前三课的都做到了，**还有什么漏洞？**

把地址里的 1001 改成 1002 试试。

## 第一步：少问了一个问题

[[flow:0]]

两个检查名字很像，要分清：

| | 问的是 | 失败时返回 |
| --- | --- | --- |
| 认证 | 你是谁 | 401 |
| 授权 | 你能不能做这件事 | 403（或 404，不透露它存在） |

这种漏洞很难自动扫出来，因为请求和 SQL 都完全正常，只有懂业务的人才知道「甲不该看到乙的订单」。

## 第二步：两个方向的越权

- **横向**：同样是普通用户，看到了别人的数据。就是上面这种。
- **纵向**：普通用户用了管理员的功能。

[[flow:1]]

规则只有一条：**浏览器里的一切都可以被改掉，所有检查都必须在服务器上做。** 前端隐藏按钮只是为了好看好用。

## 第三步：怎么写才不容易漏

靠每个人每次都记得，迟早会漏。让漏掉变难：

~~~
改造前：
  orderMapper.findById(id)

改造后：
  orderMapper.findByIdAndUser(id, currentUser.id())
~~~

不要提供 findById 这种方法给接口层用，别人就不会误用。

其他容易漏的地方：

- 列表做了过滤，**导出、下载附件、批量修改**忘了。
- 只查了订单是不是你的，没查请求里带的**地址编号**是不是你的。
- 更新时把整个请求 JSON 转成实体对象去保存，用户多传一个 "role":"ADMIN" 也存进去了。要用专门的参数类，只接收允许修改的字段。

**想一想：** 把编号从 1001 换成 UUID，别人猜不到，是不是就安全了？

> 不够。它只能让人难猜，但 UUID 会出现在链接、日志、截图里。拿到链接的人照样能看。可以作为额外的一层，权限检查还是要有。

## 用到工作里

两个系统对接的接口也要问同样的问题。对方带着正确的密钥来，只说明「是那个系统」。它能不能查所有公司的数据？能不能删？给每个对接方单独的账号和权限，不要共用一个万能密钥。

## 四课合起来看

一个请求进来，按图上从上到下问四个问题：

1. 你是谁？（认证）
2. 是你自己想发的吗？（W03）
3. 这条数据你能动吗？（W04）
4. 你给的内容，会不会被当成代码？（W01 对数据库，W02 对浏览器）

## 练习

先自己想，再点开看答案。

### 练习 1

代码：

~~~
@PostMapping("/orders")
public void create(@RequestBody OrderReq r) {
    // r 里有 userId、addressId、itemId、qty、price
    orderService.create(r);
}
~~~

**想一想：** r 里哪些字段不能直接相信？

> 三个。userId 要从登录会话取，不然就能替别人下单。addressId 要确认是当前用户的，不然会看到或用到别人的地址。price 要从数据库查，不然可以自己定价。itemId 和 qty 可以由用户选，但 qty 要检查是正数。

### 练习 2

查询订单加上了归属检查：WHERE id = ? AND user_id = ?。一个月后，还是有人下载到了别人的发票 PDF，地址是 /files/invoice-1002.pdf。

**想一想：** 为什么？

> 保护了查询接口，没保护文件。发票放在能直接访问的目录里，知道文件名就能下载，而文件名很容易猜。要让下载也经过接口，先查归属，再把文件内容返回。同一份数据的每个出口都要检查：接口、下载、导出、邮件里的链接。

### 练习 3

管理员接口用了 @PreAuthorize。新来的同事加了一个 /admin/refund 接口，忘了写注解，结果普通用户也能退款。

**想一想：** 除了提醒他，怎样让这种疏忽不出事？

> 改成默认拒绝。在统一的安全配置里写：/admin/** 一律要管理员，其余没写明的一律要登录或直接拒绝。这样忘了写注解，结果是「用不了」，而不是「谁都能用」。前者马上会被发现，后者可能很久才知道。再加一个测试，用普通用户访问所有 /admin 接口，都应该得到 403。

## 小结

- 认证之后，还要授权。
- 查询条件里带上当前用户，用户从会话里取。
- 检查都在服务器上做，默认拒绝。
`,
  terms: { "认证": "确认你是谁。", "授权": "确认你能不能做这件事。", "横向越权": "访问到同级别其他用户的数据。英文常叫 IDOR。", "纵向越权": "用到了更高权限的功能。" },
  sources: [
    ["OWASP：Insecure Direct Object Reference Prevention Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html"],
    ["OWASP：Authorization Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html"]
  ]
});
