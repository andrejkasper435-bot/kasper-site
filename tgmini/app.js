/* Карточка в Telegram — приложение. Светлый стиль, собственные шаблоны.
   Всё рисуется локально на canvas, без внешних API. */
(function () {
  "use strict";

  var API = (window.TG_PAY && window.TG_PAY.api) || "https://kartograf-pay.spru.run";
  var W = 900, H = 1200;

  var PALETTES = [
    { id: "cream",  name: "Кремовая", bg: "#FDF7EE", panel: "#FFFFFF", accent: "#1B9AAA", accentDark: "#12767F", text: "#2A2118", sub: "#6B5C4B" },
    { id: "coral",  name: "Коралловая", bg: "#FFF4EE", panel: "#FFFFFF", accent: "#FF6B4A", accentDark: "#D9492A", text: "#2B1A14", sub: "#7A5A4E" },
    { id: "mint",   name: "Мятная", bg: "#F0FAF7", panel: "#FFFFFF", accent: "#0FB894", accentDark: "#0A8D73", text: "#10241F", sub: "#4E6B63" },
    { id: "sand",   name: "Песочная", bg: "#FAF4E9", panel: "#FFFFFF", accent: "#C98A2B", accentDark: "#9A681A", text: "#2E2617", sub: "#75674F" }
  ];

  var TEMPLATES = [
    { id: "polka",  name: "Полка",  desc: "Шапка, фото, буллеты" },
    { id: "plashka", name: "Плашка", desc: "Акцентная плашка и фото" },
    { id: "krug",   name: "Круг скидки", desc: "Круглый бейдж и сетка" }
  ];

  var state = {
    tpl: "polka", pal: "cream", title: "", subtitle: "", bullets: "", badge: "", photo: ""
  };

  var image = null;
  var license = null;   // {plan, until, cards}
  var email = "";

  function $(id) { return document.getElementById(id); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pal() {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === state.pal) return PALETTES[i];
    return PALETTES[0];
  }
  function tpl() {
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === state.tpl) return TEMPLATES[i];
    return TEMPLATES[0];
  }
  function bulletList() {
    return String(state.bullets || "").split("\n").map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length; }).slice(0, 4);
  }

  /* ---------- хранение ---------- */
  function save() {
    try {
      localStorage.setItem("tgmini.state", JSON.stringify(state));
    } catch (e) { /* приватный режим */ }
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem("tgmini.state") || "null");
      if (s && typeof s === "object") {
        Object.keys(state).forEach(function (k) { if (typeof s[k] === "string") state[k] = s[k]; });
      }
    } catch (e) { /* ignore */ }
  }
  function loadPhoto() {
    if (!state.photo) return;
    var img = new Image();
    img.onload = function () { image = img; render(); };
    img.onerror = function () { state.photo = ""; save(); render(); };
    img.src = state.photo;
  }

  /* ---------- месячный счётчик карточек ---------- */
  function monthKey() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2);
  }
  function usedCount() {
    try {
      var raw = JSON.parse(localStorage.getItem("tgmini.usage") || "{}");
      if (raw.month !== monthKey()) return 0;
      return raw.count || 0;
    } catch (e) { return 0; }
  }
  function countExport() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem("tgmini.usage") || "{}"); } catch (e) { raw = {}; }
    if (raw.month !== monthKey()) raw = { month: monthKey(), count: 0 };
    raw.count = (raw.count || 0) + 1;
    try { localStorage.setItem("tgmini.usage", JSON.stringify(raw)); } catch (e) { }
    return raw.count;
  }
  function cardLimit() {
    if (!license || !license.cards) return 0;
    return license.cards;
  }
  function limitReached() {
    var lim = cardLimit();
    if (!lim) return true;
    return usedCount() >= lim;
  }

  /* ---------- геометрия и текст ---------- */
  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function font(c, weight, size) {
    c.font = weight + " " + size + "px Manrope, 'Segoe UI', Roboto, Arial, sans-serif";
  }
  function wrap(c, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [], line = "";
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + " " + words[i] : words[i];
      if (c.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  function fitFont(c, text, maxWidth, sizes, maxLines, lhFactor) {
    var s = sizes.slice();
    for (var i = 0; i < s.length; i++) {
      font(c, 800, s[i]);
      var lines = wrap(c, text, maxWidth);
      if (!maxLines || lines.length <= maxLines) return { size: s[i], lines: lines, lh: s[i] * (lhFactor || 1.2) };
    }
    var last = s[s.length - 1];
    font(c, 800, last);
    return { size: last, lines: wrap(c, text, maxWidth), lh: last * (lhFactor || 1.2) };
  }
  function drawLines(c, lines, x, y, lh, align) {
    c.textAlign = align || "left";
    for (var i = 0; i < lines.length; i++) c.fillText(lines[i], x, y + i * lh);
    return y + lines.length * lh;
  }
  function fitPhoto(c, img, x, y, w, h, mode) {
    if (!img) {
      c.fillStyle = "#EFE6D8"; c.fillRect(x, y, w, h);
      c.fillStyle = "#9A8B79";
      font(c, 600, 26); c.textAlign = "center";
      c.fillText("Добавьте фото товара", x + w / 2, y + h / 2);
      c.textAlign = "left";
      return;
    }
    var ir = img.width / img.height, r = w / h, sw, sh, sx, sy;
    if ((mode || "cover") === "cover") {
      if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
      else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) / 2; }
    } else { sw = img.width; sh = img.height; sx = 0; sy = 0; }
    c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  function bulletsBlock(c, list, x, y, w, opts) {
    opts = opts || {};
    var maxBottom = opts.maxBottom || H - 40;
    var size = opts.size || 30;
    while (size >= 16) {
      var lh = size * 1.42, need = 0;
      font(c, 600, size);
      list.forEach(function (b) { need += wrap(c, b, w - size * 1.5).length * lh + size * 0.4; });
      if (y + need <= maxBottom) break;
      size -= 2;
    }
    var lh2 = size * 1.42;
    font(c, 600, size);
    var cy = y;
    list.forEach(function (b) {
      c.beginPath();
      c.arc(x + size * 0.42, cy - size * 0.3, size * 0.2, 0, Math.PI * 2);
      c.fillStyle = opts.dot || "#1B9AAA"; c.fill();
      c.fillStyle = opts.color || "#2A2118"; c.textAlign = "left";
      var lines = wrap(c, b, w - size * 1.5);
      for (var i = 0; i < lines.length; i++) c.fillText(lines[i], x + size * 1.05, cy + i * lh2);
      cy += lines.length * lh2 + size * 0.4;
    });
    return cy;
  }
  function chip(c, text, x, y, bg, fg, size) {
    size = size || 26;
    font(c, 800, size);
    var w = c.measureText(text).width + 48, h = Math.round(size * 1.95);
    c.fillStyle = bg; roundRect(c, x, y, w, h, h / 2); c.fill();
    c.fillStyle = fg; c.textAlign = "left";
    c.fillText(text, x + 24, y + h - Math.round(size * 0.62));
    return w;
  }

  /* ---------- шаблоны ---------- */
  var DRAW = {
    /* Полка: светлый фон, белая карточка с фото, шапка слева */
    polka: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      var pad = 56, maxW = W - pad * 2;
      var bl = bulletList();

      /* верхняя плашка */
      c.fillStyle = p.panel;
      roundRect(c, pad, pad, W - pad * 2, 250, 32); c.fill();
      c.fillStyle = p.accent;
      roundRect(c, pad, pad, 14, 250, 7); c.fill();

      var badge = state.badge.trim();
      var y = pad + 44;
      if (badge) { chip(c, badge, pad + 44, y, p.accent, "#ffffff", 26); y += 78; }

      var t = fitFont(c, state.title || "Заголовок товара", maxW - 88, [58, 52, 46, 40], 3, 1.16);
      c.fillStyle = p.text;
      font(c, 800, t.size);
      y = drawLines(c, t.lines, pad + 44, y + t.size * 0.9, t.lh) + 10;

      font(c, 500, 28);
      c.fillStyle = p.sub;
      var subLines = wrap(c, state.subtitle, maxW - 88);
      drawLines(c, subLines, pad + 44, y + 26, 36);

      /* фото */
      var fy = pad + 286, fh = H - fy - (bl.length ? 60 + bl.length * 52 : 40) - pad;
      c.fillStyle = p.panel;
      roundRect(c, pad, fy, W - pad * 2, fh, 32); c.fill();
      c.save();
      roundRect(c, pad + 22, fy + 22, W - pad * 2 - 44, fh - 44, 22); c.clip();
      fitPhoto(c, image, pad + 22, fy + 22, W - pad * 2 - 44, fh - 44, "cover");
      c.restore();

      if (bl.length) {
        bulletsBlock(c, bl, pad + 12, fy + fh + 42, W - pad * 2 - 24,
          { size: 30, color: p.text, dot: p.accent, maxBottom: H - 30 });
      }
    },

    /* Плашка: крупный цветной блок сверху с фото внутри */
    splashka: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      var pad = 56, maxW = W - pad * 2;
      var bl = bulletList();

      c.fillStyle = p.accent;
      roundRect(c, pad, pad, W - pad * 2, 470, 36); c.fill();

      var badge = state.badge.trim();
      var y = pad + 46;
      if (badge) { chip(c, badge, pad + 40, y, "#ffffff", p.accentDark, 28); y += 84; }

      var t = fitFont(c, state.title || "Заголовок товара", maxW - 80, [60, 54, 48, 42], 3, 1.14);
      c.fillStyle = "#ffffff";
      font(c, 800, t.size);
      y = drawLines(c, t.lines, pad + 40, y + t.size * 0.9, t.lh) + 8;

      font(c, 500, 28);
      c.fillStyle = "rgba(255,255,255,0.92)";
      var subLines = wrap(c, state.subtitle, maxW - 80);
      y = drawLines(c, subLines, pad + 40, y + 26, 36);

      /* фото-карточка, наезжающая на плашку */
      var fx = pad + 40, fw = W - pad * 2 - 80;
      var fy = pad + 300, fh = 420;
      c.fillStyle = p.panel;
      roundRect(c, fx - 20, fy - 20, fw + 40, fh + 40, 34); c.fill();
      c.save();
      roundRect(c, fx, fy, fw, fh, 22); c.clip();
      fitPhoto(c, image, fx, fy, fw, fh, "contain");
      c.restore();

      if (bl.length) {
        bulletsBlock(c, bl, pad + 14, fy + fh + 66, W - pad * 2 - 28,
          { size: 30, color: p.text, dot: p.accentDark, maxBottom: H - 30 });
      }
    },

    /* Круг скидки: круглый бейдж справа, фото слева */
    krug: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      var pad = 56;
      var bl = bulletList();

      /* фото сверху */
      var fy = pad, fh = 620;
      c.fillStyle = p.panel;
      roundRect(c, pad, fy, W - pad * 2, fh, 34); c.fill();
      c.save();
      roundRect(c, pad + 22, fy + 22, W - pad * 2 - 44, fh - 44, 24); c.clip();
      fitPhoto(c, image, pad + 22, fy + 22, W - pad * 2 - 44, fh - 44, "cover");
      c.restore();

      /* круглый бейдж */
      var cx = W - pad - 118, cy = fy + 130, r = 104;
      c.fillStyle = p.accent;
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ffffff"; c.textAlign = "center";
      var bt = state.badge.trim() || "ХИТ";
      font(c, 800, bt.length > 8 ? 34 : 44);
      var blines = wrap(c, bt, r * 1.5);
      var by = cy - (blines.length - 1) * 16 + 12;
      for (var i = 0; i < blines.length; i++) c.fillText(blines[i], cx, by + i * 34);
      c.textAlign = "left";

      /* заголовок под фото */
      var y = fy + fh + 60;
      var maxW = W - pad * 2;
      var t = fitFont(c, state.title || "Заголовок товара", maxW, [56, 50, 44, 38], 3, 1.16);
      c.fillStyle = p.text; font(c, 800, t.size);
      y = drawLines(c, t.lines, pad, y + t.size * 0.9, t.lh) + 8;

      font(c, 500, 28); c.fillStyle = p.sub;
      y = drawLines(c, wrap(c, state.subtitle, maxW), pad, y + 26, 36);

      if (bl.length) {
        /* буллеты в две колонки */
        var colW = (maxW - 40) / 2, size = 27, lh = 38;
        font(c, 600, size);
        for (var k = 0; k < bl.length; k++) {
          var col = k % 2, row = Math.floor(k / 2);
          var bx = pad + col * (colW + 40), byy = y + 40 + row * (lh + 26);
          c.beginPath(); c.arc(bx + 10, byy - 9, 9, 0, Math.PI * 2);
          c.fillStyle = p.accent; c.fill();
          c.fillStyle = p.text; c.textAlign = "left";
          var ln = wrap(c, bl[k], colW - 30)[0] || "";
          c.fillText(ln, bx + 32, byy);
        }
      }
    }
  };

  function render() {
    var c = $("preview").getContext("2d");
    c.clearRect(0, 0, W, H);
    c.textBaseline = "alphabetic";
    (DRAW[state.tpl] || DRAW.polka)(c);
  }

  /* ---------- интерфейс ---------- */
  function buildTplPick() {
    var box = $("tpl-pick"); box.innerHTML = "";
    TEMPLATES.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tpl-btn";
      b.setAttribute("data-tpl", t.id);
      b.innerHTML = "<b>" + esc(t.name) + "</b><span>" + esc(t.desc) + "</span>";
      b.addEventListener("click", function () {
        state.tpl = t.id; save(); syncUI(); render();
      });
      box.appendChild(b);
    });
  }
  function buildGallery() {
    var box = $("tpl-gallery"); if (!box) return;
    box.innerHTML = "";
    TEMPLATES.forEach(function (t, i) {
      var d = document.createElement("div");
      d.className = "tpl-thumb tpl-thumb-" + t.id;
      d.innerHTML = "<span class=" + '"tpl-thumb-name"' + ">" + esc(t.name) + "</span>";
      box.appendChild(d);
    });
  }
  function buildPalPick() {
    var box = $("pal-pick"); box.innerHTML = "";
    PALETTES.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pal-btn";
      b.setAttribute("data-pal", p.id);
      b.setAttribute("aria-label", p.name);
      b.innerHTML = '<i style="background:' + p.accent + '"></i><i style="background:' + p.bg + '"></i><span>' + esc(p.name) + "</span>";
      b.addEventListener("click", function () {
        state.pal = p.id; save(); syncUI(); render();
      });
      box.appendChild(b);
    });
  }
  function syncUI() {
    qa(".tpl-btn").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-tpl") === state.tpl);
    });
    qa(".pal-btn").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-pal") === state.pal);
    });
    $("title").value = state.title;
    $("subtitle").value = state.subtitle;
    $("bullets").value = state.bullets;
    $("badge").value = state.badge;
  }

  function syncPlanUI() {
    var badge = $("plan-badge"), usage = $("plan-usage"), note = $("paid-note");
    var batch = $("batch-block");
    if (!license || !license.cards) {
      badge.textContent = "Подписка не оформлена";
      badge.className = "plan-badge";
      usage.textContent = "Экспорт бесплатный в режиме ознакомления: карточка с водяным знаком «Карточка в TG».";
      note.hidden = true;
      batch.hidden = true;
      return;
    }
    badge.textContent = "Подписка активна" + (license.until ? " до " + license.until : "");
    badge.className = "plan-badge is-on";
    usage.textContent = "Карточек в этом месяце: " + usedCount() + " из " + license.cards;
    note.hidden = false;
    batch.hidden = !(license.cards >= 40);
  }

  function status(text) { $("status").textContent = text || ""; }

  /* ---------- фото ---------- */
  function compress(file, done, fail) {
    if (!/^image\//.test(file.type)) { fail("Файл не является изображением."); return; }
    if (file.size > 25 * 1024 * 1024) { fail("Файл больше 25 МБ."); return; }
    var fr = new FileReader();
    fr.onerror = function () { fail("Не удалось прочитать файл."); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { fail("Файл не похож на изображение."); };
      img.onload = function () {
        var max = 1600;
        var sc = Math.min(1, max / Math.max(img.width, img.height));
        var w = Math.round(img.width * sc), h = Math.round(img.height * sc);
        var cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        var url = cv.toDataURL("image/jpeg", 0.85);
        done(url);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---------- экспорт ---------- */
  function canExport() {
    if (license && license.cards) return true;
    /* ознакомительный режим: 1 карточка в неделю с водяным знаком */
    var lim = trialLimit();
    return usedCount() < lim;
  }
  function trialLimit() { return 1; }

  function watermark(c) {
    c.save();
    c.globalAlpha = 0.85;
    c.fillStyle = "#ffffff";
    roundRect(c, W - 330, H - 78, 290, 48, 24); c.fill();
    c.fillStyle = "#2A2118";
    font(c, 800, 22); c.textAlign = "center";
    c.fillText("Карточка в TG", W - 185, H - 46);
    c.restore();
  }

  /* Отправляем факт создания карточки в бот (чтобы /cards показывал список).
     Работает только внутри Telegram и только при успешной проверке initData. */
  function saveToBot(title, subtitle) {
    var auth = window.TG_AUTH || {};
    if (auth.mode !== "telegram" || !auth.initData) return;
    try {
      fetch("https://kasper-card-studio.spru.run/api/cards/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          init_data: auth.initData,
          title: title || "",
          subtitle: subtitle || "",
          plan: (license && license.plan) || ""
        })
      });
    } catch (e) { }
  }

  function exportPNG() {
    if (!canExport()) {
      status("Лимит ознакомительного режима исчерпан. Оформите подписку — и лимит снимется.");
      return;
    }
    var c = $("preview").getContext("2d");
    var out = document.createElement("canvas");
    out.width = W; out.height = H;
    var oc = out.getContext("2d");
    oc.textBaseline = "alphabetic";
    (DRAW[state.tpl] || DRAW.polka)(oc);
    if (!(license && license.cards)) watermark(oc);
    var a = document.createElement("a");
    a.download = "kartochka-" + Date.now() + ".png";
    a.href = out.toDataURL("image/png");
    a.click();
    countExport();
    syncPlanUI();
    saveToBot(state.title, state.subtitle);
    status("PNG 900×1200 сохранён. Готов к загрузке на WB и Ozon.");
  }

  function exportPDF() {
    if (!license || !license.cards || license.cards < 40) {
      status("Экспорт в PDF — на тарифе «Про» (699 ₽/мес).");
      return;
    }
    var c = $("preview").getContext("2d");
    var out = document.createElement("canvas");
    out.width = W; out.height = H;
    var oc = out.getContext("2d");
    oc.textBaseline = "alphabetic";
    (DRAW[state.tpl] || DRAW.polka)(oc);
    var url = out.toDataURL("image/png");
    var w = window.open("", "_blank");
    if (!w) { status("Разрешите всплывающие окна для экспорта в PDF."); return; }
    w.document.write(
      "<!doctype html><html><head><title>Карточка</title><style>@page{size:900px 1200px;margin:0}" +
      "body{margin:0}img{width:900px;height:1200px;display:block}</style></head><body>" +
      "<img src='" + url + "' onload=\"setTimeout(function(){window.print()},300)\"></body></html>"
    );
    w.document.close();
    countExport();
    syncPlanUI();
    status("Открылось окно печати: выберите «Сохранить как PDF», размер 900×1200 без полей.");
  }

  function exportBatch() {
    if (!license || license.cards < 40) { status("Пакетная генерация — на тарифе «Про»."); return; }
    var lines = String($("batch-list").value || "").split("\n")
      .map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) { status("Добавьте хотя бы одну строку."); return; }
    if (lines.length > 20) { status("За один раз — до 20 карточек."); return; }
    var lim = cardLimit();
    if (usedCount() + lines.length > lim) {
      status("Не хватит карточек в этом месяце: осталось " + Math.max(0, lim - usedCount()) + ".");
      return;
    }
    var saved = JSON.parse(JSON.stringify(state));
    var done = 0;
    lines.forEach(function (line, idx) {
      var parts = line.split("|");
      state.title = (parts[0] || "").trim();
      state.subtitle = (parts[1] || "").trim();
      state.bullets = (parts[2] || "").split(";").map(function (s) { return s.trim(); })
        .filter(Boolean).slice(0, 4).join("\n");
      var out = document.createElement("canvas");
      out.width = W; out.height = H;
      var oc = out.getContext("2d");
      oc.textBaseline = "alphabetic";
      (DRAW[state.tpl] || DRAW.polka)(oc);
      var a = document.createElement("a");
      a.download = "kartochka-" + String(idx + 1).padStart(2, "0") + ".png";
      a.href = out.toDataURL("image/png");
      setTimeout(function () { a.click(); }, idx * 350);
      countExport();
      saveToBot(state.title, state.subtitle);
      done++;
    });
    state = saved; save(); syncUI(); render(); syncPlanUI();
    status("Скачиваю " + done + " карточек, браузер спросит разрешение на несколько файлов.");
  }

  /* ---------- оплата и лицензия ---------- */
  function api(path, opts) {
    opts = opts || {};
    return fetch(API + path, {
      method: opts.method || "GET",
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) { return r.json(); });
  }

  function applyLicense(data, mail) {
    if (!data || !data.active) { $("key-status").textContent = "Ключ не найден или уже погашен."; return; }
    license = { plan: data.plan, cards: data.cards || 0, until: data.expires_at ? formatDate(data.expires_at) : "" };
    if (mail) email = mail;
    try { localStorage.setItem("tgmini.license", JSON.stringify(license)); localStorage.setItem("tgmini.email", email); } catch (e) { }
    $("key-status").textContent = "Готово: подписка активна" + (license.until ? " до " + license.until : "") + ".";
    syncPlanUI();
  }
  function formatDate(ts) {
    try {
      var d = new Date(Number(ts) * 1000);
      return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch (e) { return ""; }
  }
  function loadLicense() {
    try {
      var l = JSON.parse(localStorage.getItem("tgmini.license") || "null");
      var e = localStorage.getItem("tgmini.email") || "";
      if (l && l.cards) {
        license = l; email = e;
        if (e) $("auth-email").value = e;
        syncPlanUI();
      }
    } catch (e) { }
  }

  function applyKey() {
    var key = $("key-input").value.trim();
    var mail = ($("key-email").value || $("auth-email").value || email || "").trim();
    if (!key) { $("key-status").textContent = "Введите лицензионный ключ."; return; }
    if (!mail) { $("key-status").textContent = "Укажите почту, на которую оформлена подписка."; return; }
    api("/pay/check?license=" + encodeURIComponent(key) + "&email=" + encodeURIComponent(mail))
      .then(function (d) { applyLicense(d, mail); })
      .catch(function () { $("key-status").textContent = "Сервер не ответил. Попробуйте позже."; });
  }

  function requestPlan(planId) {
    var mail = ($("auth-email").value || email || "").trim();
    if (!mail) {
      mail = prompt("Укажите почту — на неё придёт лицензионный ключ:");
      if (!mail) return;
      $("auth-email").value = mail;
    }
    api("/pay/request", {
      method: "POST",
      body: { app: "tgmini", plan: planId, email: mail, name: "", contact: "" }
    }).then(function (d) {
      if (!d || d.error) { alert("Не удалось создать заказ: " + (d && d.error ? d.error : "ошибка")); return; }
      var pay = d.payment || {};
      var box = $("pay-box");
      box.hidden = false;
      box.innerHTML =
        "<h3>Счёт на " + esc(d.amount) + " ₽</h3>" +
        "<p>Тариф: " + esc(d.plan_name || planId) + ". Лицензия на " + d.days + " дн." +
        (d.cards ? ", карточек в месяц: " + d.cards : "") + ".</p>" +
        "<p>Переведите " + esc(d.amount) + " ₽ на карту Т-Банка:</p>" +
        "<p class=" + '"pay-line"' + ">" + esc(pay.card || "") + "</p>" +
        "<p>Получатель: " + esc(pay.recipient || "") + ", банк " + esc(pay.bank || "") +
        ", ИНН " + esc(pay.inn || "") + "</p>" +
        "<p class=" + '"muted"' + ">" + esc(pay.note || "") + "</p>" +
        "<p>Ваш ключ: <b>" + esc(d.license) + "</b></p>" +
        "<p class=" + '"muted"' + ">После оплаты пришлите ключ в Telegram — я активирую доступ вручную. " +
        "Как только ключ заработает, введите его в поле «Уже оплатили? Введите ключ».</p>";
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    }).catch(function () { alert("Сервер оплаты недоступен. Попробуйте позже."); });
  }

  /* ---------- заявка ---------- */
  function submitLead(ev) {
    ev.preventDefault();
    var name = $("lead-name").value.trim();
    var contact = $("lead-contact").value.trim();
    var mail = $("lead-email").value.trim();
    var planName = $("lead-plan").value;
    var consent = q('input[name="consent"]', $("lead-form")).checked;
    if (!name || !contact || !mail) { $("lead-status").textContent = "Заполните имя, контакт и почту."; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { $("lead-status").textContent = "Проверьте почту."; return; }
    if (!consent) { $("lead-status").textContent = "Нужно согласие на обработку данных."; return; }
    var planId = planName.indexOf("2 990") >= 0 ? "miniapp_10_year"
      : planName.indexOf("6 990") >= 0 ? "miniapp_40_year"
        : planName.indexOf("699") >= 0 ? "miniapp_40" : "miniapp_10";
    api("/pay/request", {
      method: "POST",
      body: { app: "tgmini", plan: planId, email: mail, name: name, contact: contact }
    }).then(function (d) {
      if (!d || d.error) { $("lead-status").textContent = "Не удалось создать заказ: " + (d && d.error ? d.error : "ошибка"); return; }
      $("lead-status").textContent = "Готово. Ключ: " + d.license + ". Переведите " + d.amount + " ₽ на карту Т-Банка " +
        ((d.payment && d.payment.card) ? d.payment.card : "") + " и пришлите ключ в Telegram.";
      var box = $("pay-box");
      box.hidden = false;
      box.innerHTML = "<h3>Счёт на " + esc(d.amount) + " ₽</h3><p>Тариф: " + esc(d.plan_name || planId) + ".</p>" +
        "<p class=" + '"pay-line"' + ">" + esc((d.payment && d.payment.card) || "") + "</p>" +
        "<p>Получатель: " + esc((d.payment && d.payment.recipient) || "") +
        ", банк " + esc((d.payment && d.payment.bank) || "") + "</p>" +
        "<p>Ваш ключ: <b>" + esc(d.license) + "</b></p>";
      $("key-input").value = d.license;
      $("key-email").value = mail;
      email = mail;
    }).catch(function () { $("lead-status").textContent = "Сервер оплаты недоступен. Попробуйте позже."; });
  }

  /* ---------- привязка кнопок ---------- */
  function bind() {
    $("photo").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      compress(f, function (url) {
        state.photo = url; save();
        var img = new Image();
        img.onload = function () { image = img; render(); };
        img.src = url;
        status("Фото готово.");
      }, function (msg) { status(msg); });
    });
    $("photo-clear").addEventListener("click", function () {
      state.photo = ""; image = null; save(); render(); status("Фото убрано.");
    });
    ["title", "subtitle", "bullets", "badge"].forEach(function (id) {
      $(id).addEventListener("input", function (e) {
        state[id] = e.target.value; save(); render();
      });
    });
    $("reset").addEventListener("click", function () {
      state.title = ""; state.subtitle = ""; state.bullets = ""; state.badge = "";
      save(); syncUI(); render(); status("Поля очищены.");
    });
    $("export-png").addEventListener("click", exportPNG);
    $("export-pdf").addEventListener("click", exportPDF);
    $("batch-export").addEventListener("click", exportBatch);
    $("key-apply").addEventListener("click", applyKey);
    $("lead-form").addEventListener("submit", submitLead);
    qa("[data-plan]").forEach(function (b) {
      b.addEventListener("click", function () { requestPlan(b.getAttribute("data-plan")); });
    });
    $("auth-email").addEventListener("change", function (e) {
      email = e.target.value.trim();
      try { localStorage.setItem("tgmini.email", email); } catch (e) { }
    });
  }

  function init() {
    load(); buildTplPick(); buildGallery(); buildPalPick(); syncUI(); bind();
    loadLicense(); loadPhoto(); render(); syncPlanUI();
    if (window.TG_AUTH && window.TG_AUTH.user) {
      var u = window.TG_AUTH.user;
      $("auth-text").textContent = "Вы вошли как " + (u.username ? "@" + u.username : (u.first_name || "пользователь Telegram")) + ".";
      $("auth-dot").classList.add("is-on");
      var btn = $("tg-open");
      if (btn && window.TG_AUTH.botUsername) {
        btn.hidden = false;
        btn.addEventListener("click", function () {
          window.open("https://t.me/" + window.TG_AUTH.botUsername + "?startapp", "_blank");
        });
      }
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/tgmini/sw.js").catch(function () { });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
