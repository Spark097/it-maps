# 数据格式与写法

## 加一张图

1. 新建 `maps/<图>/base.js`，调用 `defineMap`。
2. 每课一个文件，调用 `defineLesson`。
3. 在 `maps/index.js` 里登记。

`engine/` 不用改。

## 底图 base.js

    defineMap("sync", {
      title, width: 1200, height: 640,             // 宽高是 10 的倍数
      zones: [{ x, y, w, h, title }],              // 虚线分区
      nodes: { appA: { x, y, w, h, label, group, desc } },
      wires: ["appA>net"]                          // 没播放时显示的灰线
    })

- 元件最多 15 个，彼此至少隔 20px，箭头才走得过去。
- `label` 用 `\n` 分两行，第二行是小字说明。
- `group`：app、proc、mem、disk、bad，只有 disk 和 bad 有底色。
- 折线由程序自动走，不写坐标。

## 课 D04.js

    defineLesson("database", "D04", {
      title: "短标题：一句话说明",                  // 冒号前的部分用在课程标签上
      focus: "sa, server",                         // 没播放时亮着的元件
      flows: [{ name, hint, steps: [
        { at: "sa, table", label: "场景：…", text, set: { table: "qty = 10" } },
        { go: "sa>server", label, text }
      ] }],
      body: `讲解`, terms: { 术语: 解释 }, sources: [[标题, 网址]]
    })

- `go` 是一根箭头，`at` 是只亮元件，二选一。
- `set` 在元件里显示一个值，一直留到下次改它；写 `""` 清掉。
- 编号自动生成，不要手写。
- 第一步以「场景：」开头，修法以「修：」开头。

讲解支持：`##`、`###`、列表、表格、`>`、`~~~` 代码、`**粗体**`、链接，`[[flow:0]]` 是播放按钮。`**想一想：**` 后面空一行接 `>`，答案会折叠。

## 写法约定

1. 开头一句「这一课只讲一件事：…」。
2. 先给一个具体问题，再讲原因，术语在例子之后出现。
3. 一个画面只讲一类信息，不加装饰。
4. 各张图共用订单和库存的例子（商品 A100，库存 10）。
5. 小结前有「## 练习」，至少 3 道。给足背景和代码，答案说明为什么、错误想法错在哪。
6. 产品特有的行为要有官方文档链接。没实测的数字不写，举例的数字要注明。

## 检查

    node scripts/validate.js
    node scripts/check-code.js      # 把 A01 印出来的循环取出来跑，要 Node 22.13 以上
    npm install --no-save puppeteer-core
    CHROME_PATH=浏览器路径 node scripts/check-render.js

克隆后运行一次 `git config core.hooksPath scripts/hooks`，之后每次提交自动跑前两个。改了 `engine/` 或底图，再手动跑一次渲染检查。
