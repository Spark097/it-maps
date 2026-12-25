"use strict";
/* 够用的 Markdown：标题、段落、列表、表格、引用、~~~ 代码、**粗体**、[文字](https://…)、[[flow:N]]、想一想 */
function renderMarkdown(src, flowName) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const lines = src.replace(/\r/g, "").split("\n");
  const out = [];
  let i = 0;
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("~~~")) {
      const buf = [];
      for (i++; i < lines.length && !lines[i].startsWith("~~~"); i++) buf.push(lines[i]);
      i++;
      out.push(`<pre>${esc(buf.join("\n"))}</pre>`);
      continue;
    }
    const f = l.match(/^\[\[flow:(\d+)\]\]$/);
    if (f) { out.push(`<button class="play" data-flow="${f[1]}">▶ 在图上播放：${esc(flowName(+f[1]))}</button>`); i++; continue; }
    const h = l.match(/^(#{2,3}) (.+)$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (l.startsWith("**想一想：**")) {
      const q = inline(l);
      i++;
      while (i < lines.length && !lines[i].trim()) i++;
      const buf = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) buf.push(lines[i].replace(/^>\s?/, ""));
      out.push(`<details class="quiz"><summary>${q}</summary><p>${inline(buf.join(""))}</p></details>`);
      continue;
    }
    if (l.startsWith("|")) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith("|"); i++) rows.push(cells(lines[i]));
      const [head, , ...body] = rows;
      out.push(`<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${
        body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const isList = /^(- |\d+\. )/;
    if (isList.test(l)) {
      const tag = l.startsWith("- ") ? "ul" : "ol";
      const items = [];
      for (; i < lines.length && isList.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(isList, ""))}</li>`);
      out.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    if (l.startsWith(">")) {
      const buf = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) buf.push(lines[i].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(buf.join(""))}</blockquote>`);
      continue;
    }
    const buf = [];
    for (; i < lines.length && lines[i].trim() && !/^(~~~|\||>|#|- |\d+\. |\[\[flow)/.test(lines[i]); i++) buf.push(lines[i]);
    if (!buf.length) { buf.push(l); i++; }
    out.push(`<p>${inline(buf.join(""))}</p>`);
  }
  return out.join("\n");
}
