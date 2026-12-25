#!/usr/bin/env node
"use strict";
/* 渲染检查：真的打开网页，逐课、逐流程、逐步翻一遍。
 * 首次使用：npm install --no-save puppeteer-core
 * 运行：CHROME_PATH=浏览器路径 node scripts/check-render.js    截图在 .render-check/ */
const path = require("path"), fs = require("fs");
const puppeteer = require("puppeteer-core");
const root = path.resolve(__dirname, ".."), out = path.join(root, ".render-check");
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = new Set();
  let where = "首页", steps = 0;
  page.on("pageerror", (e) => errors.add(`${where} 页面异常：${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.add(`${where} 控制台：${m.text()}`); });
  const url = "file://" + path.join(root, "index.html");
  await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector(".cards", { timeout: 5000 }).catch(() => {
    console.error("[FAIL] 首页没显示出来", [...errors].join("\n"));
    process.exit(1);
  });
  if (await page.$("#missing")) errors.add("有文件没加载到");
  await page.screenshot({ path: path.join(out, "home.png") });
  const plan = await page.evaluate(() => MAP_INDEX.flatMap((m) => m.lessons.map((l) => ({ m: m.id, l, flows: LESSONS[m.id][l].flows.map((f) => f.steps.length) }))));
  const show = (h) => page.evaluate((x) => { location.hash = x; return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }, h);
  const inspect = () => page.evaluate(() => {
    const bad = [];
    document.querySelectorAll(".node").forEach((g) => {
      const r = g.querySelector("rect").getBBox();
      g.querySelectorAll("text").forEach((t) => {
        const b = t.getBBox();
        if (b.x < r.x + 2 || b.x + b.width > r.x + r.width - 2 || b.y < r.y - 1 || b.y + b.height > r.y + r.height + 1) bad.push(`文字超出框「${t.textContent}」`);
      });
    });
    const B = [...document.querySelectorAll(".badge")].map((g) => ({ n: g.dataset.nums, ...["x", "y", "width", "height"].reduce((o, k) => ({ ...o, [k]: g.querySelector("rect").getBBox()[k] }), {}) }));
    B.forEach((a, i) => B.slice(i + 1).forEach((b) => { if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) bad.push(`编号 ${a.n} 和 ${b.n} 重叠`); }));
    document.querySelectorAll(".zone-t, .node text").forEach((t) => {
      const b = t.getBBox(), top = b.y + b.height * 0.18, bottom = b.y + b.height * 0.85;   // 去掉字上下的空白
      B.forEach((g) => {
        const l = g.x + 14, r = g.x + g.width - 14, y = g.y + 14;   // 圆角标：中线两端各是半径 14 的半圆
        if (Math.hypot(Math.max(b.x - r, 0, l - b.x - b.width), Math.max(top - y, 0, y - bottom)) < 14) bad.push(`编号 ${g.n} 压住「${t.textContent}」`);
      });
    });
    if (document.documentElement.scrollWidth > innerWidth) bad.push("页面横向溢出");
    if (view.flow !== null) {
      const st = LESSONS[view.map][view.lesson].flows[view.flow].steps[view.step];
      if (!document.querySelector(".caption h3").textContent.includes(st.label)) bad.push("步骤文字没更新");
      const shown = B.flatMap((g) => g.n.split(" ").map(Number));
      LESSONS[view.map][view.lesson].flows[view.flow].steps.slice(0, view.step + 1).forEach((x, i) => { if (x.go && !shown.includes(i + 1)) bad.push(`编号 ${i + 1} 没显示`); });
      if (st.go && !document.querySelector(".arrow.now")) bad.push("当前箭头没画出来");
      const c = document.querySelector(".ctl").getBoundingClientRect();
      if (c.bottom > innerHeight) bad.push("翻步按钮在屏幕外");
    }
    return bad;
  });
  for (const p of plan) {
    where = p.l;
    await show(`/${p.m}/${p.l}`);
    (await inspect()).forEach((b) => errors.add(`${p.l}：${b}`));
    await page.screenshot({ path: path.join(out, `${p.l}.png`) });
    for (let f = 0; f < p.flows.length; f++) {
      for (let s = 0; s < p.flows[f]; s++) {
        steps++;
        await show(`/${p.m}/${p.l}/f${f}/${s}`);
        (await inspect()).forEach((b) => errors.add(`${p.l} 流程 ${f} 第 ${s + 1} 步：${b}`));
      }
      await page.screenshot({ path: path.join(out, `${p.l}-f${f}.png`) });
    }
  }
  await page.setViewport({ width: 390, height: 844 });
  for (const p of plan) { await show(`/${p.m}/${p.l}`); if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errors.add(`${p.l}：手机宽度下横向溢出`); }
  await browser.close();
  [...errors].forEach((e) => console.error("[FAIL] " + e));
  if (errors.size) process.exit(1);
  console.log(`[PASS] 渲染检查：${plan.length} 课，${steps} 步`);
})();
