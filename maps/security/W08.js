defineLesson("security", "W08", {
  title: "密码怎么存：库被拖走以后，还能撑多久",
  focus: "attacker, page, auth, db",
  flows: [
    { name: "存的是 SHA-256：一晚上还原大半", hint: "算得太快，同样的密码同样的结果", steps: [
      { at: "attacker, db", label: "场景：用户表被拖走", text: "SQL 注入（W01）或备份外泄，整张用户表到了攻击者手里。密码列存的是 SHA-256(密码)。看能撑多久。", set: { db: "SHA-256" } },
      { at: "db", label: "相同密码，相同结果", text: "1 万个用户用了 123456，就有 1 万行一模一样的值。数一数重复最多的，就知道哪些是弱密码。" },
      { at: "attacker", label: "拿常见密码表去试", text: "把泄露过的几亿个常见密码各算一次，和表里比。一次算完，对所有用户都有效。" },
      { at: "attacker", label: "算得太快了", text: "SHA-256 本来就是为快设计的。这台机器单核、还是用 Python，一秒算 160 万次；显卡要快得多。" }
    ] },
    { name: "加盐，再故意算慢", hint: "每个人一份盐，每次算几十毫秒", steps: [
      { at: "page, auth", label: "场景：注册时存密码", text: "用户设密码 Passw0rd!。用 bcrypt 存。", set: { db: "" } },
      { go: "page>auth", label: "密码发到服务器", text: "走 HTTPS（W05）。服务器拿到的是明文，只在内存里用一下。" },
      { at: "auth", label: "生成一份随机的盐", text: "每个用户一份，16 字节随机数。同样的密码，加了不同的盐，结果就不同。" },
      { at: "auth", label: "故意算慢", text: "bcrypt 反复算 2 的 cost 次方轮。实测 cost 10 一次 67 毫秒、cost 12 一次 267 毫秒。用户登录察觉不到，攻击者每猜一次都要付这个价。" },
      { go: "auth>db", label: "存一个字符串", text: "像 $2b$10$B5EW…。算法、cost、盐都写在里面，不用另存一列。", set: { db: "$2b$10$…" } },
      { go: "page>auth", label: "登录时：照样再算一次", text: "从库里取出这个字符串，用里面的盐和 cost 对输入的密码再算一遍，结果相同就对。" }
    ] },
    { name: "旧系统怎么换：不能让大家重设密码", hint: "下次登录时顺手换掉", steps: [
      { at: "auth, db", label: "场景：库里全是 SHA-256", text: "已有 50 万用户，只存了 SHA-256，原始密码谁也不知道。期望：不打扰用户就升级。② 看原因，③④ 是修法。", set: { db: "SHA-256" } },
      { at: "db", label: "没有明文，没法重算", text: "bcrypt 要用明文来算。库里只有 SHA-256，算不回明文，所以不能一次性全部转换。" },
      { at: "auth", label: "修：登录成功时重算", text: "这一步是修法。用户登录，先按旧方法验证。对了，就用这次拿到的明文算 bcrypt，覆盖旧值。" },
      { go: "auth>db", label: "修：长期不登录的先包一层", text: "这一步是修法。把旧值整体再包一层 bcrypt(旧值)，泄露了也同样慢。等他登录时再换成正常的 bcrypt。", set: { db: "bcrypt" } }
    ] }
  ],
  body: `
**这一课只讲一件事：密码不存原文，也不存普通哈希，要存「每人一份盐 + 故意算得很慢」的结果；这样库被拖走后，每猜一个密码都很贵。**

## 先看一个问题

用户表里密码列存的是 SHA-256，不是明文。同事说：「哈希是单向的，还原不了，很安全。」**数据库被拖走以后，真的安全吗？**

[[flow:0]]

单向是对的，算不回去。但攻击者不需要算回去，**猜**就行：常见密码就那么些，挨个算一遍，对上了就知道。

## 第一步：问题出在哪

普通哈希有两个毛病：

1. **同样的密码，同样的结果。** 一次猜中，所有用这个密码的人都暴露；还能提前算好一张大表，拿来直接查。
2. **算得太快。** 越快，同样的时间里猜得越多。

对应两个办法：**盐**解决第一个，**慢**解决第二个。

## 第二步：盐和慢

[[flow:1]]

这台机器（单核 Xeon 2.6GHz）上实测：

| 算法 | 算一次 | 一秒能猜几次 |
| --- | --- | --- |
| SHA-256（Python） | 不到 1 微秒 | 约 160 万 |
| bcrypt，cost 10 | 67 毫秒 | 约 15 |
| bcrypt，cost 12 | 267 毫秒 | 约 4 |
| Argon2id，19MB 内存、2 轮 | 30 毫秒 | 约 33 |

同样一晚上，猜的次数差了十万倍。cost 每加 1，时间翻倍。

两个 bcrypt 结果，密码相同，盐不同：

~~~
$2b$10$B5EWkyWquanehuHy0DzN6eOA0oxp6oHqvwzxrxPcPq7wPJm6v1w96
$2b$10$PRkec77XzWXnBiZ2tvVP0OCmAkGnas1gv3X.427bXHsiiNzaklonu
 ↑算法 ↑cost ↑ 前 22 个字符是盐，后面是结果
~~~

OWASP 现在的建议：

| 选择 | 最低参数 |
| --- | --- |
| Argon2id（首选） | 19 MiB 内存、2 轮、并行度 1 |
| bcrypt（旧系统） | cost 至少 10，密码最长 72 字节 |

Argon2id 还要求每次占一大块内存，显卡上同时跑很多份就很难，所以排在前面。bcrypt 只看前 72 个字节，再长的部分会被忽略，要在注册时限制长度。

**想一想：** 盐要保密吗？为什么可以和结果放在一起？

> 不用保密。盐的作用是让每个人的结果都不同，攻击者必须一个人一个人地猜，没法一次猜所有人，也没法提前算好大表。知道盐也省不了这一步。

## 第三步：在 Spring 里

Spring Security 已经封装好：

~~~
PasswordEncoder enc = PasswordEncoderFactories.createDelegatingPasswordEncoder();
String stored = enc.encode("Passw0rd!");   // {bcrypt}$2a$10$…
boolean ok = enc.matches(input, stored);
~~~

存的值前面带一个 {bcrypt}，说明用的是哪种。以后换成 Argon2id，旧的照样能验证，新的用新算法。这正好用来做第三步的升级：

[[flow:2]]

## 慢也有代价

故意算慢，服务器自己也要付这个价。有人用脚本一秒发几千次登录，服务器 CPU 就满了。所以登录接口一定要限流（S06），按账号和 IP 限次数。

## 用到工作里

1. 看现有系统密码列：60 个字符、以 $2 开头是 bcrypt；以 $argon2id$ 开头是 Argon2id；64 个十六进制字符多半是 SHA-256，要升级。
2. 不要自己拼：SHA-256(盐 + 密码) 有盐了，但还是太快。
3. 验证结果的比较要用库提供的方法，不要自己写 equals。
4. 日志里不要打出请求体，密码会跟着进日志。

## 练习

先自己想，再点开看答案。

### 练习 1

系统存的是 MD5(用户名 + 密码)。同事说：「用户名就是盐，够了。」

**想一想：** 哪里还不够？

> 用户名确实让每个人的结果不同，起了盐的作用（虽然 admin 这种常见用户名可以被提前算表）。但 MD5 比 SHA-256 还快，弱密码很快就被猜出来。缺的是「慢」。要换成 bcrypt 或 Argon2id。

### 练习 2

把 bcrypt 的 cost 从 10 调到 14，说「越慢越安全」。

**想一想：** 有什么问题？

> 按实测 cost 10 是 67 毫秒，14 就是 16 倍，约 1 秒。每次登录都占服务器一个 CPU 核 1 秒，几十个人同时登录就排队了，也更容易被人用大量登录请求拖垮。cost 要按自己服务器的实测来定，一般让一次在几十到几百毫秒之间。

### 练习 3

用户注册时设了一个 100 个字符的密码短语，系统用 bcrypt 存。后来他只输入前 72 个字符，也登录成功了。

**想一想：** 为什么？怎么处理？

> bcrypt 只用前 72 个字节，后面的被忽略了（中文一个字 3 字节，24 个字就到上限）。办法：注册时限制长度并提示；或者改用 Argon2id，它没有这个限制。不要自己先做一次普通哈希再交给 bcrypt，那样做法不当会带来别的问题。

## 小结

- 普通哈希的问题：同样的密码结果一样；算得太快。
- 盐让每个人结果不同；慢让每次猜都贵。
- 首选 Argon2id，旧系统用 bcrypt，cost 至少 10。
- 旧哈希在用户登录成功时换掉。登录接口要限流。
`,
  terms: { "哈希": "把任意内容算成固定长度的值，不能反推。普通哈希为快设计。", "盐": "每个用户一份的随机值，和密码一起算，让相同的密码得出不同的结果。", "慢哈希": "故意算得很慢的哈希，专门用来存密码，比如 bcrypt、Argon2id。", "cost": "bcrypt 的工作量参数，每加 1 时间翻倍。", "Argon2id": "要求大量内存的慢哈希，2015 年密码哈希竞赛的胜出者，OWASP 首选。" },
  sources: [
    ["OWASP：Password Storage Cheat Sheet（Argon2id 19 MiB / 2 轮 / 并行度 1、bcrypt cost ≥ 10 与 72 字节）", "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html"],
    ["Spring Security：Password Storage（DelegatingPasswordEncoder、{id} 前缀）", "https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html"],
    ["RFC 9106：Argon2", "https://www.rfc-editor.org/rfc/rfc9106"]
  ]
});
