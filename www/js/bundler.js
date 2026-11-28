/* =========================================================================
   DUOCRAFT 2.0 — СТАРТОВЫЕ ПРОЕКТЫ И УМНЫЙ СБОРЩИК HTML + ВСЕ МЕДИА (IDB)
   ========================================================================= */
(function () {
  const DC = window.DC;

  // =========================================================================
  // 1. ГЕНЕРАТОР КАРТИНКИ КОТИКА И СТАРТОВЫЕ ПРОЕКТЫ (АНТОН / КРИСТИНА)
  // =========================================================================
  DC.generateCuteCatPng = function () {
    try {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 320;
      const ctx = c.getContext("2d");

      const bg = ctx.createLinearGradient(0, 0, 320, 320);
      bg.addColorStop(0, "#ffe4f2");
      bg.addColorStop(1, "#ead8ff");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 320, 320);

      // Декоративные кружки
      ctx.fillStyle = "rgba(232, 93, 158, 0.2)";
      [
        [56, 62, 16],
        [268, 76, 14],
        [254, 258, 18],
        [58, 252, 12]
      ].forEach(([x, y, r]) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Ушки
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#5c3157";
      ctx.lineWidth = 6;
      ctx.lineJoin = "round";

      ctx.beginPath();
      ctx.moveTo(82, 132);
      ctx.lineTo(72, 60);
      ctx.lineTo(132, 98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(238, 132);
      ctx.lineTo(248, 60);
      ctx.lineTo(188, 98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Внутренние розовые ушки
      ctx.fillStyle = "#ffb0d4";
      ctx.beginPath();
      ctx.moveTo(88, 118);
      ctx.lineTo(84, 78);
      ctx.lineTo(118, 100);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(232, 118);
      ctx.lineTo(236, 78);
      ctx.lineTo(202, 100);
      ctx.closePath();
      ctx.fill();

      // Голова
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(160, 174, 96, 82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Румянец
      ctx.fillStyle = "rgba(255, 138, 190, 0.55)";
      ctx.beginPath();
      ctx.ellipse(104, 188, 18, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(216, 188, 18, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Глазки и блики
      ctx.fillStyle = "#3e1d3b";
      ctx.beginPath();
      ctx.arc(124, 164, 12, 0, Math.PI * 2);
      ctx.arc(196, 164, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(120, 160, 4.5, 0, Math.PI * 2);
      ctx.arc(192, 160, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Носик
      ctx.fillStyle = "#ff78b4";
      ctx.beginPath();
      ctx.moveTo(153, 180);
      ctx.lineTo(167, 180);
      ctx.lineTo(160, 188);
      ctx.closePath();
      ctx.fill();

      // Ротик
      ctx.strokeStyle = "#5c3157";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(144, 195);
      ctx.quadraticCurveTo(152, 204, 160, 194);
      ctx.quadraticCurveTo(168, 204, 176, 195);
      ctx.stroke();

      // Усики
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(54, 172);
      ctx.lineTo(88, 176);
      ctx.moveTo(52, 192);
      ctx.lineTo(86, 190);
      ctx.moveTo(266, 172);
      ctx.lineTo(232, 176);
      ctx.moveTo(268, 192);
      ctx.lineTo(234, 190);
      ctx.stroke();

      return c.toDataURL("image/png");
    } catch (e) {
      return "";
    }
  };

  DC.createStarterProject = function (role) {
    if (role === "kristina") {
      return {
        id: "starter_kristina_cat",
        name: "Котик Мурчик",
        updatedAt: Date.now(),
        files: [
          { path: "css", kind: "folder", content: "", order: 0 },
          { path: "js", kind: "folder", content: "", order: 1 },
          { path: "img", kind: "folder", content: "", order: 2 },
          {
            path: "index.html",
            kind: "file",
            order: 0,
            content: `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Котик Мурчик</title>
  <link rel="stylesheet" href="css/style.css" />
</head>
<body>
  <div class="card">
    <div class="tag">🐾 Дизайн Кристины</div>
    <img src="img/cat.png" alt="Котик Мурчик" class="cat-img" id="catImg" />
    <h1>Котик Мурчик</h1>
    <p id="mood">Нажми на меня, чтобы я помурчал 💕</p>
    <button id="petBtn">Погладить за ушком 🐾</button>
    <div class="score">Поглаживаний: <span id="petCount">0</span></div>
  </div>
  <script src="js/app.js"></` + `script>
</body>
</html>`
          },
          {
            path: "css/style.css",
            kind: "file",
            order: 0,
            content: `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: linear-gradient(145deg, #ffe7f3, #f3e6ff);
  color: #3d1f3a;
}
.card {
  width: 100%;
  max-width: 310px;
  background: #fff;
  border-radius: 28px;
  padding: 24px 20px;
  text-align: center;
  border: 2px solid #f7d2e7;
  box-shadow: 0 18px 42px rgba(218, 102, 162, 0.22);
}
.tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  color: #d64b91;
  background: #fff0f7;
  padding: 5px 12px;
  border-radius: 999px;
  margin-bottom: 14px;
}
.cat-img {
  width: 146px;
  height: 146px;
  border-radius: 24px;
  object-fit: cover;
  display: block;
  margin: 0 auto 14px;
  cursor: pointer;
  transition: transform 0.2s ease;
}
.cat-img.happy { transform: scale(1.09) rotate(-3deg); }
h1 { font-size: 20px; margin-bottom: 6px; }
p { font-size: 13px; color: #8c6186; margin-bottom: 18px; min-height: 36px; }
button {
  width: 100%;
  padding: 13px 16px;
  border: none;
  border-radius: 16px;
  background: linear-gradient(135deg, #ff79b5, #c084fc);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 8px 20px rgba(232, 93, 158, 0.35);
  transition: transform 0.14s ease;
}
button:active { transform: scale(0.96); }
.score { margin-top: 14px; font-size: 12.5px; color: #8c6186; font-weight: 600; }`
          },
          {
            path: "js/app.js",
            kind: "file",
            order: 0,
            content: `const lines = [
  "Мур-мур-мур! Как приятно 🐾",
  "Ещё погладь, пожалуйста! ✨",
  "Ты самый лучший человечек 💖",
  "Урчу как маленький трактор 🐱",
  "Обнимашки отправлены 🌸"
];
let n = 0;
const catImg = document.getElementById("catImg");
const petBtn = document.getElementById("petBtn");
const mood = document.getElementById("mood");
const petCount = document.getElementById("petCount");

function doPet() {
  n++;
  petCount.textContent = n;
  mood.textContent = lines[n % lines.length];
  catImg.classList.add("happy");
  setTimeout(() => catImg.classList.remove("happy"), 240);
}
petBtn.addEventListener("click", doPet);
catImg.addEventListener("click", doPet);`
          },
          {
            path: "img/cat.png",
            kind: "image",
            order: 0,
            content: DC.generateCuteCatPng()
          }
        ]
      };
    }

    // Стартовый проект Антона: Неоновый интерактивный Beat Pad
    return {
      id: "starter_anton_neonpad",
      name: "Неон Бит-Пад",
      updatedAt: Date.now(),
      files: [
        { path: "css", kind: "folder", content: "", order: 0 },
        { path: "js", kind: "folder", content: "", order: 1 },
        {
          path: "index.html",
          kind: "file",
          order: 0,
          content: `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Неон Бит-Пад</title>
  <link rel="stylesheet" href="css/style.css" />
</head>
<body>
  <div class="panel">
    <div class="badge">⚡ Проект Антона</div>
    <h1>Neon Beat Pad</h1>
    <p class="sub" id="status">Нажимай на неоновые пэды!</p>
    <div class="grid" id="padGrid"></div>
    <div class="bar">
      <span>Нажатий: <b id="hits">0</b></span>
      <button id="comboBtn">Авто-ритм ▶</button>
    </div>
  </div>
  <script src="js/app.js"></` + `script>
</body>
</html>`
        },
        {
          path: "css/style.css",
          kind: "file",
          order: 0,
          content: `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: radial-gradient(circle at top, #1d1848, #08080e 72%);
  color: #f4f5fa;
}
.panel {
  width: 100%;
  max-width: 315px;
  background: rgba(18, 18, 28, 0.92);
  border: 1.5px solid rgba(124, 92, 255, 0.45);
  border-radius: 26px;
  padding: 20px;
  text-align: center;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
}
.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  color: #b8a5ff;
  background: rgba(124, 92, 255, 0.18);
  padding: 4px 12px;
  border-radius: 999px;
  margin-bottom: 10px;
}
h1 { font-size: 20px; margin-bottom: 4px; }
.sub { font-size: 12px; color: #9598b3; margin-bottom: 16px; }
.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}
.pad {
  aspect-ratio: 1;
  border: 1.5px solid rgba(255,255,255,0.12);
  border-radius: 16px;
  background: #141421;
  color: #fff;
  font-weight: 700;
  font-size: 13px;
  cursor: pointer;
  transition: transform 0.1s ease, box-shadow 0.12s ease;
}
.pad.lit {
  transform: scale(0.93);
  border-color: #fff;
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #a1a5c2;
}
#comboBtn {
  border: none;
  border-radius: 12px;
  padding: 8px 14px;
  background: linear-gradient(135deg, #7c5cff, #ec4899);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}`
        },
        {
          path: "js/app.js",
          kind: "file",
          order: 0,
          content: `const pads = [
  { label: "DO", freq: 261.6, color: "#ff5e9c" },
  { label: "RE", freq: 293.7, color: "#ff9966" },
  { label: "MI", freq: 329.6, color: "#ffe066" },
  { label: "FA", freq: 349.2, color: "#4cd97b" },
  { label: "SOL", freq: 392.0, color: "#38bdf8" },
  { label: "LA", freq: 440.0, color: "#818cf8" },
  { label: "SI", freq: 493.9, color: "#c084fc" },
  { label: "HI", freq: 523.3, color: "#f472b6" },
  { label: "⚡", freq: 659.3, color: "#22d3ee" }
];
let audioCtx = null;
let hits = 0;
let autoTimer = null;
const grid = document.getElementById("padGrid");
const hitsEl = document.getElementById("hits");
const statusEl = document.getElementById("status");
const comboBtn = document.getElementById("comboBtn");

function playTone(freq) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.16, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.26);
  } catch (e) {}
}

const padEls = pads.map((p) => {
  const b = document.createElement("button");
  b.className = "pad";
  b.textContent = p.label;
  b.style.color = p.color;
  b.onclick = () => trigger(b, p);
  grid.appendChild(b);
  return { el: b, pad: p };
});

function trigger(el, p) {
  hits++;
  hitsEl.textContent = hits;
  statusEl.textContent = "Нота " + p.label + " • вайб на максимуме ✨";
  el.classList.add("lit");
  el.style.background = p.color;
  el.style.color = "#08080e";
  el.style.boxShadow = "0 0 22px " + p.color;
  playTone(p.freq);
  setTimeout(() => {
    el.classList.remove("lit");
    el.style.background = "#141421";
    el.style.color = p.color;
    el.style.boxShadow = "none";
  }, 190);
}

comboBtn.onclick = () => {
  if (autoTimer) {
    clearInterval(autoTimer);
    autoTimer = null;
    comboBtn.textContent = "Авто-ритм ▶";
    return;
  }
  comboBtn.textContent = "Стоп ■";
  const seq = [0, 2, 4, 7, 4, 5, 3, 8];
  let step = 0;
  autoTimer = setInterval(() => {
    const item = padEls[seq[step % seq.length]];
    trigger(item.el, item.pad);
    step++;
  }, 240);
};`
        }
      ]
    };
  };

  // =========================================================================
  // 2. ПЕРЕХВАТЧИК ОШИБОК (ZERO WHITE-SCREEN GUARD)
  // =========================================================================
  const RUNTIME_ERROR_GUARD = `<script>
(function(){
  function showErr(msg){
    var b = document.getElementById("__dc_err_bar");
    if(!b){
      b = document.createElement("div");
      b.id = "__dc_err_bar";
      b.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:999999;background:#2b1218;color:#fecdd3;border:1px solid #f43f5e;border-radius:12px;padding:10px 12px;font:12px/1.4 monospace;box-shadow:0 8px 24px rgba(0,0,0,.45);word-break:break-word;";
      (document.body || document.documentElement).appendChild(b);
    }
    b.textContent = "Ошибка в коде: " + msg;
  }
  window.addEventListener("error", function(e){ showErr(e.message || "Неизвестная ошибка"); });
  window.addEventListener("unhandledrejection", function(e){ showErr((e.reason && e.reason.message) || String(e.reason)); });
})();
</` + `script>`;

  // =========================================================================
  // 3. ЯДРО СБОРКИ ПРОЕКТА В 1 HTML (С ПОДДЕРЖКОЙ ВСЕХ ТИПОВ МЕДИА И JSON)
  // =========================================================================
  function compileWithAssetMap(project, assetUrlMap) {
    const files = (project && Array.isArray(project.files)) ? project.files : [];
    const title = (project && project.name) ? project.name : "DuoCraft App";

    const exactMap = new Map();
    const baseMap = new Map();
    const cssFiles = [];
    const jsFiles = [];
    const assetEntries = []; // { path, url, kind }

    files.forEach((f) => {
      if (!f || f.kind === "folder") return;
      const norm = DC.normalizePath(f.path);
      const low = norm.toLowerCase();
      exactMap.set(low, f);

      const base = low.split("/").pop();
      if (base && !baseMap.has(base)) baseMap.set(base, f);

      // Если есть подставленный URL (blob: или data:) для медиа/шрифтов/бинарников/JSON
      const resolvedUrl = assetUrlMap.get(low) || (f.kind === "image" && f.content ? f.content : "");
      if (resolvedUrl) {
        assetEntries.push({ path: norm, url: resolvedUrl, kind: f.kind });
      }

      if (f.kind === "file") {
        if (low.endsWith(".css")) cssFiles.push(f);
        else if (low.endsWith(".js")) jsFiles.push(f);
      }
    });

    const findFile = (rawRef) => {
      if (!rawRef) return null;
      const clean = String(rawRef).split("?")[0].split("#")[0].trim();
      if (/^(https?:|data:|blob:|\/\/)/i.test(clean)) return null;
      const norm = DC.normalizePath(clean.replace(/^(\.\.\/)+/, "")).toLowerCase();
      return exactMap.get(norm) || baseMap.get(norm.split("/").pop()) || null;
    };

    // Заменяет ссылки на любые ассеты (img, audio, video, font, json, binary) в HTML / CSS / JS
    const replaceAssetsInText = (text) => {
      if (!text || !assetEntries.length) return text;
      let out = text;
      const sorted = [...assetEntries].sort((a, b) => b.path.length - a.path.length);

      sorted.forEach((asset) => {
        if (!asset.url) return;
        const norm = asset.path;
        const base = norm.split("/").pop();
        const variants = new Set([norm, "./" + norm, "/" + norm]);
        if (base && base !== norm) {
          variants.add(base);
          variants.add("./" + base);
          variants.add("/" + base);
        }

        variants.forEach((variant) => {
          const escaped = DC.escapeRegExp(variant);
          // Внутри кавычек "...", '...', `...`
          const reQuoted = new RegExp(`(["'\`])(${escaped})\\1`, "gi");
          out = out.replace(reQuoted, (m, q) => `${q}${asset.url}${q}`);
          // Внутри CSS url(...)
          const reUrl = new RegExp(`url\\(\\s*(['"]?)${escaped}\\1\\s*\\)`, "gi");
          out = out.replace(reUrl, `url("${asset.url}")`);
        });
      });

      return out;
    };

    // Ищем index.html или любой .html файл
    let htmlFile = exactMap.get("index.html");
    if (!htmlFile) {
      htmlFile = files.find(
        (f) => f && f.kind === "file" && DC.normalizePath(f.path).toLowerCase().endsWith(".html")
      );
    }

    let html = (htmlFile && typeof htmlFile.content === "string") ? htmlFile.content.trim() : "";

    // Если HTML пустой — показываем аккуратную галерею всех загруженных ресурсов проекта
    if (!html) {
      const mediaCards = assetEntries.map((a) => {
        if (a.kind === "image") {
          return `<figure style="margin:0;background:#1a1a25;padding:8px;border-radius:16px;border:1px solid #2b2b3d;"><img src="${a.url}" alt="${DC.escapeHtml(a.path)}" style="width:100%;height:140px;object-fit:cover;border-radius:10px;display:block;" /><figcaption style="font-size:11px;color:#9da2b8;margin-top:6px;text-align:center;word-break:break-all;">${DC.escapeHtml(a.path)}</figcaption></figure>`;
        }
        if (a.kind === "audio") {
          return `<div style="background:#1a1a25;padding:12px;border-radius:16px;border:1px solid #2b2b3d;"><div style="font-size:12px;margin-bottom:8px;word-break:break-all;">🎵 ${DC.escapeHtml(a.path)}</div><audio src="${a.url}" controls style="width:100%;"></audio></div>`;
        }
        if (a.kind === "video") {
          return `<div style="background:#1a1a25;padding:10px;border-radius:16px;border:1px solid #2b2b3d;"><video src="${a.url}" controls playsinline style="width:100%;max-height:180px;border-radius:10px;background:#000;"></video><div style="font-size:11px;color:#9da2b8;margin-top:6px;word-break:break-all;">🎬 ${DC.escapeHtml(a.path)}</div></div>`;
        }
        return "";
      }).filter(Boolean).join("");

      const fallbackBody = mediaCards
        ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;width:100%;margin-top:16px;">${mediaCards}</div>`
        : `<p style="font-size:13px;color:#9da2b8;margin-top:8px;">Добавьте код в <code>index.html</code> или перетащите медиафайлы в левую панель.</p>`;

      html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${DC.escapeHtml(title)}</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#0f0f17;color:#f4f5fa;box-sizing:border-box;">
  <div style="width:100%;max-width:440px;text-align:center;">
    <h1 style="margin:0;font-size:20px;">${DC.escapeHtml(title)}</h1>
    ${fallbackBody}
  </div>
</body>
</html>`;
    }

    // Если вставили фрагмент HTML без <html>
    if (!/<html[\s>]/i.test(html)) {
      html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${DC.escapeHtml(title)}</title>
</head>
<body>
${html}
</body>
</html>`;
    }

    const inlinedCssPaths = new Set();
    const inlinedJsPaths = new Set();

    // 1. Инлайним <link href="...css">
    html = html.replace(/<link\b[^>]*>/gi, (tag) => {
      const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
      const isCss =
        /rel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(tag) ||
        (hrefMatch && hrefMatch[1].toLowerCase().endsWith(".css"));
      if (!hrefMatch || !isCss) return tag;
      const found = findFile(hrefMatch[1]);
      if (found && found.kind === "file") {
        inlinedCssPaths.add(DC.normalizePath(found.path).toLowerCase());
        return `<style data-file="${DC.escapeHtml(found.path)}">\n${replaceAssetsInText(found.content || "")}\n</style>`;
      }
      return tag;
    });

    // 2. Инлайним <script src="...js"></script>
    html = html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, before, srcVal) => {
      const found = findFile(srcVal);
      if (found && found.kind === "file") {
        inlinedJsPaths.add(DC.normalizePath(found.path).toLowerCase());
        const safeJs = replaceAssetsInText(found.content || "").replace(/<\/script>/gi, "<\\/script>");
        return `<script data-file="${DC.escapeHtml(found.path)}">\n${safeJs}\n</` + `script>`;
      }
      return tag;
    });

    // 3. Автоматически добавляем не подключённые явно CSS
    const extraCss = cssFiles
      .filter((f) => !inlinedCssPaths.has(DC.normalizePath(f.path).toLowerCase()))
      .map((f) => `<style data-auto-css="${DC.escapeHtml(f.path)}">\n${replaceAssetsInText(f.content || "")}\n</style>`)
      .join("\n");

    // 4. Автоматически добавляем не подключённые явно JS
    const extraJs = jsFiles
      .filter((f) => !inlinedJsPaths.has(DC.normalizePath(f.path).toLowerCase()))
      .map((f) => {
        const safeJs = replaceAssetsInText(f.content || "").replace(/<\/script>/gi, "<\\/script>");
        return `<script data-auto-js="${DC.escapeHtml(f.path)}">\n${safeJs}\n</` + `script>`;
      })
      .join("\n");

    // 5. Проверяем viewport meta
    const viewportTag = /name\s*=\s*["']viewport["']/i.test(html)
      ? ""
      : `<meta name="viewport" content="width=device-width, initial-scale=1.0" />`;

    const headInject = [viewportTag, RUNTIME_ERROR_GUARD, extraCss].filter(Boolean).join("\n");

    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${headInject}\n</head>`);
    } else if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${headInject}`);
    } else {
      html = html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${headInject}</head>`);
    }

    if (extraJs) {
      if (/<\/body>/i.test(html)) {
        html = html.replace(/<\/body>/i, `${extraJs}\n</body>`);
      } else {
        html += `\n${extraJs}`;
      }
    }

    // 6. Финальный проход подстановки всех путей ассетов
    html = replaceAssetsInText(html);

    return html;
  }

  // Синхронный сборщик (использует встроенные dataURL-картинки, подходит для Firestore-снапшотов)
  DC.bundleProjectToHTML = function (project) {
    const assetMap = new Map();
    const files = (project && Array.isArray(project.files)) ? project.files : [];
    files.forEach((f) => {
      if (!f || f.kind === "folder") return;
      const low = DC.normalizePath(f.path).toLowerCase();
      if (f.kind === "image" && f.content) {
        assetMap.set(low, f.content);
      }
    });
    return compileWithAssetMap(project, assetMap);
  };

  // Асинхронный сборщик: подтягивает аудио/видео/фото/шрифты/JSON из IndexedDB
  // mode: "blob" (быстрый ObjectURL для живого превью) | "dataurl" (автономный 1 файл HTML)
  DC.bundleProjectToHTMLAsync = async function (project, { mode = "blob" } = {}) {
    const assetMap = new Map();
    const files = (project && Array.isArray(project.files)) ? project.files : [];

    for (const f of files) {
      if (!f || f.kind === "folder") continue;
      const low = DC.normalizePath(f.path).toLowerCase();

      if (f.storage === "idb" && f.assetId) {
        const url = mode === "dataurl"
          ? await DC.idb.getDataUrl(f.assetId)
          : await DC.idb.getObjectUrl(f.assetId);
        if (url) assetMap.set(low, url);
      } else if (f.kind === "image" && f.content) {
        assetMap.set(low, f.content);
      } else if (f.kind === "file" && low.endsWith(".json") && typeof f.content === "string") {
        // Чтобы fetch("data.json") работал даже внутри srcdoc iframe и 1-файлового HTML
        const jsonUrl = "data:application/json;charset=utf-8," + encodeURIComponent(f.content);
        assetMap.set(low, jsonUrl);
      }
    }

    return compileWithAssetMap(project, assetMap);
  };
})();