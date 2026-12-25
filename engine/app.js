"use strict";
/* 页面：首页、课程页（左：底图 + 播放器；右：讲解）。地址形如 #/database/D04/f0/3 */
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = (tag, attrs = {}, text) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};
const ids = (s) => s.split(",").map((x) => x.trim());
const edge = (s) => s.split(">").map((x) => x.trim());
const stepNodes = (st) => (st.go ? edge(st.go) : ids(st.at));
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮";

let view = { map: null, lesson: null, flow: null, step: 0 };

function startApp(missing) {
  if (missing.length) document.body.prepend(el("div", { id: "missing", textContent: `这些文件没加载到：${missing.join("、")}` }));
  window.addEventListener("hashchange", render);
  document.addEventListener("keydown", (e) => {
    if (view.flow === null || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(view.step + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(view.step - 1); }
    if (e.key === "Escape") stopFlow();
  });
  render();
}

function parseHash() {
  const [, m, l, f, s] = location.hash.split("/");
  const info = MAP_INDEX.find((x) => x.id === m && MAPS[x.id]);
  if (!info) return { map: null, lesson: null, flow: null, step: 0 };
  const lesson = (LESSONS[m] || {})[l] ? l : info.lessons[0];
  const L = LESSONS[m][lesson];
  const flow = f && L.flows[+f.slice(1)] ? +f.slice(1) : null;
  return { map: m, lesson, flow, step: flow === null ? 0 : Math.max(0, Math.min(L.flows[flow].steps.length - 1, +s || 0)) };
}
const setHash = (v) => { location.hash = `/${v.map}/${v.lesson}${v.flow === null ? "" : `/f${v.flow}/${v.step}`}`; };
const go = (n) => {
  const len = LESSONS[view.map][view.lesson].flows[view.flow].steps.length;
  if (n >= 0 && n < len) setHash({ ...view, step: n });
};
const stopFlow = () => setHash({ ...view, flow: null });

function render() {
  const next = parseHash();
  const samePage = next.map && next.map === view.map && next.lesson === view.lesson && $("#map");
  view = next;
  if (samePage) { drawMap(); drawPlayer(); return; }
  drawTop();
  view.map ? drawLessonPage() : drawHome();
  window.scrollTo(0, 0);
}

function drawTop() {
  const nav = el("nav");
  MAP_INDEX.forEach((m) => {
    const a = el("a", { href: `#/${m.id}/${m.lessons[0]}`, textContent: m.short });
    if (m.id === view.map) a.setAttribute("aria-current", "page");
    nav.append(a);
  });
  $("#top").replaceChildren(el("a", { href: "#/", className: "brand", textContent: "IT 知识底图" }), nav);
  document.title = view.map ? `${view.lesson} ${LESSONS[view.map][view.lesson].title}` : "IT 知识底图";
}

function drawHome() {
  const cards = MAP_INDEX.map((m) => {
    const list = el("ol");
    m.lessons.forEach((id) => {
      const L = (LESSONS[m.id] || {})[id];
      if (L) list.append(el("li", {}, el("a", { href: `#/${m.id}/${id}` }, el("span", { className: "no", textContent: id }), L.title)));
    });
    return el("section", { className: "card" }, el("h2", { textContent: m.title }), el("p", { textContent: m.desc }), list);
  });
  const hw = el("section", { className: "card" }, el("h2", { textContent: "计算机硬件" }),
    el("p", { textContent: "CPU、内存、磁盘、网卡怎么配合。这张图在另一个网站，内容已经完成。" }),
    el("a", { href: "https://spark097.github.io/csapp-hardware-map/", target: "_blank", rel: "noopener", textContent: "打开硬件底图" }));
  $("#app").className = "home";
  $("#app").replaceChildren(
    el("div", { className: "intro" }, el("h1", { textContent: "先看清东西在哪，再看它怎么动" }),
      el("p", { textContent: "每张图画一个系统的内部结构。读右边的讲解，遇到播放按钮就点，左边的图会一步步演示。各张图都用同一套订单和库存的例子。" })),
    el("div", { className: "cards" }, ...cards, hw));
}

function drawLessonPage() {
  const info = MAP_INDEX.find((m) => m.id === view.map), L = LESSONS[view.map][view.lesson], map = MAPS[view.map];
  const tabs = el("nav", { className: "lessons" });
  info.lessons.forEach((id) => {
    const a = el("a", { href: `#/${view.map}/${id}` }, el("span", { className: "no", textContent: id }), LESSONS[view.map][id].title.split("：")[0]);
    if (id === view.lesson) a.setAttribute("aria-current", "page");
    tabs.append(a);
  });
  const s = svg("svg", { id: "map", viewBox: `0 0 ${map.width} ${map.height}`, role: "img", "aria-label": map.title });
  const stage = el("section", { className: "stage" }, s, el("div", { id: "player" }));
  const body = el("article", { className: "text" });
  body.innerHTML = `<h1>${L.title}</h1>` + renderMarkdown(L.body, (n) => (L.flows[n] ? L.flows[n].name : "？"));
  if (L.terms) {
    const dl = el("dl");
    Object.entries(L.terms).forEach(([k, v]) => dl.append(el("dt", { textContent: k }), el("dd", { textContent: v })));
    body.append(el("h2", { textContent: "术语" }), dl);
  }
  if (L.sources) {
    const ul = el("ul");
    L.sources.forEach(([t, u]) => ul.append(el("li", {}, el("a", { href: u, target: "_blank", rel: "noopener", textContent: t }))));
    body.append(el("h2", { textContent: "依据" }), ul);
  }
  const i = info.lessons.indexOf(view.lesson), nextId = info.lessons[i + 1];
  if (nextId) body.append(el("a", { className: "next", href: `#/${view.map}/${nextId}`, textContent: `下一课：${LESSONS[view.map][nextId].title}` }));
  body.addEventListener("click", (e) => {
    const b = e.target.closest(".play");
    if (b) setHash({ ...view, flow: +b.dataset.flow, step: 0 });
  });
  $("#app").className = "lesson";
  $("#app").replaceChildren(tabs, el("div", { className: "cols" }, stage, body));
  drawMap();
  drawPlayer();
}

const path = (pts) => "M" + pts.map((p) => p.join(" ")).join(" L");

function drawMap() {
  const map = MAPS[view.map], L = LESSONS[view.map][view.lesson], s = $("#map");
  const flow = view.flow === null ? null : L.flows[view.flow];
  const cur = flow && flow.steps[view.step];
  const lit = new Set(flow ? flow.steps.flatMap(stepNodes) : ids(L.focus));
  const now = new Set(cur ? stepNodes(cur) : []);
  const values = {};
  if (flow) flow.steps.slice(0, view.step + 1).forEach((st) => Object.assign(values, st.set || {}));
  s.replaceChildren();
  const defs = svg("defs");
  [["now", "#c2410c"], ["past", "#64748b"]].forEach(([id, c]) => {
    const m = svg("marker", { id: `arr-${id}`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
    m.append(svg("path", { d: "M0 0L10 5L0 10z", fill: c }));
    defs.append(m);
  });
  s.append(defs);
  map.zones.forEach((z) => s.append(svg("rect", { x: z.x, y: z.y, width: z.w, height: z.h, rx: 10, class: "zone" })));
  if (!flow) map.wires.forEach((w) => { const p = routeEdge(map, ...edge(w)); if (p) s.append(svg("path", { d: path(p), class: "wire" })); });

  const badges = [];
  if (flow) flow.steps.slice(0, view.step + 1).forEach((st, i) => {
    const on = i === view.step;
    if (!st.go) return;
    const pts = routeEdge(map, ...edge(st.go));
    if (!pts) return;
    s.append(svg("path", { d: path(pts), class: on ? "arrow now" : "arrow past", "marker-end": `url(#arr-${on ? "now" : "past"})` }));
    badges.push({ i, on, pts, line: edge(st.go).sort().join() });
  });
  for (const [id, n] of Object.entries(map.nodes)) {
    const g = svg("g", { "data-id": id, class: `node g-${n.group}${lit.has(id) ? "" : " dim"}${now.has(id) ? " now" : ""}` });
    const val = values[id];
    const lines = n.label.split("\n");
    const rows = lines.length + (val ? 1 : 0), top = n.y + n.h / 2 - (rows - 1) * 12 + 7;
    g.append(svg("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: 7 }));
    lines.forEach((t, i) => g.append(svg("text", { x: n.x + n.w / 2, y: top + i * 24, class: i ? "sub" : "label" }, t)));
    if (val) g.append(svg("text", { x: n.x + n.w / 2, y: top + lines.length * 24, class: "val" }, val));
    g.append(svg("title", {}, n.desc));
    s.append(g);
  }
  const titles = map.zones.map((z) => { const t = svg("text", { x: z.x + 14, y: z.y + 23, class: "zone-t" }, z.title); s.append(t); return t.getBBox(); });
  const onTitle = ([x, y]) => titles.some((b) => x > b.x - 15 && x < b.x + b.width + 15 && y > b.y - 13 && y < b.y + b.height + 13);
  // 编号圆点：沿线从中间往两头找，不压别的编号，尽量不压分区标题
  const placed = [];
  badges.sort((a, b) => b.i - a.i).forEach(({ i, on, pts, line }) => {
    const tries = [0.5, 0.36, 0.64, 0.22, 0.78, 0.12, 0.88].map((t) => pointAt(pts, t));
    const free = tries.filter((q) => placed.every((r) => Math.hypot(q[0] - r.p[0], q[1] - r.p[1]) > 30));
    const ends = [pts[0], pts[pts.length - 1]];
    const p = free.find((q) => !onTitle(q) && ends.every((e) => Math.hypot(q[0] - e[0], q[1] - e[1]) > 26));   // 离两头太近会盖住箭头
    const same = !p && placed.find((r) => r.line === line);
    if (same) same.nums.unshift(i + 1);   // 同一条线走了好几次又放不下，就并进同一个标里，例如「3 5」
    else if (p || free.length || on) placed.push({ p: p || free[0] || tries[0], line, on, nums: [i + 1] });
  });
  placed.forEach(({ p, on, nums }) => {
    const g = svg("g", { class: `badge${on ? " now" : ""}`, "data-nums": nums.join(" ") }), w = 28 + (nums.length - 1) * 18;
    g.append(svg("rect", { x: p[0] - w / 2, y: p[1] - 14, width: w, height: 28, rx: 14 }), svg("text", { x: p[0], y: p[1] + 6 }, nums.join(" ")));
    s.append(g);
  });
}

function drawPlayer() {
  const L = LESSONS[view.map][view.lesson], box = $("#player");
  if (view.flow === null) {
    const list = el("div", { className: "flows" });
    L.flows.forEach((f, i) => {
      const b = el("button", { onclick: () => setHash({ ...view, flow: i, step: 0 }) }, el("b", { textContent: `▶ ${f.name}` }), el("span", { textContent: f.hint }));
      list.append(b);
    });
    box.replaceChildren(list);
    return;
  }
  const f = L.flows[view.flow], st = f.steps[view.step], last = view.step === f.steps.length - 1;
  const strip = el("ol", { className: "strip" });
  f.steps.forEach((x, i) => {
    const b = el("button", { textContent: `${CIRCLED[i]} ${x.label}`, onclick: () => go(i) });
    if (i === view.step) b.setAttribute("aria-current", "step");
    if (i > view.step) b.className = "later";
    strip.append(el("li", {}, b));
  });
  const mode = st.label.startsWith("修：") ? "fix" : "";
  box.replaceChildren(
    el("div", { className: `caption ${mode}` }, el("h3", { textContent: `${CIRCLED[view.step]} ${st.label}` }), el("p", { textContent: st.text })),
    el("div", { className: "ctl" },
      el("button", { textContent: "← 上一步", disabled: view.step === 0, onclick: () => go(view.step - 1) }),
      last ? el("button", { className: "pri", textContent: "从头再看", onclick: () => go(0) })
           : el("button", { className: "pri", textContent: "下一步 →", onclick: () => go(view.step + 1) }),
      el("span", { textContent: `${f.name}　${view.step + 1} / ${f.steps.length}` }),
      el("button", { textContent: "退出", onclick: stopFlow })),
    strip);
}
