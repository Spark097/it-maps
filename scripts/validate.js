#!/usr/bin/env node
"use strict";
/* 数据校验，零依赖：node scripts/validate.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.resolve(__dirname, "..");
const { computeRoute } = require(path.join(root, "engine/route.js"));
const fails = [], warns = [];
const MAPS = {}, LESSONS = {};
let INDEX = [];
const ctx = vm.createContext({
  defineMap: (id, d) => { MAPS[id] = d; },
  defineLesson: (m, id, d) => { (LESSONS[m] = LESSONS[m] || {})[id] = d; },
  defineIndex: (l) => { INDEX = l; }
});
const load = (f) => {
  try { vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f }); } catch (e) { fails.push(`${f}：${e.message}`); }
};
fs.readdirSync(path.join(root, "engine")).filter((f) => f.endsWith(".js")).forEach((f) => {
  try { new vm.Script(fs.readFileSync(path.join(root, "engine", f), "utf8")); } catch (e) { fails.push(`engine/${f} 语法错误：${e.message}`); }
});
load("maps/index.js");
const width = (s, size) => [...s].reduce((w, c) => w + (c.charCodeAt(0) < 256 ? 0.6 : 1) * size, 0);
let nLesson = 0, nFlow = 0, nStep = 0;

for (const m of INDEX) {
  load(`maps/${m.id}/base.js`);
  m.lessons.forEach((l) => load(`maps/${m.id}/${l}.js`));
  const map = MAPS[m.id];
  if (!map) { fails.push(`${m.id}：没有底图`); continue; }
  const nodes = Object.entries(map.nodes);
  if (nodes.length > 15) fails.push(`${m.id}：元件 ${nodes.length} 个，超过 15`);
  if (map.width % 10 || map.height % 10) fails.push(`${m.id}：宽高要是 10 的倍数`);
  nodes.forEach(([id, n], i) => {
    if (!n.desc) fails.push(`${m.id}.${id}：缺 desc`);
    if (n.x < 0 || n.y < 0 || n.x + n.w > map.width || n.y + n.h > map.height) fails.push(`${m.id}.${id}：出界`);
    n.label.split("\n").forEach((t, k) => { if (width(t, k ? 16 : 20) > n.w - 12) fails.push(`${m.id}.${id}：「${t}」放不下`); });
    nodes.slice(i + 1).forEach(([id2, b]) => {
      if (n.x < b.x + b.w + 20 && b.x < n.x + n.w + 20 && n.y < b.y + b.h + 20 && b.y < n.y + n.h + 20) fails.push(`${m.id}：${id} 和 ${id2} 离得太近`);
    });
  });
  const need = (id, where) => { if (!map.nodes[id]) { fails.push(`${where}：没有元件 ${id}`); return false; } return true; };
  const line = (s, where) => {
    const [a, b, more] = s.split(">").map((x) => x.trim());
    if (more !== undefined || !b) { fails.push(`${where}：go 要写成 "a>b"`); return; }
    if (need(a, where) && need(b, where) && !computeRoute(map, a, b)) fails.push(`${where}：${a}>${b} 走不通`);
  };
  map.wires.forEach((w) => line(w, `${m.id}.wires`));
  const wired = new Set(map.wires.flatMap((w) => w.split(">").map((x) => x.trim())));
  nodes.forEach(([id]) => { if (!wired.has(id)) fails.push(`${m.id}.${id}：没有任何灰线连着它，看不出和谁有关系`); });
  for (const id of m.lessons) {
    const L = (LESSONS[m.id] || {})[id];
    if (!L) { fails.push(`${m.id}/${id}：没有内容`); continue; }
    nLesson++;
    L.focus.split(",").forEach((x) => need(x.trim(), `${id}.focus`));
    if (!L.sources || !L.sources.length) fails.push(`${id}：缺依据 sources`);
    (L.sources || []).forEach(([, u]) => { if (!/^https:\/\//.test(u)) fails.push(`${id}：依据链接不对 ${u}`); });
    const used = new Set([...L.body.matchAll(/\[\[flow:(\d+)\]\]/g)].map((x) => +x[1]));
    used.forEach((n) => { if (!L.flows[n]) fails.push(`${id}：[[flow:${n}]] 不存在`); });
    if (!L.body.includes("**想一想：**")) fails.push(`${id}：缺自测题`);
    if ((L.body.match(/^### 练习 \d/gm) || []).length < 3) fails.push(`${id}：「## 练习」不到 3 道`);
    // 用空格对齐的假表格：连续 3 行以上，每行都被多个空格隔成 3 列以上的中文短词
    [...L.body.matchAll(/^~~~\n([\s\S]*?)^~~~/gm)].forEach(([, code]) => {
      let run = 0;
      code.split("\n").forEach((l) => {
        const c = l.trim().split(/ {2,}/);
        run = c.length >= 3 && c.every((x) => /^[\u4e00-\u9fff]{1,8}$/.test(x)) ? run + 1 : 0;
        if (run === 3) fails.push(`${id}：「${l.trim()}」是用空格对齐的表格，改用 | 表格`);
      });
    });
    if (!L.body.includes("只讲一件事")) warns.push(`${id}：开头没说「只讲一件事」`);
    L.flows.forEach((f, fi) => {
      nFlow++;
      const w = `${id}.flows[${fi}]`;
      if (!f.hint) fails.push(`${w}：缺 hint`);
      if (!used.has(fi)) fails.push(`${w}：讲解里没有播放按钮`);
      if (f.steps.length > 12) warns.push(`${w}：${f.steps.length} 步，太长`);
      if (!f.steps[0].label.startsWith("场景：")) fails.push(`${w}：第一步要以「场景：」开头`);
      // 场景里写的「②–④ 看原因，⑤ 是修法」要和实际步骤对得上
      const NUM = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫", said = f.steps[0].text.match(/([①-⑫])(?:[–]?([①-⑫]))? 看原因(?:，([①-⑫]+) 是修法)?/);
      const fix = f.steps.map((s, i) => (s.label.startsWith("修：") ? i : -1)).filter((i) => i >= 0), n0 = fix.length ? fix[0] : f.steps.length;
      if (said && (said[1] !== "②" || (said[2] || said[1]) !== NUM[n0 - 1] || (said[3] || "") !== fix.map((i) => NUM[i]).join(""))) fails.push(`${w}：场景里写的「${said[0]}」和实际步骤对不上`);
      if (fix.length && !said) warns.push(`${w}：有修法，但场景里没说哪几步是原因、哪一步是修法`);
      f.steps.forEach((s, si) => {
        nStep++;
        const t = `${w}.steps[${si}]`;
        if (!s.label || !s.text) fails.push(`${t}：缺 label 或 text`);
        if (/[①-⑳]\s*/.test((s.label || "")[0])) fails.push(`${t}：编号自动生成，不要手写`);
        if ((s.label || "").length > 16) warns.push(`${t}：label 太长「${s.label}」`);
        if ((s.text || "").length > 130) warns.push(`${t}：text ${s.text.length} 字，太长`);
        if (!!s.go === !!s.at) fails.push(`${t}：go 和 at 必须二选一`);
        else if (s.go) line(s.go, t);
        else s.at.split(",").forEach((x) => need(x.trim(), t));
        Object.entries(s.set || {}).forEach(([k, v]) => {
          if (v && map.nodes[k] && map.nodes[k].h < (map.nodes[k].label.includes("\n") ? 80 : 56)) fails.push(`${t}：${k} 太矮，放不下值`);
          if (need(k, t) && width(v, 18) > map.nodes[k].w - 10) fails.push(`${t}：${k} 放不下「${v}」`);
        });
      });
    });
  }
}
warns.forEach((w) => console.warn("[WARN] " + w));
fails.forEach((f) => console.error("[FAIL] " + f));
if (fails.length) process.exit(1);
console.log(`[PASS] ${INDEX.length} 张图，${nLesson} 课，${nFlow} 个流程，${nStep} 步`);
