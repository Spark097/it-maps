defineLesson("security", "W05", {
  title: "HTTPS 与证书：Java 为什么报 PKIX",
  focus: "code, partner, trust",
  flows: [
    { name: "正常情况：怎么确认对方是真的", hint: "看证书，再看是谁发的", steps: [
      { at: "code, partner, trust", label: "场景：调库存接口", text: "地址是 https 开头的。发订单数据之前，你的程序要先确认：对面真的是库存系统，不是路上有人冒充。" },
      { go: "code>partner", label: "先打招呼", text: "说明自己要连的名字：stock.example.com。" },
      { go: "partner>code", label: "对方出示证书", text: "证书上写着三样：我叫什么名字、有效期到哪天、是谁给我发的。" },
      { go: "code>trust", label: "查发证的人认不认识", text: "沿着「谁发的」一级一级往上找，找到一个在信任库里的，就算可信。" },
      { at: "code", label: "再核对名字和日期", text: "证书上的名字要和网址一致，今天要在有效期内。三样都对，才开始加密传数据。" }
    ] },
    { name: "对方换了证书，突然连不上", hint: "代码没改，网络也通", steps: [
      { at: "code, partner, trust", label: "场景：周一早上全部失败", text: "对方说周末换了新证书。用浏览器打开完全正常，Java 程序却报 PKIX path building failed。②–④ 看原因，⑤ 是修法。" },
      { go: "partner>code", label: "出示新证书", text: "这次是另一家机构发的，或者是对方公司自己的内部机构。" },
      { go: "code>trust", label: "往上找，找不到", text: "发证机构不在 JVM 的信任库里。浏览器用的是另一份名单，所以浏览器能通过。" },
      { at: "code", label: "拒绝连接", text: "它没办法区分「合法的新机构」和「冒充的人」，只能一律拒绝。这是在保护你。" },
      { go: "code>trust", label: "修：把根证书加进去", text: "这一步是修法。向对方要根证书，核对指纹后导入信任库。不要写代码跳过检查。", set: { trust: "加了一条" } }
    ] }
  ],
  body: `
**这一课只讲一件事：PKIX 报错的意思是「我不认识给它发证的人」，修法是让程序认识它，不是关掉检查。**

## 先看一个问题

调用另一个系统的接口，突然全部失败：

~~~
PKIX path building failed: SunCertPathBuilderException:
unable to find valid certification path to requested target
~~~

代码没改，网络是通的，**用浏览器打开同一个地址完全正常**。网上搜到一段代码，贴上去就好了，说是「信任所有证书」。能用吗？

## 第一步：看证书是怎么检查的

[[flow:0]]

发证是一级一级的，叫**证书链**：

~~~
 根证书（在信任库里，JVM 本来就认识）
  └─ 签发 → 中间证书
              └─ 签发 → stock.example.com 的证书
~~~

检查时从下往上走。走到一个认识的，整条就可信。走不到，就是 path building failed，**这条路搭不起来**。

## 第二步：同一类报错，四种原因

自己做了一套证书，用 JDK 21 逐个试过：

| 情况 | 报错里的关键字 | 该谁修 |
| --- | --- | --- |
| 根证书不在信任库里 | unable to find valid certification path | 你，导入根证书 |
| 对方忘了发中间证书 | **一模一样** | 对方，把中间证书配上 |
| 证书过期 | NotAfter: … | 对方，换证书 |
| 名字不对 | No subject alternative DNS name matching … | 看是网址写错，还是对方证书漏了这个名字 |

前两种的报错完全相同，要这样区分：

~~~
openssl s_client -connect stock.example.com:443 -servername stock.example.com -showcerts
~~~

看它列出了几张证书。**只有一张**，多半是对方漏发了中间证书。浏览器往往能自己补上缺的那张，所以浏览器正常不能说明对方配置没问题。

[[flow:1]]

## 第三步：怎么修

根证书一定要从**可靠的渠道**拿，并和对方核对指纹。然后导入：

~~~
keytool -importcert -alias partner-root -file partner-root.pem \\
        -keystore my-truststore.p12 -storepass 密码
~~~

启动时指定它：

~~~
-Djavax.net.ssl.trustStore=/path/my-truststore.p12
~~~

**注意：** 指定后，原来自带的 cacerts 就不用了（实测：指定一个只有 1 张证书的信任库后，JVM 认识的根证书就只剩 1 张）。所以先复制一份 cacerts，在复制的上面加，否则别的 https 地址会全部报错。

也可以直接加进 JDK 的 cacerts，但升级 JDK 后就没了，又会突然报错一次。

**想一想：** 导入根证书，还是导入对方那一张证书？

> 根证书（或对方内部机构的中间证书）。对方那一张每隔一段时间就会换，导入它，下次一换又连不上。导入发证的机构，它再发新的，你也认识。

## 为什么不能「信任所有证书」

那段代码会接受**任何人**的证书。路上的人随便做一张，就能冒充库存系统，看到并修改你发的全部内容，而你的程序显示一切正常。

加密还在，但**加密的对面是谁，已经不知道了**。同样危险的是一律返回 true 的 HostnameVerifier。

## 用到工作里

- 把对方证书的到期日记进日历，提前 30 天提醒。证书过期是最常见、也最容易避免的故障。
- 测试环境用自签证书也一样处理：给测试环境配单独的信任库，不要在代码里写「测试环境就跳过」，它迟早会跟着上线。
- 老的 Java 还有另一类问题：对方只接受 TLS 1.2 以上，而老版本默认不用它，报的是 handshake_failure，不是 PKIX。

## 练习

先自己想，再点开看答案。

### 练习 1

同一个程序，在你电脑上能连，在服务器上报 PKIX。两边连的是同一个地址。

**想一想：** 先比较什么？

> 比两边的 JDK 和信任库。对方的证书是同一张，差别只能在「认不认识发证机构」。可能服务器的 JDK 很旧，cacerts 里没有较新的机构；也可能有人以前在你电脑上导入过。用 keytool -list 看两边的信任库。

### 练习 2

报错是 No subject alternative DNS name matching 10.1.2.3 found。代码里写的地址是 https://10.1.2.3/api。

**想一想：** 问题在哪？要导入证书吗？

> 不用导入，这次发证机构是认识的，是**名字**对不上。证书上写的是域名，你用 IP 去连，当然不一致。改成用证书上的域名访问；内网没有 DNS，就在 hosts 里配一条。

### 练习 3

同事把「信任所有证书」只放在内网的调用里，说：「内网没有外人，没关系。」

**想一想：** 你怎么回答？

> 内网里有很多台机器、很多人，只要有一台被攻破，就能冒充别的系统。而且传的往往是订单、价格、密码这些最重要的数据。正确的做法花的时间也差不多：导入一次内部的根证书，以后内网所有系统都认识。

## 小结

- 证书要过三关：发证的人认识、名字一致、没过期。
- PKIX 是第一关没过。先用 openssl 看是你不认识，还是对方少发了一张。
- 导入根证书，不要跳过检查。
`,
  terms: { "证书": "证明「我是这个网址的主人」的文件，由发证机构签名。", "根证书": "最上面那一级，程序里事先存好、直接相信的。", "中间证书": "根证书和网站证书之间的一级，要由网站一起发过来。", "信任库": "Java 里存放可信根证书的文件，默认是 JDK 里的 cacerts。", "PKIX": "一套检查证书链的标准，Java 报错里会出现这个词。" },
  sources: [
    ["Java 21：JSSE Reference Guide（信任库的查找顺序：指定了 trustStore 就不用 cacerts）", "https://docs.oracle.com/en/java/javase/21/security/java-secure-socket-extension-jsse-reference-guide.html"],
    ["Java 21：keytool", "https://docs.oracle.com/en/java/javase/21/docs/specs/man/keytool.html"]
  ]
});
