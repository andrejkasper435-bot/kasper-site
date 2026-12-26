/* Картограф — генератор инфографики для карточек WB/Ozon.
   Всё считается в браузере: фото и тексты никуда не отправляются.
   Оплата не подключена: платные функции открываются только после заявки
   (трекер fcn-tracker-495.spru.run/lead) и подтверждённого ключа доступа. */
(function () {
  "use strict";

  var W = 900, H = 1200;
  var STORE_KEY = "kartograf:v1";
  var PHOTO_KEY = "kartograf:photo";
  var WEEK_KEY = "kartograf:week";
  var TRACKER = "https://fcn-tracker-495.spru.run/lead";
  var API = "/api/kartograf-payment";

  var TEMPLATES = [
    { id: "vygoda", name: "Акцент на выгоду", img: "img/tpl-vygoda.png",
      desc: "Крупный заголовок на цветной плашке, фото по центру, буллеты с точками." },
    { id: "spec", name: "Характеристики", img: "img/tpl-spec.png",
      desc: "Фото слева, справа — заголовок и характеристики списком." },
    { id: "skidka", name: "Скидка", img: "img/tpl-skidka.png",
      desc: "Акцентная заливка, круглый бейдж со скидкой, крупное фото." },
    { id: "minimal", name: "Минимализм", img: "img/tpl-minimal.png",
      desc: "Фото на весь слайд, текст внизу на затемнении." }
  ];

  var PALETTES = [
    { id: "light", name: "Светлая", bg: "#f2f4f7", text: "#14161c", accent: "#2563eb", sub: "#4b5563" },
    { id: "dark", name: "Тёмная", bg: "#14161c", text: "#ffffff", accent: "#f59e0b", sub: "#cbd5e1" },
    { id: "green", name: "Зелёная", bg: "#eaf7ee", text: "#10331b", accent: "#16a34a", sub: "#2f5d43" },
    { id: "red", name: "Красная", bg: "#fff1f0", text: "#2b0d0c", accent: "#dc2626", sub: "#7f1d1d" }
  ];

  /* Тарифы. Платный тариф включается только после заявки и подтверждения
     ключа доступа (см. /api/kartograf-payment и payment/config.js). */
  var PLANS = {
    basic: { id: "basic", name: "Базовый",      price: 990,  cards: Infinity, pdf: false, batch: false, batchLimit: 0,  templates: "4 шаблона" },
    max:   { id: "max",   name: "Максимальный", price: 1500, cards: Infinity, pdf: true,  batch: true,  batchLimit: 10, templates: "4 шаблона" },
    ultra: { id: "ultra", name: "Премиум",      price: 2200, cards: Infinity, pdf: true,  batch: true,  batchLimit: 20, templates: "все шаблоны" }
  };

  var state = {
    license: "",
    licenseEmail: "",
    template: "vygoda",
    palette: "light",
    title: "Название товара",
    subtitle: "Короткое описание",
    bullets: "Первое преимущество\nВторое преимущество",
    badge: "",
    plan: ""
  };

  var image = null;          // загруженное фото
  var canvas, ctx;

  /* Настройки умного режима: точка кадрирования и режим вписывания фото.
     Их выставляет модуль ai.js (анализ фото), рисование читает их отсюда. */
  var FOCUS = { x: 0.5, y: 0.5 };
  var FIT_MODE = "cover";   // cover | blur
  /* Диагностика вёрстки: фактические кегли, рамки текста, предупреждения. */
  var DIAG = { fonts: {}, boxes: [], warnings: [], overflow: false };

  function pushBox(label, x, y, w, h, size) {
    DIAG.boxes.push({ label: label, x: x, y: y, w: w, h: h, size: size || 0 });
  }

  function $(id) { return document.getElementById(id); }

  function plan() {
    return PLANS[state.plan] || null;
  }

  function pal() {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === state.palette) return PALETTES[i];
    return PALETTES[0];
  }

  function tpl() {
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === state.template) return TEMPLATES[i];
    return TEMPLATES[0];
  }

  function bullets() {
    return String(state.bullets || "").split("\n").map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length; }).slice(0, 4);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- сохранение ----------
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) { /* приватный режим — молча игнорируем */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      Object.keys(state).forEach(function (k) {
        if (typeof data[k] === "string" && (k !== "plan" || PLANS[data[k]])) state[k] = data[k];
      });
      state.license = String(data.license || "").toUpperCase();
      state.licenseEmail = String(data.licenseEmail || "").toLowerCase();
    } catch (e) { /* пусто */ }
  }

  function savePhoto(dataUrl) {
    try {
      if (dataUrl) localStorage.setItem(PHOTO_KEY, dataUrl);
      else localStorage.removeItem(PHOTO_KEY);
    } catch (e) { /* не влезло в квоту — работаем без сохранения фото */ }
  }

  function loadPhoto() {
    try {
      var raw = localStorage.getItem(PHOTO_KEY);
      if (!raw) return;
      var img = new Image();
      img.onload = function () { image = img; render(); };
      img.src = raw;
    } catch (e) { /* пусто */ }
  }

  // ---------- лимит пробного тарифа ----------
  function weekKey() {
    var d = new Date();
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var week = Math.ceil((((t - y) / 86400000) + 1) / 7);
    return t.getUTCFullYear() + "-W" + week;
  }

  function exportsUsed() {
    try {
      var raw = localStorage.getItem(WEEK_KEY);
      var d = raw ? JSON.parse(raw) : null;
      if (!d || d.week !== weekKey()) return 0;
      return d.count || 0;
    } catch (e) { return 0; }
  }

  function countExport() {
    try {
      localStorage.setItem(WEEK_KEY, JSON.stringify({ week: weekKey(), count: exportsUsed() + 1 }));
    } catch (e) { /* пусто */ }
  }

  function limitReached() {
    var p = plan();
    if (!p) return false;
    return isFinite(p.cards) && exportsUsed() >= p.cards;
  }

  // ---------- рисование ----------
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

  /* Перенос строки с учётом сверхдлинных слов (русские составные слова). */
  function wrap(c, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [], line = "";
    function pushWord(w) {
      if (c.measureText(w).width <= maxWidth) {
        var test = line ? line + " " + w : w;
        if (c.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
        else line = test;
        return;
      }
      /* слово длиннее строки — режем по символам */
      if (line) { lines.push(line); line = ""; }
      var chunk = "";
      for (var j = 0; j < w.length; j++) {
        if (chunk && c.measureText(chunk + w[j]).width > maxWidth) { lines.push(chunk); chunk = w[j]; }
        else chunk += w[j];
      }
      line = chunk;
    }
    for (var i = 0; i < words.length; i++) pushWord(words[i]);
    if (line) lines.push(line);
    return lines;
  }

  /* Подобрать кегль так, чтобы текст влез в отведённую высоту.
     Минимальный кегль 28 px — иначе текст нечитаем на карточке WB. */
  function fitFont(c, text, maxWidth, sizes, maxLines, lhFactor) {
    var s = sizes.slice();
    var min = 28;
    while (s.length && s[s.length - 1] > min) s.push(s[s.length - 1] - 2);
    if (!s.length) s = [min];
    for (var i = 0; i < s.length; i++) {
      c.font = "800 " + s[i] + "px 'Segoe UI', Roboto, Arial, sans-serif";
      var lines = wrap(c, text, maxWidth);
      if (!maxLines || lines.length <= maxLines) {
        return { size: s[i], lines: lines, lh: s[i] * (lhFactor || 1.16) };
      }
    }
    var last = s[s.length - 1];
    c.font = "800 " + last + "px 'Segoe UI', Roboto, Arial, sans-serif";
    var out = wrap(c, text, maxWidth);
    /* даже минимальный кегль не влезает — режем число строк */
    if (maxLines && out.length > maxLines) out = out.slice(0, maxLines);
    DIAG.overflow = true;
    return { size: last, lines: out, lh: last * (lhFactor || 1.16) };
  }

  function drawLines(c, lines, x, y, lh, align, label) {
    c.textAlign = align || "left";
    lines.forEach(function (ln, i) { c.fillText(ln, x, y + i * lh); });
    if (label) {
      /* ширина блока — реальная ширина наибольшей строки, а не вся ширина карточки */
      var bw = 0;
      lines.forEach(function (ln) { bw = Math.max(bw, c.measureText(ln).width); });
      var bx = (align === "center") ? x - bw / 2 : (align === "right" ? x - bw : x);
      pushBox(label, bx, y - lh * 0.78, bw, lines.length * lh, DIAG.fonts[label] || 0);
    }
    return y + lines.length * lh;
  }

  /* Кадрирование без искажения пропорций.
     "cover" — заполняет блок с обрезкой по точке фокуса (центр объекта, а не центр кадра);
     "blur"  — фото вписывается целиком, фон блока — размытая копия того же фото. */
  function fitPhoto(c, img, x, y, w, h, mode) {
    if (!img) {
      c.fillStyle = "#e6eaf0";
      c.fillRect(x, y, w, h);
      c.fillStyle = "#8b95a5";
      c.font = "500 26px 'Segoe UI', Roboto, Arial, sans-serif";
      c.textAlign = "center";
      c.fillText("Загрузите фото товара", x + w / 2, y + h / 2);
      c.textAlign = "left";
      return;
    }
    var ir = img.width / img.height, r = w / h;
    var sw, sh, sx, sy;
    var m = FIT_MODE === "blur" ? "blur" : (mode || "cover");
    if (m === "cover") {
      if (ir > r) { sh = img.height; sw = sh * r; sy = 0; sx = (img.width - sw) * FOCUS.x; }
      else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) * FOCUS.y; }
    } else {
      /* contain — вписываем целиком, без искажения пропорций */
      if (ir > r) { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) / 2; }
      else { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
      c.restore();
      return;
    }
    if (m === "blur") {
      /* фон: растянутое фото с размытием */
      c.save();
      try { c.filter = "blur(28px)"; } catch (e) { /* старый браузер — без размытия */ }
      var bi = img.width / img.height;
      var bw, bh;
      if (bi > r) { bh = img.height; bw = bh * r; } else { bw = img.width; bh = bw / r; }
      c.globalAlpha = 1;
      c.drawImage(img, (img.width - bw) / 2, (img.height - bh) / 2, bw, bh, x, y, w, h);
      c.restore();
      /* сверху — сама картинка целиком */
      var iw = img.width, ih = img.height;
      var sc = Math.min(w / iw, h / ih);
      var dw = iw * sc, dh = ih * sc;
      c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      return;
    }
    c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  /* Буллеты с автоподбором кегля под свободную высоту. */
  function bulletsBlock(c, list, x, y, w, opts) {
    opts = opts || {};
    var maxBottom = opts.maxBottom || H - 40;
    var size = opts.size || 30;
    while (size >= 20) {
      var lh = size * 1.45;
      var need = 0;
      c.font = "500 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      list.forEach(function (b) {
        need += wrap(c, b, w - size * 1.4).length * lh + size * 0.35;
      });
      if (y + need <= maxBottom) break;
      size -= 2;
    }
    if (size < 20) size = 20;
    var lh = size * 1.45;
    c.font = "500 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
    var cy = y;
    DIAG.fonts.bullets = size;
    list.forEach(function (b) {
      c.beginPath();
      c.arc(x + size * 0.45, cy - size * 0.32, size * 0.22, 0, Math.PI * 2);
      c.fillStyle = opts.dot || "#2563eb";
      c.fill();
      c.fillStyle = opts.color || "#14161c";
      c.textAlign = "left";
      var lines = wrap(c, b, w - size * 1.4);
      lines.forEach(function (ln, i) { c.fillText(ln, x + size * 1.1, cy + i * lh); });
      pushBox("bullet", x, cy - size * 0.8, w, lines.length * lh, size);
      cy += lines.length * lh + size * 0.35;
    });
    if (cy > maxBottom + 2) DIAG.overflow = true;
    return cy;
  }

  function badgeChip(c, text, x, y, bg, fg, size) {
    size = size || 30;
    c.font = "700 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
    var tw = c.measureText(text).width;
    var w = tw + 56, h = Math.round(size * 2.06);
    c.fillStyle = bg;
    roundRect(c, x, y, w, h, h / 2);
    c.fill();
    c.fillStyle = fg;
    c.textAlign = "left";
    c.fillText(text, x + 28, y + h - Math.round(size * 0.63));
    return w;
  }

  var DRAW = {
    vygoda: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);

      var badge = state.badge.trim();
      var badgeH = badge ? 108 : 0;
      var pad = 60, maxW = W - pad * 2;

      /* заголовок и подзаголовок подбираются под шапку, чтобы не вылезти из неё */
      var t = fitFont(c, state.title, maxW, [62, 56, 50, 44], 4, 1.16);
      c.font = "800 " + t.size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      var titleLines = t.lines;
      DIAG.fonts.title = t.size;
      var subSize = 32;
      var subLines = wrap(c, state.subtitle, maxW);
      var headerH = pad + badgeH + titleLines.length * t.lh + 12 + subLines.length * (subSize * 1.3) + 26;
      if (headerH > 560) {
        /* ужимаем подзаголовок и заголовок */
        subSize = 26;
        subLines = wrap(c, state.subtitle, maxW);
        t = fitFont(c, state.title, maxW, [62, 54, 46, 40], 5, 1.14);
        c.font = "800 " + t.size + "px 'Segoe UI', Roboto, Arial, sans-serif";
        titleLines = t.lines;
        headerH = pad + badgeH + titleLines.length * t.lh + 10 + subLines.length * (subSize * 1.3) + 22;
      }

      /* шапка */
      c.fillStyle = p.accent; c.fillRect(0, 0, W, headerH);
      var y = pad + badgeH;
      if (badge) badgeChip(c, badge, pad, y - 92, "#ffffff", p.accent, 28);
      c.fillStyle = "#ffffff";
      c.textAlign = "left";
      y = drawLines(c, titleLines, pad, y + t.size * 0.92, t.lh, "left", "title") + 12;
      c.font = "400 " + subSize + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.subtitle = subSize;
      c.fillStyle = "rgba(255,255,255,0.92)";
      drawLines(c, subLines, pad, y + subSize, subSize * 1.3, "left", "subtitle");

      /* фото */
      var bl = bullets();
      var bulletsH = bl.length ? bl.length * 56 + 20 : 0;
      var photoTop = headerH + 50;
      var photoH = Math.max(240, Math.min(520, H - photoTop - bulletsH - 60));
      var fx = 60, fy = photoTop, fw = W - 120;
      c.save();
      roundRect(c, fx, fy, fw, photoH, 28); c.clip();
      c.fillStyle = "#dfe3ea"; c.fillRect(fx, fy, fw, photoH);
      fitPhoto(c, image, fx, fy, fw, photoH, "cover");
      c.restore();

      /* буллеты */
      if (bl.length) {
        bulletsBlock(c, bl, 60, fy + photoH + 40, W - 120,
          { size: 32, color: p.text, dot: p.accent, maxBottom: H - 30 });
      }
    },

    spec: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      var colW = 400;
      c.save();
      c.beginPath(); c.rect(0, 0, colW, H); c.clip();
      c.fillStyle = "#dfe3ea"; c.fillRect(0, 0, colW, H);
      fitPhoto(c, image, 0, 0, colW, H, "cover");
      c.restore();
      c.fillStyle = p.accent; c.fillRect(colW, 0, 14, H);

      var x = colW + 60, w = W - colW - 120;
      var badge = state.badge.trim();
      var y = 70;
      if (badge) { badgeChip(c, badge, x, y, p.accent, "#ffffff", 28); y += 96; }

      var t = fitFont(c, state.title, w, [54, 48, 42, 36], 5, 1.18);
      c.font = "800 " + t.size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.title = t.size;
      c.fillStyle = p.text;
      c.textAlign = "left";
      y = drawLines(c, t.lines, x, y + t.size * 0.92, t.lh, "left", "title") + 8;

      var subSize = 30;
      c.font = "400 " + subSize + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.subtitle = subSize;
      c.fillStyle = p.sub;
      var subLines = wrap(c, state.subtitle, w);
      y = drawLines(c, subLines, x, y + subSize, subSize * 1.3, "left", "subtitle") + 34;

      /* характеристики списком: точка + текст, разделитель ниже строки */
      var bl = bullets();
      var size = 30;
      var lineH = size * 1.35;
      while (size >= 18) {
        lineH = size * 1.35;
        var need = 0;
        c.font = "600 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
        bl.forEach(function (b) { need += wrap(c, b, w - 56).length * lineH + 24; });
        if (!bl.length || y + need <= H - 40) break;
        size -= 2;
      }
      c.font = "600 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      lineH = size * 1.35;
      bl.forEach(function (b, i) {
        var ls = wrap(c, b, w - 56);
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(x + 11, y + size * 0.42, size * 0.19, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = p.text;
        c.textAlign = "left";
        ls.forEach(function (ln, k) { c.fillText(ln, x + 34, y + size * 0.92 + k * lineH); });
        y += ls.length * lineH + 24;
        if (i < bl.length - 1) {
          c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = 1;
          c.beginPath(); c.moveTo(x, y - 12); c.lineTo(x + w, y - 12); c.stroke();
        }
      });
    },

    skidka: function (c) {
      var p = pal();
      c.fillStyle = p.accent; c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(0,0,0,0.06)";
      c.fillRect(0, 780, W, H - 780);

      var badge = state.badge.trim();
      if (badge) {
        c.save();
        c.beginPath(); c.arc(W - 170, 170, 110, 0, Math.PI * 2);
        c.fillStyle = "#ffffff"; c.fill();
        c.fillStyle = p.accent;
        c.textAlign = "center";
        var bs = 44;
        c.font = "800 " + bs + "px 'Segoe UI', Roboto, Arial, sans-serif";
        while (bs > 20 && c.measureText(badge).width > 190) {
          bs -= 3;
          c.font = "800 " + bs + "px 'Segoe UI', Roboto, Arial, sans-serif";
        }
        c.fillText(badge, W - 170, 185);
        c.restore();
      }

      /* фото в белой карточке */
      var mx = 90, my = 300, mw = W - 180, mh = 480;
      c.save();
      roundRect(c, mx, my, mw, mh, 32); c.clip();
      c.fillStyle = "#ffffff"; c.fillRect(mx, my, mw, mh);
      fitPhoto(c, image, mx, my, mw, mh, "contain");
      c.restore();

      var pad = 70, maxW = W - pad * 2;
      var t = fitFont(c, state.title, maxW, [58, 50, 44, 38], 4, 1.16);
      c.font = "800 " + t.size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.title = t.size;
      c.fillStyle = "#ffffff";
      c.textAlign = "left";
      var y = 880 + t.size * 0.92;
      y = drawLines(c, t.lines, pad, y, t.lh, "left", "title") + 8;

      var subSize = 30;
      c.font = "400 " + subSize + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.subtitle = subSize;
      c.fillStyle = "rgba(255,255,255,0.92)";
      var subLines = wrap(c, state.subtitle, maxW);
      y = drawLines(c, subLines, pad, y + subSize, subSize * 1.3, "left", "subtitle") + 20;

      var bl = bullets();
      if (bl.length) {
        bulletsBlock(c, bl, pad, y, maxW,
          { size: 26, color: "rgba(255,255,255,0.95)", dot: "#ffffff", maxBottom: H - 30 });
      }
    },

    minimal: function (c) {
      var p = pal();
      c.fillStyle = "#101216"; c.fillRect(0, 0, W, H);
      fitPhoto(c, image, 0, 0, W, H, "cover");
      var g = c.createLinearGradient(0, H * 0.35, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.85)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);

      var badge = state.badge.trim();
      var y = 660;
      if (badge) { badgeChip(c, badge, 60, y, p.accent, "#ffffff", 28); y += 100; }

      var t = fitFont(c, state.title, W - 120, [60, 52, 44, 38], 4, 1.16);
      c.font = "800 " + t.size + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.title = t.size;
      c.fillStyle = "#ffffff";
      c.textAlign = "left";
      y = drawLines(c, t.lines, 60, y + t.size * 0.92, t.lh, "left", "title") + 8;

      var subSize = 30;
      c.font = "400 " + subSize + "px 'Segoe UI', Roboto, Arial, sans-serif";
      DIAG.fonts.subtitle = subSize;
      c.fillStyle = "rgba(255,255,255,0.88)";
      var subLines = wrap(c, state.subtitle, W - 120);
      y = drawLines(c, subLines, 60, y + subSize, subSize * 1.3, "left", "subtitle") + 22;

      var bl = bullets();
      if (bl.length) {
        bulletsBlock(c, bl, 60, y, W - 120,
          { size: 28, color: "#ffffff", dot: p.accent, maxBottom: H - 26 });
      }
    }
  };

  function render() {
    if (!ctx) return;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    DIAG.fonts = {}; DIAG.boxes = []; DIAG.warnings = []; DIAG.overflow = false;
    DRAW[state.template](ctx);
    ctx.restore();
    /* водяной знак / логотип поверх готовой карточки */
    if (window.KartografWatermark && window.KartografWatermark.draw) {
      try { window.KartografWatermark.draw(ctx, W, H); } catch (e) { /* не ломаем рендер */ }
    }
    var lbl = $("preview");
    if (lbl) lbl.setAttribute("aria-label",
      "Предпросмотр инфографики 900 на 1200 пикселей: шаблон " + tpl().name +
      ", заголовок «" + state.title + "»");
  }

  // ---------- интерфейс ----------
  function buildTemplatePick() {
    var wrapEl = $("tpl-pick");
    wrapEl.innerHTML = "";
    TEMPLATES.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tpl-btn" + (t.id === state.template ? " is-active" : "");
      b.setAttribute("data-tpl", t.id);
      b.setAttribute("aria-pressed", t.id === state.template ? "true" : "false");
      b.innerHTML = '<img src="' + t.img + '" alt="Шаблон: ' + esc(t.name) + '" loading="lazy">' +
        "<span>" + esc(t.name) + "</span>";
      b.addEventListener("click", function () {
        state.template = t.id; save(); syncUI(); render();
      });
      wrapEl.appendChild(b);
    });
  }

  function buildGallery() {
    var g = $("tpl-gallery");
    g.innerHTML = "";
    TEMPLATES.forEach(function (t) {
      var fig = document.createElement("figure");
      fig.innerHTML = '<img src="' + t.img + '" alt="' + esc(t.name) + " — " + esc(t.desc) + '" loading="lazy">' +
        "<figcaption>" + esc(t.name) + "</figcaption>";
      g.appendChild(fig);
    });
  }

  function buildPalettePick() {
    var wrapEl = $("pal-pick");
    wrapEl.innerHTML = "";
    PALETTES.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pal-btn" + (p.id === state.palette ? " is-active" : "");
      b.title = p.name;
      b.setAttribute("data-pal", p.id);
      b.setAttribute("aria-label", "Цветовая схема: " + p.name);
      b.setAttribute("aria-pressed", p.id === state.palette ? "true" : "false");
      b.style.background = "linear-gradient(135deg," + p.bg + " 0 45%," + p.accent + " 45% 100%)";
      b.addEventListener("click", function () {
        state.palette = p.id; save(); syncUI(); render();
      });
      wrapEl.appendChild(b);
    });
  }

  function syncUI() {
    $("title").value = state.title;
    $("subtitle").value = state.subtitle;
    $("bullets").value = state.bullets;
    $("badge").value = state.badge;
    Array.prototype.forEach.call(document.querySelectorAll(".tpl-btn"), function (b) {
      var on = b.getAttribute("data-tpl") === state.template;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".pal-btn"), function (b) {
      var on = b.getAttribute("data-pal") === state.palette;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    syncPlanUI();
  }

  function syncPlanUI() {
    var p = plan();
    var badge = $("plan-badge");
    if (badge) badge.textContent = p ? (p.name + " · " + p.price + " ₽/мес") : "Подписка не оформлена";
    var used = $("plan-usage");
    if (used) {
      used.textContent = p
        ? "Экспорты без ограничений · " + p.templates
        : "Предпросмотр бесплатный, экспорт — после оплаты тарифа";
    }
    var pdfBtn = $("export-pdf");
    if (pdfBtn) {
      pdfBtn.disabled = !(p && p.pdf);
      pdfBtn.title = (p && p.pdf) ? "" : "Экспорт в PDF доступен на тарифе «Максимальный» и выше — оформите подписку";
    }
    var batch = $("batch-block");
    if (batch) batch.hidden = !(p && p.batch);
    var batchLabel = $("batch-label");
    if (batchLabel && p && p.batch) {
      batchLabel.textContent = "Пакетная генерация (до " + p.batchLimit + " товаров за раз). Формат строки: Заголовок | Подзаголовок | буллет1;буллет2";
    }
    var paid = $("paid-note");
    if (paid) paid.hidden = !p;
  }

  function bindInputs() {
    ["title", "subtitle", "bullets", "badge"].forEach(function (id) {
      var el = $(id);
      el.addEventListener("input", function () {
        state[id] = el.value; save(); render();
      });
    });
  }

  /* Сжатие фото: максимум 1600 px по длинной стороне, JPEG качества 0.85.
     Так файлы с телефона (5–15 МБ) не тормозят браузер и влезают в localStorage. */
  function compressFile(file, done, fail) {
    var fr = new FileReader();
    fr.onerror = function () { fail("Не удалось прочитать файл."); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { fail("Файл не похож на изображение."); };
      img.onload = function () {
        var max = 1600;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        var cx = c.getContext("2d");
        cx.fillStyle = "#ffffff";
        cx.fillRect(0, 0, w, h);
        cx.drawImage(img, 0, 0, w, h);
        var url;
        try { url = c.toDataURL("image/jpeg", 0.85); }
        catch (e) { url = fr.result; }
        var out = new Image();
        out.onload = function () { done(out, url); };
        out.onerror = function () { fail("Не удалось обработать фото."); };
        out.src = url;
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  function bindPhoto() {
    $("photo").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        setStatus("Файл больше 25 МБ — возьмите фото поменьше.");
        e.target.value = "";
        return;
      }
      setStatus("Обрабатываю фото…");
      compressFile(file, function (img, url) {
        image = img;
        savePhoto(url);
        render();
        setStatus("Фото загружено и сохранено в вашем браузере.");
      }, function (msg) { setStatus(msg); });
    });
    $("photo-clear").addEventListener("click", function () {
      image = null; $("photo").value = ""; savePhoto(null); render(); setStatus("Фото убрано.");
    });
  }

  function setStatus(text) { $("status").textContent = text; }

  function exportPNG() {
    if (!plan()) {
      setStatus("Экспорт доступен после оплаты подписки: Базовый — 990 ₽/мес, Максимальный — 1 500 ₽/мес, Премиум — 2 200 ₽/мес.");
      goToLead(null);
      return;
    }
    if (limitReached()) {
      setStatus("Лимит экспортов на этой неделе исчерпан. Оформите подписку, чтобы снимать ограничение.");
      goToLead(plan().name);
      return;
    }
    canvas.toBlob(function (blob) {
      if (!blob) { setStatus("Не удалось сохранить PNG."); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "kartograf-" + state.template + ".png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      countExport();
      syncPlanUI();
      setStatus("PNG сохранён (900×1200).");
    }, "image/png");
  }

  /* Экспорт в PDF без всплывающих окон: печатаем из скрытого iframe. */
  function exportPDF() {
    if (!plan()) {
      setStatus("Экспорт в PDF — на тарифе «Максимальный» (1 500 ₽/мес) и «Премиум» (2 200 ₽/мес). Оформите подписку.");
      goToLead("Максимальный — 1 500 ₽/мес");
      return;
    }
    if (!plan().pdf) {
      setStatus("Экспорт в PDF доступен на тарифе «Максимальный» и выше. Оформите подписку.");
      goToLead("Максимальный — 1 500 ₽/мес");
      return;
    }
    if (limitReached()) {
      setStatus("Лимит экспортов на этой неделе исчерпан. Оформите подписку, чтобы снимать ограничение.");
      goToLead(plan().name);
      return;
    }
    var data = canvas.toDataURL("image/png");
    var f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    f.setAttribute("aria-hidden", "true");
    document.body.appendChild(f);
    var d = f.contentWindow.document;
    d.open();
    d.write(
      '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Картограф — печать</title>' +
      '<style>@page{size:900px 1200px;margin:0}html,body{margin:0;background:#fff}' +
      'img{width:900px;height:1200px;display:block}</style></head><body>' +
      '<img src="' + data + '"></body></html>'
    );
    d.close();
    var printed = false;
    f.contentWindow.addEventListener("afterprint", function () { cleanup(); });
    setTimeout(function () {
      try {
        f.contentWindow.focus();
        f.contentWindow.print();
        printed = true;
      } catch (e) { /* печать недоступна — показываем картинку */ }
      setTimeout(function () { if (!printed) { cleanup(); setStatus("Откройте картинку и сохраните в PDF вручную."); } }, 400);
    }, 250);
    function cleanup() {
      if (f && f.parentNode) f.parentNode.removeChild(f);
      countExport();
      syncPlanUI();
    }
    setStatus("Открылось окно печати — выберите «Сохранить в PDF».");
  }

  /* Пакетная генерация (тариф «Максимальный»): строки вида
     Заголовок | Подзаголовок | буллет1;буллет2 */
  function batchExport() {
    if (!plan() || !plan().batch) {
      setStatus("Пакетная генерация доступна на тарифе «Максимальный» (до 10 карточек) и «Премиум» (до 20 карточек).");
      goToLead("Максимальный — 1 500 ₽/мес");
      return;
    }
    var raw = ($("batch-list").value || "").trim();
    if (!raw) { setStatus("Добавьте хотя бы одну строку с товаром."); return; }
    var rows = raw.split("\n").map(function (s) { return s.trim(); })
      .filter(Boolean).slice(0, plan().batchLimit);
    if (!rows.length) { setStatus("Добавьте хотя бы одну строку с товаром."); return; }
    var saved = { title: state.title, subtitle: state.subtitle, bullets: state.bullets };
    var i = 0;
    function next() {
      if (i >= rows.length) {
        state.title = saved.title; state.subtitle = saved.subtitle; state.bullets = saved.bullets;
        save(); syncUI(); render();
        setStatus("Готово: сохранено " + rows.length + " PNG.");
        return;
      }
      var parts = rows[i].split("|").map(function (s) { return s.trim(); });
      state.title = parts[0] || saved.title;
      state.subtitle = parts[1] || saved.subtitle;
      state.bullets = (parts[2] || saved.bullets).split(";").map(function (s) { return s.trim(); })
        .filter(Boolean).join("\n");
      render();
      canvas.toBlob(function (blob) {
        if (blob) {
          var url = URL.createObjectURL(blob);
          var a = document.createElement("a");
          a.href = url;
          a.download = "kartograf-" + (i + 1) + "-" + state.template + ".png";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        }
        i++;
        setTimeout(next, 400);
      }, "image/png");
    }
    setStatus("Генерирую " + rows.length + " карточек…");
    next();
  }

  function goToLead(planName) {
    var sel = $("lead-plan");
    if (sel && planName) {
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].text.indexOf(planName.split(" —")[0]) === 0) { sel.selectedIndex = i; break; }
      }
    }
    var sec = document.getElementById("lead");
    if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    var c = $("lead-contact");
    if (c) c.focus({ preventScroll: true });
  }

  function bindButtons() {
    $("export-png").addEventListener("click", exportPNG);
    $("export-pdf").addEventListener("click", exportPDF);
    var bb = $("batch-export");
    if (bb) bb.addEventListener("click", batchExport);
    $("reset").addEventListener("click", function () {
      state.template = "vygoda"; state.palette = "light";
      state.title = "Название товара"; state.subtitle = "Короткое описание";
      state.bullets = "Первое преимущество\nВторое преимущество"; state.badge = "";
      image = null; $("photo").value = ""; savePhoto(null);
      save(); syncUI(); render(); setStatus("Сброшено.");
    });
  }

  function bindPlanButtons() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-plan]"), function (b) {
      b.addEventListener("click", function () {
        var sel = $("lead-plan");
        var val = b.getAttribute("data-plan");
        if (sel) {
          var found = false;
          for (var i = 0; i < sel.options.length; i++) {
            if (sel.options[i].value === val) { sel.selectedIndex = i; found = true; break; }
          }
          if (!found) {
            for (var j = 0; j < sel.options.length; j++) {
              if (sel.options[j].text.indexOf(val.split(" —")[0]) === 0) { sel.selectedIndex = j; found = true; break; }
            }
          }
          if (!found) sel.selectedIndex = 0;
        }
        goToLead(null);
      });
    });
  }

  /* Заявка на подписку: реальный POST на трекер с тарифом и согласием.
     Показываем статус только после ответа сервера. */
  function bindLeadForm() {
    var form = $("lead-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var st = $("lead-status");
      var name = $("lead-name").value.trim();
      var contact = $("lead-contact").value.trim();
      var consent = form.querySelector("input[name=consent]");
      var planSel = $("lead-plan");
      if (!name || !contact || !consent || !consent.checked) {
        st.textContent = "Заполните имя, контакт и согласие на обработку данных.";
        return;
      }
      var email = ($("lead-email") ? $("lead-email").value.trim() : "").toLowerCase();
      var planKey = planSel.value.indexOf("Премиум") === 0 ? "ultra"
        : (planSel.value.indexOf("Максимальный") === 0 ? "max"
        : (planSel.value.indexOf("Базовый") === 0 ? "basic" : ""));
      if (!email || email.indexOf("@") === -1) {
        st.textContent = "Укажите почту — она нужна, чтобы выдать лицензионный ключ и привязать оплату к аккаунту.";
        return;
      }
      if (!planKey) {
        st.textContent = "Выберите тариф.";
        return;
      }
      st.textContent = "Отправляем заявку…";
      var box = $("pay-box");
      if (box) box.hidden = true;
      /* Оплата напрямую на карту (НПД): сервер выдаёт реквизиты и лицензионный ключ. */
      if (window.KartografPayment && window.KartografPayment.requestLicense) {
        window.KartografPayment.requestLicense(planKey, email).then(function (data) {
          state.license = String(data.license || "").trim().toUpperCase();
          state.licenseEmail = email;
          save();
          renderPayBox(data);
          st.textContent = "Готово. Оплатите по реквизитам ниже — и пришлите лицензионный ключ в Telegram @Andrik4444, я активирую доступ вручную.";
          sendLead(name, contact, email, planSel, st, true);
        }).catch(function (err) {
          st.textContent = "Не удалось создать заявку (" + (err && err.message ? err.message : "ошибка") +
            "). Напишите в Telegram @Andrik4444 или попробуйте ещё раз через минуту.";
        });
        return;
      }
      sendLead(name, contact, email, planSel, st);
    });
  }

  /* Реквизиты для оплаты картой: сумма, срок, карта, ключ. */
  function renderPayBox(data) {
    var box = $("pay-box");
    if (!box) return;
    var p = PLANS[data.plan] || null;
    var pay = data.payment || {};
    var amount = Number(data.amount) || (p ? p.price : 0);
    var days = Number(data.days) || 30;
    box.innerHTML =
      '<h3 class="out-sub">Оплата подписки «' + esc(p ? p.name : "Картограф") + "»</h3>" +
      '<ul class="res-list">' +
      '<li><span>Сумма к оплате</span><b>' + amount + " ₽</b></li>" +
      '<li><span>Срок доступа</span><b>' + days + " дней</b></li>" +
      '<li><span>Карта (Т-Банк)</span><b>' + esc(pay.card || "2200 7021 8002 0617") + "</b></li>" +
      '<li><span>ИНН получателя</span><b>' + esc(pay.inn || "410225542401") + "</b></li>" +
      '<li><span>Получатель</span><b>' + esc(pay.recipient || "Каспухский Андрей Игоревич") + "</b></li>" +
      "</ul>" +
      '<p class="res-note warn">Оплата на карту, активирую вручную. Чек НПД выдаю в «Мой налог» и присылаю по почте.</p>' +
      '<p class="muted">Ваш лицензионный ключ: <b id="pay-key">' + esc(data.license || "") + "</b>. " +
      "Пришлите его в Telegram @Andrik4444 после оплаты — я подтвержу перевод и включу доступ. " +
      "Ключ и почта сохранятся в этом браузере, чтобы потом не вводить заново.</p>" +
      '<p class="muted">Возврат — по первому запросу в течение 7 дней.</p>';
    box.hidden = false;
  }

  /* Ввод лицензионного ключа: проверка на сервере. */
  function bindKeyForm() {
    var btn = $("key-apply");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var st = $("key-status");
      var email = ($("key-email") ? $("key-email").value.trim() : "").toLowerCase();
      var key = ($("key-input") ? $("key-input").value.trim() : "").toUpperCase();
      if (!email || !key) {
        if (st) st.textContent = "Введите почту и лицензионный ключ — они выданы при оформлении подписки.";
        return;
      }
      if (st) st.textContent = "Проверяю ключ…";
      window.KartografPayment.checkLicense(email, key).then(function (data) {
        if (data && data.active && PLANS[data.plan]) {
          state.plan = data.plan;
          state.license = key;
          state.licenseEmail = email;
          save(); syncUI();
          setStatus("Тариф «" + PLANS[data.plan].name + "» активирован.");
          if (st) st.textContent = "Тариф «" + PLANS[data.plan].name + "» активирован. Спасибо!";
        } else if (data && data.found) {
          state.license = key; state.licenseEmail = email; save();
          if (st) st.textContent = "Ключ найден, но оплата ещё не подтверждена. Ключ сохранён — как только я подтвержу перевод, введите его ещё раз (или перезагрузите страницу).";
        } else {
          if (st) st.textContent = "Ключ не подходит: проверьте почту и ключ. Ключ вида KSP-XXXX-XXXX выдаётся при оформлении подписки.";
        }
      }).catch(function () {
        if (st) st.textContent = "Сервер недоступен — попробуйте ещё раз через минуту. Ключ сохранён в браузере.";
      });
    });
  }

  /* Проверка сохранённой подписки при загрузке страницы. */
  function refreshSubscription() {
    if (!state.license || !state.licenseEmail || !window.KartografPayment) { syncUI(); return; }
    var ki = $("key-input"); if (ki && !ki.value) ki.value = state.license;
    var ke = $("key-email"); if (ke && !ke.value) ke.value = state.licenseEmail;
    window.KartografPayment.checkLicense(state.licenseEmail, state.license).then(function (data) {
      if (data && data.active && PLANS[data.plan]) {
        state.plan = data.plan; save(); syncUI();
      } else if (data && !data.found) {
        state.license = ""; state.licenseEmail = ""; state.plan = ""; save(); syncUI();
      } else { syncUI(); }
    }).catch(function () { syncUI(); });
  }

  /* Заявка в трекер (запасной путь, если онлайн-оплата ещё не подключена). */
  function sendLead(name, contact, email, planSel, st, skipManual) {
      st.textContent = "Отправляем заявку…";
      var p = new URLSearchParams(location.search);
      var body = new URLSearchParams();
      body.set("offer_id", "svc-kartograf");
      body.set("sub1", "kartograf");
      body.set("utm_source", p.get("utm_source") || "site");
      body.set("source", "landing");
      body.set("task", "Подписка Картограф");
      body.set("plan", planSel.value);
      body.set("tariff", planSel.value);
      body.set("name", name);
      body.set("phone", contact);
      if (email) body.set("email", email);
      body.set("consent", "1");
      /* Дублируем заявку на сервер оплаты: владелец видит её в списке ожидающих
         и включает доступ вручную после оплаты (обходной путь без ключей ЮKassa). */
      var planKey2 = planSel.value.indexOf("Премиум") === 0 ? "ultra"
        : (planSel.value.indexOf("Максимальный") === 0 ? "max"
        : (planSel.value.indexOf("Базовый") === 0 ? "basic" : "basic"));
      if (!skipManual && email && window.KartografPayment && window.KartografPayment.requestManualPayment) {
        try { window.KartografPayment.requestManualPayment(planKey2, email); } catch (e) {}
      }
      fetch(TRACKER, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: body.toString()
      }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      }).then(function () {
        st.textContent = "Заявка принята. Напишу в Telegram в течение 2 часов в рабочее время — " +
          "пришлю ссылку на оплату и доступ к тарифу «" + planSel.value.split(" —")[0] + "».";
      }).catch(function () {
        st.textContent = "Не удалось отправить заявку. Напишите в Telegram @Andrik4444 или " +
          "попробуйте ещё раз через минуту.";
      });
  }

  /* Активный тариф: подтверждается на сервере оплаты по почте покупателя. */
  function applyAccess() {
    refreshSubscription();
  }

  /* Статус модуля оплаты в интерфейсе + подтверждение возврата после оплаты. */
  function initPayment() {
    var note = $("pay-note");
    var mod = window.KartografPayment;
    if (note && mod) {
      var st = mod.status();
      if (st.configured) note.textContent = "Онлайн-оплата подключена: оплата картой. Чек НПД продавец выдаёт вручную и присылает по почте. Отмена — в любой момент.";
    }
    var p = new URLSearchParams(location.search);
    if (p.get("pay") === "return" && mod && mod.isConfigured()) {
      var paymentId = p.get("payment_id");
      var email = "";
      try { email = localStorage.getItem("kartograf_email") || ""; } catch (e) {}
      if (paymentId) {
        mod.confirmReturn(paymentId, email).then(function (r) {
          if (r && r.status === "succeeded" && r.plan && PLANS[r.plan]) {
            state.plan = r.plan; save(); syncUI();
            setStatus("Оплата получена, тариф «" + PLANS[r.plan].name + "» включён.");
          } else {
            setStatus("Платёж ещё обрабатывается, статус уточню в Telegram.");
          }
        }).catch(function () { setStatus("Платёж обрабатывается, статус уточню в Telegram."); });
      }
    }
  }

  function registerSW() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () { /* офлайн-режим недоступен */ });
    }
  }

  function init() {
    canvas = $("preview");
    ctx = canvas.getContext("2d");
    load();
    buildGallery();
    buildTemplatePick();
    buildPalettePick();
    syncUI();
    bindInputs();
    bindPhoto();
    bindButtons();
    bindPlanButtons();
    bindLeadForm();
    bindKeyForm();
    render();
    loadPhoto();
    registerSW();
    initPayment();
    applyAccess();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  /* Мост для модуля умных функций (ai.js): смена состояния, фокус кадра,
     режим вписывания, диагностика вёрстки, тарифные проверки. */
  window.KartografApp = {
    version: "7",
    getState: function () { return state; },
    setState: function (patch, opts) {
      Object.keys(patch || {}).forEach(function (k) { state[k] = patch[k]; });
      save();
      if (!opts || opts.render !== false) { syncUI(); render(); }
      return state;
    },
    getImage: function () { return image; },
    setImage: function (img, opts) {
      image = img || null;
      if (opts && opts.persist !== false) savePhoto(img ? img.src : null);
      render();
      return image;
    },
    setFocus: function (x, y) { FOCUS = { x: x, y: y }; render(); },
    getFocus: function () { return { x: FOCUS.x, y: FOCUS.y }; },
    setFitMode: function (m) { FIT_MODE = m === "blur" ? "blur" : "cover"; render(); },
    getFitMode: function () { return FIT_MODE; },
    diag: function () { return DIAG; },
    render: function () { render(); },
    canvas: function () { return canvas; },
    templates: TEMPLATES,
    palettes: PALETTES,
    plans: PLANS,
    plan: plan,
    limitReached: limitReached,
    countExport: countExport,
    setStatus: setStatus,
    goToLead: goToLead,
    bullets: bullets,
    pal: pal,
    tpl: tpl,
    syncPlanUI: syncPlanUI,
    applyAccess: applyAccess
  };
})();
