"use strict";
/* 自动走线：在 10px 网格上找一条不穿过其他元件、拐弯最少的路。底图数据里不用写任何折线坐标。 */
const CELL = 10;
const routeCache = new Map();
function routeEdge(map, a, b) {
  const key = `${map.title}|${a}|${b}`;
  if (!routeCache.has(key)) routeCache.set(key, computeRoute(map, a, b));
  return routeCache.get(key);
}
function computeRoute(map, a, b) {
  const W = map.width / CELL, H = map.height / CELL;
  const blocked = new Uint8Array(W * H);
  const each = (n, pad, fn) => {
    for (let y = Math.max(0, Math.ceil((n.y - pad) / CELL)); y <= Math.min(H - 1, Math.floor((n.y + n.h + pad) / CELL)); y++)
      for (let x = Math.max(0, Math.ceil((n.x - pad) / CELL)); x <= Math.min(W - 1, Math.floor((n.x + n.w + pad) / CELL)); x++) fn(x, y);
  };
  Object.values(map.nodes).forEach((n) => each(n, 9, (x, y) => { blocked[y * W + x] = 1; }));
  // 端口：每条边上离角 20px 以内不出线，越靠中间越优先
  const ports = (n) => {
    const r = [];
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    for (let x = Math.ceil((n.x + 20) / CELL); x * CELL <= n.x + n.w - 20; x++) {
      const c = Math.abs(x * CELL - cx) / 25;
      r.push({ x, y: Math.floor((n.y - 10) / CELL), px: x * CELL, py: n.y, d: 3, c }, { x, y: Math.ceil((n.y + n.h + 10) / CELL), px: x * CELL, py: n.y + n.h, d: 1, c });
    }
    for (let y = Math.ceil((n.y + 15) / CELL); y * CELL <= n.y + n.h - 15; y++) {
      const c = Math.abs(y * CELL - cy) / 25;
      r.push({ x: Math.floor((n.x - 10) / CELL), y, px: n.x, py: y * CELL, d: 2, c }, { x: Math.ceil((n.x + n.w + 10) / CELL), y, px: n.x + n.w, py: y * CELL, d: 0, c });
    }
    return r.filter((p) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H && !blocked[p.y * W + p.x]);
  };
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const dist = new Float64Array(W * H * 4).fill(Infinity);
  const prev = new Int32Array(W * H * 4).fill(-1);
  const startAt = new Map(), goalAt = new Map();
  const buckets = [];
  const push = (k, c) => { const q = Math.round(c * 4); (buckets[q] = buckets[q] || []).push(k); };
  ports(map.nodes[a]).forEach((p) => {
    const k = (p.y * W + p.x) * 4 + p.d;
    if (p.c < dist[k]) { dist[k] = p.c; startAt.set(k, p); push(k, p.c); }
  });
  ports(map.nodes[b]).forEach((p) => goalAt.set((p.y * W + p.x) * 4 + ((p.d + 2) % 4), p));
  let best = null, bestCost = Infinity;
  for (let q = 0; q < buckets.length; q++) {
    if (q / 4 > bestCost) break;
    const list = buckets[q];
    if (!list) continue;
    for (let li = 0; li < list.length; li++) {
      const k = list[li];
      if (Math.round(dist[k] * 4) !== q) continue;
      const g = goalAt.get(k);
      if (g && dist[k] + g.c < bestCost) { bestCost = dist[k] + g.c; best = k; }
      const d = k % 4, cell = (k - d) / 4, x = cell % W, y = (cell - x) / W;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        const nx = nd === d ? x + DX[d] : x, ny = nd === d ? y + DY[d] : y;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || blocked[ny * W + nx]) continue;
        const nk = (ny * W + nx) * 4 + nd, c = dist[k] + (nd === d ? 1 : 8);
        if (c < dist[nk]) { dist[nk] = c; prev[nk] = k; push(nk, c); }
      }
    }
  }
  if (best === null) return null;
  const pts = [];
  const g = goalAt.get(best);
  pts.push([g.px, g.py]);
  let k = best;
  for (; k !== -1; k = prev[k]) {
    const cell = (k - (k % 4)) / 4, x = cell % W;
    pts.push([x * CELL, ((cell - x) / W) * CELL]);
    if (prev[k] === -1) break;
  }
  const s = startAt.get(k);
  pts.push([s.px, s.py]);
  pts.reverse();
  const uniq = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  return uniq.filter((p, i) => {
    if (i === 0 || i === uniq.length - 1) return true;
    const [x0, y0] = uniq[i - 1], [x2, y2] = uniq[i + 1];
    return !((x0 === p[0] && p[0] === x2) || (y0 === p[1] && p[1] === y2));
  });
}
/* 沿折线走到总长的 t（0~1）处的坐标 */
function pointAt(pts, t) {
  const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = len.reduce((s, l) => s + l, 0) * t;
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i] && len[i] > 0) {
      const r = left / len[i];
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r];
    }
    left -= len[i];
  }
  return pts[pts.length - 1];
}
if (typeof module !== "undefined") module.exports = { computeRoute };
