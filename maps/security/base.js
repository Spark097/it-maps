defineMap("security", {
  title: "Web 安全：从浏览器到数据库", width: 1200, height: 640,
  zones: [
    { x: 235, y: 20, w: 240, h: 420, title: "用户的浏览器" },
    { x: 530, y: 20, w: 370, h: 600, title: "你的服务器" },
    { x: 940, y: 20, w: 250, h: 300, title: "别的系统" },
    { x: 940, y: 365, w: 250, h: 255, title: "你这边的存储" }
  ],
  nodes: {
    attacker: { x: 20,  y: 60,  w: 160, h: 80, label: "攻击者\n也能发请求", group: "bad", desc: "不一定用浏览器，可以用任何工具直接发请求" },
    evil:     { x: 20,  y: 345, w: 160, h: 80, label: "恶意网站\n另一个域名", group: "bad", desc: "攻击者自己的网页，骗用户点进来" },
    page:     { x: 260, y: 60,  w: 190, h: 80, label: "你的网页\nHTML 和脚本", group: "app", desc: "你的网站在用户浏览器里显示的页面" },
    cookie:   { x: 260, y: 205, w: 190, h: 80, label: "Cookie\n登录凭证", group: "mem", desc: "浏览器替你的网站存的登录凭证，发请求时自动带上" },
    other:    { x: 260, y: 345, w: 190, h: 80, label: "另一个标签页\n开着恶意网站", group: "app", desc: "同一个浏览器里，用户同时打开的别的网站" },
    auth:     { x: 620, y: 60,  w: 190, h: 80, label: "你是谁\n身份检查", group: "proc", desc: "看凭证对不对，确认是哪个用户" },
    origin:   { x: 620, y: 175, w: 190, h: 80, label: "从哪来\nCSRF 检查", group: "proc", desc: "确认请求是从你自己的页面发出的" },
    authz:    { x: 620, y: 290, w: 190, h: 80, label: "能不能动它\n权限检查", group: "proc", desc: "确认这个用户有权操作这一条数据" },
    code:     { x: 620, y: 405, w: 190, h: 80, label: "业务代码\n拼 SQL、取数据", group: "app", desc: "你写的 Service 和 Mapper" },
    out:      { x: 620, y: 520, w: 190, h: 80, label: "输出页面\n模板、JSON", group: "proc", desc: "把数据变成 HTML 或 JSON 返回" },
    idp:      { x: 970, y: 60,  w: 190, h: 80, label: "认证中心\n发令牌", group: "app", desc: "专门负责确认「你是哪个系统」的服务，比如 Entra ID、Keycloak" },
    partner:  { x: 970, y: 205, w: 190, h: 80, label: "对方的接口\n库存系统", group: "app", desc: "你的程序要通过 HTTPS 去调用的另一个系统" },
    trust:    { x: 970, y: 525, w: 190, h: 80, label: "信任库\n认识的发证机构", group: "disk", desc: "JVM 里的一个文件，默认叫 cacerts，列着它相信的根证书" },
    db:       { x: 970, y: 415, w: 190, h: 80, label: "数据库\n用户、订单", group: "disk", desc: "内部结构见「数据库」那张图" }
  },
  wires: ["code>idp", "code>partner", "partner>idp", "code>trust", "attacker>auth", "page>auth", "auth>origin", "origin>authz", "authz>code", "code>db", "code>out", "page>cookie", "evil>other"]
});
