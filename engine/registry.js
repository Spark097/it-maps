"use strict";
/* 数据登记处：maps/ 下的文件只调用这三个函数，不碰渲染代码。 */
const MAPS = {};        // 图 id -> 底图数据
const LESSONS = {};     // 图 id -> { 课 id -> 课 }
let MAP_INDEX = [];

function defineMap(id, data) { MAPS[id] = data; }
function defineLesson(mapId, id, data) { (LESSONS[mapId] = LESSONS[mapId] || {})[id] = { id, ...data }; }

/* 按目录顺序插入 <script>。不用 fetch，所以双击 index.html 也能打开。 */
function defineIndex(list) {
  MAP_INDEX = list;
  const files = list.flatMap((m) => ["base", ...m.lessons].map((f) => `maps/${m.id}/${f}.js`));
  let left = files.length;
  const missing = [];
  const done = () => { if (--left === 0) startApp(missing); };
  files.forEach((src) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = done;
    s.onerror = () => { missing.push(src); done(); };
    document.body.appendChild(s);
  });
}
