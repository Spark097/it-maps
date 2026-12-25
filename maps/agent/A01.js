defineLesson("agent", "A01", {
  title: "循环：模型只会写字，动手的是你的程序",
  focus: "user, loop, ctx, model, run, biz",
  flows: [
    { name: "问库存，转了三轮", hint: "模型和工具轮流来", steps: [
      { at: "user, loop, model", label: "场景：A100 还有多少？", text: "你问 agent 一个问题。模型自己连不上数据库，它怎么知道答案？看它和你的程序怎么配合。" },
      { go: "user>loop", label: "问题交给循环程序", text: "程序把问题记进对话记录。", set: { ctx: "1 条" } },
      { go: "loop>model", label: "第 1 轮：发给模型", text: "发过去的是对话记录，加上一份工具清单：有哪些工具、做什么用、要什么参数。" },
      { go: "model>loop", label: "模型说：请调 get_stock", text: "模型没有执行任何东西。它只是输出一段有固定格式的文字：工具名 get_stock，参数 a100。" },
      { go: "loop>run", label: "程序去执行", text: "真正动手的是你的程序。它找到这个函数，把参数传进去。" },
      { go: "run>loop", label: "出错，也记下来", text: "没有商品 a100，编号要大写。这句报错也是结果，照样放进对话记录。", set: { ctx: "3 条" } },
      { go: "loop>model", label: "第 2 轮：全部重发", text: "把 3 条记录都发过去。模型看到报错，改用 A100 再请求一次。" },
      { go: "run>biz", label: "这次查到了", text: "得到 qty = 10，又放进记录。", set: { ctx: "5 条" } },
      { go: "loop>model", label: "第 3 轮：再发一次", text: "这次模型觉得够了，不再要工具，直接写出答案。" },
      { go: "loop>user", label: "循环结束，给你答案", text: "模型不再请求工具，循环就停。A100 还有 10 件。" }
    ] },
    { name: "停不下来的循环", hint: "一定要有上限", steps: [
      { at: "loop, model, run", label: "场景：测试一直不通过", text: "让 agent 修一个测试。期望：修好就停。实际：跑了一晚上，花了很多钱，还没修好。②–④ 看原因，⑤ 是修法。" },
      { go: "model>loop", label: "改一处，跑测试", text: "模型请求改代码，再请求跑测试。" },
      { go: "run>loop", label: "还是失败", text: "失败信息送回去，模型换一种改法。" },
      { go: "loop>model", label: "又来一轮", text: "停不停由模型决定：只要它还在请求工具，循环就继续。它可能一直觉得「再试一次就好」。" },
      { at: "loop", label: "修：由程序来管上限", text: "这一步是修法。最多几轮、最多花多少钱、同一个错误出现几次就停下问人。这些写在代码里，不要只写在提示词里。" }
    ] }
  ],
  body: `
**这一课只讲一件事：模型只会输出文字，agent 是在它外面套一个循环，由你的程序替它动手。**

## 先看一个问题

你对 Claude Code 说「把这个测试修好」，它就会读文件、改代码、跑命令。可是模型只是一个「收到文字、输出文字」的东西。**那些文件是谁改的？**

是你电脑上的那个程序改的，不是模型。

## 第一步：看一次完整的过程

[[flow:0]]

一次叫一**轮**：发给模型，模型回答，程序照着做。模型停下来的原因，常见的有三类：

| 模型停下来，是因为 | 程序做什么 |
| --- | --- |
| 我要用某个工具，参数是这些 | 执行，把结果放进记录，再来一轮 |
| 答完了 | 停，把答案给你 |
| 出了别的情况，比如太长被截断、拒绝回答 | 不能当成答案，要单独处理 |

在 Claude 的 API 里，看 stop_reason：第一类是 tool_use，第二类是 end_turn，其余都算第三类。

有个例外：网页搜索这类工具可以由服务商那边执行，不经过你的程序。这一课只讲你自己写的工具。

## 第二步：写成代码

去掉所有装饰，一个 agent 的核心就是这几行（TypeScript，数据格式照 Claude 的 API）：

~~~
const messages: any[] = [{ role: "user", content: "A100 还有多少？" }];
let answer: string | null = null;

// 上限 10 轮
for (let round = 1; round <= 10; round++) {
  // 每次发全部记录
  const r = await callModel(messages);
  messages.push({ role: "assistant", content: r.content });

  if (r.stop_reason === "end_turn") {
    answer = textOf(r);
    break;
  }
  if (r.stop_reason !== "tool_use") {
    throw new Error("没答完就停了：" + r.stop_reason);
  }

  const results: any[] = [];
  // 一轮可能要好几个工具
  for (const call of r.content) {
    if (call.type !== "tool_use") continue;
    const out: any = { type: "tool_result", tool_use_id: call.id };
    try {
      out.content = await tools[call.name](call.input);
    } catch (e: any) {
      // 报错也送回去
      out.content = e.message;
      out.is_error = true;
    }
    results.push(out);
  }
  // 所有结果放在同一条里
  messages.push({ role: "user", content: results });
}
if (answer === null) {
  throw new Error("转满 10 轮还没答完，停下来问人");
}
~~~

callModel 负责发请求，textOf 从回答里取出文字，tools 是「名字 → 函数」的对照表，这三样要你自己写。

实际跑的输出（为了每次结果一样，模型换成了照剧本回答的假模型，Node 22）：

~~~
第 1 轮，发出 1 条记录 → tool_use {"item":"a100"}
   工具结果：没有商品 a100。编号是大写字母加数字，例如 A100（出错）
第 2 轮，发出 3 条记录 → tool_use {"item":"A100"}
   工具结果：qty = 10
第 3 轮，发出 5 条记录 → end_turn A100 还有 10 件。
~~~

有两处很容易写错：

- **漏掉调用工具前的 await。** 读文件、查库都是异步的。漏了它，模型收到的是一个空对象；工具报错时 catch 也接不住，整个程序退出。
- **把「不是 tool_use」都当成答完了。** 输出太长被截断，也会停。那时手里只有半句话。

pi、Claude Code 这类工具，中心都是这样一个循环。多出来的代码大多在处理别的事：记录太长怎么办（A02）、工具怎么写（A03）、哪些不能让它做（A04）、资料太多怎么找（A05）。

**想一想：** 上面的 messages 里，工具的结果为什么用 user 的身份放进去，而不是 assistant？

> assistant 是「模型说过的话」，其他一切来自外面的东西都放在另一边。工具结果是你的程序给模型看的，不是模型说的。这也带来一个问题：你的要求和网页里的内容都从同一边进来，模型要自己分辨，见 A04。

## 第三步：谁来决定停

[[flow:1]]

正常情况下由模型决定停。但它会判断错，所以程序必须有自己的上限。

## 用到工作里

怀疑 agent 做错了，先分清是哪一半的问题：

- **模型那半**：它请求了错误的工具，或参数不对。看它当时看到了什么。
- **程序那半**：请求是对的，但工具执行错了，或者结果没有完整送回去。

把每一轮的请求和结果都记进日志，就能分清。没有这份日志，只能猜。

## 练习

先自己想，再点开看答案。

### 练习 1

你写的 agent 有个工具叫 delete_file。日志里有这样一条，但文件还在：

~~~
模型输出：{"name":"delete_file","input":{"path":"a.txt"}}
~~~

**想一想：** 模型「删了」文件吗？该去哪里查？

> 没有。这只是一段文字，表示它想删。文件还在，说明程序没有执行，或者执行失败了。去看循环那一半：有没有找到这个工具、有没有被权限拦下、异常有没有被吃掉。

### 练习 2

有人把工具的异常这样处理：

~~~
try { result = run(tool); }
catch (e) { throw e; }          // 整个程序退出
~~~

**想一想：** 和把报错送回给模型相比，差在哪？

> 参数写错一个字母，整个任务就断了。送回去的话，模型看到「没有商品 a100，编号要大写」，下一轮自己就能改对。只有模型改不了的错误，比如密钥失效、磁盘满了，才应该停下来找人。

### 练习 3

同事在提示词里写：「最多尝试 5 次，超过就停下来问我。」有一次它还是试了 30 次。

**想一想：** 为什么？怎样才可靠？

> 提示词是请求，不是限制。模型要自己数次数，记录一长就会数错，或者认为「这次不算」。在循环里用变量数，到 5 就跳出，它没有选择。凡是必须做到的，都写在代码里。

## 小结

- 模型只输出文字，动手的是你的程序。
- agent = 循环 + 工具 + 对话记录。
- 报错也要送回给模型。
- 只有 end_turn 才算答完。
- 轮数和花费的上限写在代码里。
`,
  terms: { "轮": "发一次给模型，得到一次回答。", "工具调用": "模型输出的一段固定格式的文字，说明想用哪个工具、参数是什么。", "对话记录": "这次对话里的所有内容，每一轮都要重新发给模型。也叫上下文。" },
  sources: [
    ["Claude Docs：How tool use works（客户端工具由你的程序执行，stop_reason 为 tool_use 时继续循环）", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works"],
    ["Claude Docs：Handling stop reasons（停下来的各种原因）", "https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons"],
    ["Claude Docs：Handle tool calls（每个请求都要有结果，放在同一条消息里）", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls"],
    ["Claude Docs：Build a tool-using agent（TypeScript 教程）", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/build-a-tool-using-agent"]
  ]
});
