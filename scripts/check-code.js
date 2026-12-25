#!/usr/bin/env node
"use strict";
/* 把 A01 里印出来的循环原样取出来跑，模型用照剧本回答的假模型。零依赖，要 Node 22.13 以上：node scripts/check-code.js */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const { stripTypeScriptTypes } = require("module");
if (!stripTypeScriptTypes) { console.log("[SKIP] 示例代码：要 Node 22.13 以上才能检查"); process.exit(0); }
process.removeAllListeners("warning"); process.on("warning", () => {});

let lesson;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../maps/agent/A01.js"), "utf8"), { defineLesson: (m, id, d) => { lesson = d; } });
const blocks = [...lesson.body.matchAll(/^~~~\n([\s\S]*?)^~~~/gm)].map((x) => x[1]);
const code = blocks.find((b) => b.includes("callModel(messages)")), printed = blocks.find((b) => b.startsWith("第 1 轮"));
assert(code && printed, "A01 里找不到循环代码或输出");
const AsyncFunction = (async () => {}).constructor;
const loop = new AsyncFunction("callModel", "textOf", "tools", stripTypeScriptTypes(code) + "\nreturn { answer, messages };");

const use = (id, input) => ({ type: "tool_use", id, name: "get_stock", input });
const ask = (...calls) => ({ stop_reason: "tool_use", content: calls });
const say = (text, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text }] });
const textOf = (r) => r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
const getStock = async ({ item }) => {               // 故意写成异步，漏了 await 就会被发现
  await new Promise((r) => setTimeout(r, 1));
  if (item !== "A100") throw new Error(`没有商品 ${item}。编号是大写字母加数字，例如 A100`);
  return "qty = 10";
};
async function run(script) {
  const log = [];
  let n = 0;
  const callModel = async (messages) => {
    const last = messages.at(-1).content;
    if (n && Array.isArray(last)) last.forEach((x) => log.push(`   工具结果：${x.content}${x.is_error ? "（出错）" : ""}`));
    const r = script[Math.min(n++, script.length - 1)];
    log.push(`第 ${n} 轮，发出 ${messages.length} 条记录 → ${r.stop_reason} ${r.stop_reason === "tool_use" ? JSON.stringify(r.content[0].input) : textOf(r)}`);
    return r;
  };
  return { ...(await loop(callModel, textOf, { get_stock: getStock })), log, rounds: () => n };
}
(async () => {
  const a = await run([ask(use("1", { item: "a100" })), ask(use("2", { item: "A100" })), say("A100 还有 10 件。")]);
  assert.strictEqual(a.log.join("\n").trim(), printed.trim(), "实际输出和课文里印的不一样");
  const b = await run([ask(use("1", { item: "A100" }), use("2", { item: "x" })), say("好")]);
  assert.deepStrictEqual(b.messages[2].content.map((x) => [x.tool_use_id, !!x.is_error]), [["1", false], ["2", true]], "一轮两个工具，要有两份结果");
  await assert.rejects(run([say("A100 还有", "max_tokens")]), /没答完/, "被截断不能当成答完");
  await assert.rejects(run([ask(use("1", { item: "A100" }))]), /转满 10 轮/, "到上限要明说");
  console.log("[PASS] A01 的循环：输出与课文一致；异步报错、一轮两个工具、被截断、到上限都对");
})().catch((e) => { console.error("[FAIL] A01 示例代码：" + e.message); process.exit(1); });
