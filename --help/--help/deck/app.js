/* Презентации и КП — конструктор слайдов целиком в браузере. */
(function () {
  "use strict";

  var PAY_HOST = "https://kartograf-pay.spru.run";
  var TRACKER = "https://fcn-tracker-495.spru.run/lead";
  var OFFER = "svc-deck";
  var STORE_KEY = "deck-studio-v1";

  var PLANS = {
    deck: { name: "Презентации — 30 дней", price: 990, days: 30 },
    deck_year: { name: "Презентации — 365 дней", price: 8900, days: 365 }
  };

  var THEMES = {
    light: {
      bg: "#F1F2EF", panel: "#FFFFFF", ink: "#16191E", muted: "#5C6673",
      accent: "#C6F24E", accentInk: "#16191E", line: "#E1E5DE", deep: "#14171C", soft: "#E6E9E3"
    },
    dark: {
      bg: "#14171C", panel: "#1D212A", ink: "#F2F4F1", muted: "#98A2AF",
      accent: "#C6F24E", accentInk: "#14171C", line: "#2B313B", deep: "#0C0E12", soft: "#232935"
    }
  };

  var TEMPLATES = [
    { id: "cover", name: "Обложка услуги", hint: "заголовок, цена, фото" },
    { id: "features", name: "Что входит", hint: "список услуг" },
    { id: "price", name: "Цена и выгода", hint: "цена + выгоды" },
    { id: "stats", name: "Цифры", hint: "результаты в цифрах" },
    { id: "photo", name: "Большое фото", hint: "фото товара на весь слайд" },
    { id: "trust", name: "Доверие", hint: "гарантии и факты" },
    { id: "contact", name: "Контакты", hint: "финальный слайд" }
  ];

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("canvas");
  var ctx = canvas.getContext("2d");

  var state = {
    format: "landscape",
    theme: "light",
    slides: [],
    cur: 0,
    email: "",
    license: ""
  };

  var images = {}; // кэш загруженных Image по dataURL

  /* ---------- утилиты ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isPortrait() { return state.format === "portrait"; }
  function exportSize() { return isPortrait() ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 }; }
  function scaleOf(W) { return W / (isPortrait() ? 1080 : 1920); }
  function minFontPx() { return isPortrait() ? 28 : 24; }

  function newSlide(tpl) {
    return {
      template: tpl || "cover",
      title: "", subtitle: "", price: "", bullets: [], note: "", photo: "", logo: "", wm: ""
    };
  }
  function curSlide() { return state.slides[state.cur] || newSlide(); }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.format) state.format = d.format;
      if (d.theme) state.theme = d.theme;
      if (typeof d.email === "string") state.email = d.email;
      if (typeof d.license === "string") state.license = d.license;
      if (Array.isArray(d.slides) && d.slides.length) {
        state.slides = d.slides.map(function (s) {
          var n = newSlide(s.template);
          ["template", "title", "subtitle", "price", "note", "photo", "logo", "wm"].forEach(function (k) {
            if (typeof s[k] === "string") n[k] = s[k];
          });
          n.bullets = Array.isArray(s.bullets) ? s.bullets.slice(0, 8) : [];
          return n;
        });
      }
    } catch (e) { /* повреждённое состояние игнорируем */ }
  }
  var saveWarned = false;
  function saveState() {
    if (typeof DEMO !== "undefined" && DEMO) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        setMeta("export-meta", "Проект слишком большой для localStorage (фото не сохранены).");
      }
    }
  }

  function apiGet(path) {
    return fetch(PAY_HOST + path).then(function (r) { return r.json(); });
  }
  function apiPost(path, body) {
    return fetch(PAY_HOST + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }
  function track(evt) {
    try {
      var body = JSON.stringify({ event: evt, offer_id: OFFER, ts: Date.now() });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(TRACKER, new Blob([body], { type: "application/json" }));
      } else {
        fetch(TRACKER, { method: "POST", body: body, keepalive: true }).catch(function () {});
      }
    } catch (e) { /* трекер не критичен */ }
  }

  /* ---------- шрифты ---------- */
  var FONT_H = "Unbounded, Manrope, sans-serif";
  var FONT_B = "Manrope, sans-serif";
  function fontStr(weight, size, family) {
    return weight + " " + Math.round(size) + "px " + family;
  }
  function ensureFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('700 40px "Unbounded"', "AaБб"),
      document.fonts.load('400 40px "Manrope"', "AaБб")
    ]).catch(function () { return null; });
  }

  /* ---------- отрисовка текста с авто-подгонкой ---------- */
  function wrapText(ctx, text, maxW) {
    var out = [];
    var paras = String(text || "").split("\n");
    for (var i = 0; i < paras.length; i++) {
      var words = paras[i].split(/\s+/).filter(function (w) { return w.length; });
      if (!words.length) { out.push(""); continue; }
      var line = "";
      for (var j = 0; j < words.length; j++) {
        var test = line ? line + " " + words[j] : words[j];
        if (ctx.measureText(test).width <= maxW || !line) {
          line = test;
        } else {
          out.push(line); line = words[j];
        }
      }
      if (line) out.push(line);
    }
    return out.length ? out : [""];
  }

  function fitText(ctx, text, maxW, maxH, o) {
    var size = o.size, min = o.min || minFontPx(), lh = o.lh || 1.25;
    var lines = [""], used = size;
    while (size >= min) {
      ctx.font = fontStr(o.weight || 400, size, o.family || FONT_B);
      lines = wrapText(ctx, text, maxW);
      used = lines.length * size * lh;
      if (used <= maxH && (!o.maxLines || lines.length <= o.maxLines)) break;
      size -= Math.max(1, Math.round(size * 0.05));
    }
    return { lines: lines, size: size, lh: lh, height: lines.length * size * lh };
  }

  function drawLines(ctx, lines, x, y, lh, size, color, align, weight, family) {
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "top";
    ctx.font = fontStr(weight || 400, size, family || FONT_B);
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], x, y + i * size * lh);
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function loadImage(src) {
    if (!src) return null;
    if (images[src] && images[src].complete) return images[src];
    var im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = function () { images[src] = im; };
    im.src = src;
    images[src] = im;
    return im;
  }

  function drawPhoto(ctx, src, x, y, w, h, radius, sc) {
    var im = loadImage(src);
    ctx.save();
    roundRect(ctx, x, y, w, h, radius == null ? 18 * sc : radius);
    ctx.clip();
    if (im && im.complete && im.naturalWidth) {
      var iw = im.naturalWidth, ih = im.naturalHeight;
      var s = Math.max(w / iw, h / ih);
      var dw = iw * s, dh = ih * s;
      ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = "rgba(128,140,150,.18)";
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  function drawLogo(ctx, src, x, y, maxW, maxH, sc) {
    var im = loadImage(src);
    if (!im || !im.complete || !im.naturalWidth) return;
    var s = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight);
    var dw = im.naturalWidth * s, dh = im.naturalHeight * s;
    ctx.drawImage(im, x + (maxW - dw) / 2, y + (maxH - dh) / 2, dw, dh);
  }

  function bulletList(ctx, items, x, y, w, h, T, sc, opts) {
    opts = opts || {};
    var size = (opts.size || 40) * sc, min = (opts.min || minFontPx()) * sc;
    var lh = 1.3, gap = size * 0.62, marker = size * 1.05;
    var laid = null;
    while (size >= min) {
      ctx.font = fontStr(400, size, FONT_B);
      var total = 0, rows = [];
      for (var i = 0; i < items.length; i++) {
        var lines = wrapText(ctx, items[i], w - marker);
        rows.push(lines);
        total += lines.length * size * lh + gap;
      }
      total -= gap;
      if (total <= h) { laid = { rows: rows, size: size, total: total }; break; }
      size -= Math.max(1, Math.round(size * 0.04));
    }
    if (!laid) {
      ctx.font = fontStr(400, min, FONT_B);
      var rr = [], tt = 0;
      for (var i2 = 0; i2 < items.length; i2++) {
        var l2 = wrapText(ctx, items[i2], w - marker);
        rr.push(l2); tt += l2.length * min * lh + gap;
      }
      laid = { rows: rr, size: min, total: tt };
    }
    var cy = y;
    for (var j = 0; j < laid.rows.length; j++) {
      var rows = laid.rows[j];
      var blockH = rows.length * laid.size * lh;
      ctx.fillStyle = T.accent;
      roundRect(ctx, x, cy + laid.size * 0.18, laid.size * 0.62, laid.size * 0.62, laid.size * 0.16);
      ctx.fill();
      ctx.strokeStyle = T.accentInk;
      ctx.lineWidth = Math.max(1, laid.size * 0.08);
      ctx.beginPath();
      ctx.moveTo(x + laid.size * 0.17, cy + laid.size * 0.5);
      ctx.lineTo(x + laid.size * 0.29, cy + laid.size * 0.63);
      ctx.lineTo(x + laid.size * 0.48, cy + laid.size * 0.33);
      ctx.stroke();
      drawLines(ctx, rows, x + marker, cy, lh, laid.size, T.ink, "left", 400, FONT_B);
      cy += blockH + gap;
    }
  }

  function statCards(ctx, items, x, y, w, h, T, sc) {
    var n = Math.max(1, Math.min(items.length, 4));
    var gap = 24 * sc;
    var cw = (w - gap * (n - 1)) / n;
    var ch = h;
    for (var i = 0; i < n; i++) {
      var it = items[i] || "";
      var parts = it.split(/\s+[—–-]\s+|:\s*/);
      var num = parts[0] || "";
      var lab = parts.slice(1).join(" — ") || "";
      var cx = x + i * (cw + gap);
      ctx.fillStyle = T.panel;
      roundRect(ctx, cx, y, cw, ch, 20 * sc);
      ctx.fill();
      ctx.strokeStyle = T.line;
      ctx.lineWidth = Math.max(1, 2 * sc);
      ctx.stroke();
      ctx.fillStyle = T.accent;
      roundRect(ctx, cx, y, cw, 12 * sc, 6 * sc);
      ctx.fill();
      var fs = fitText(ctx, num, cw - 48 * sc, ch * 0.45, { size: 84 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.05 });
      drawLines(ctx, fs.lines, cx + 24 * sc, y + ch * 0.20, fs.lh, fs.size, T.ink, "left", 800, FONT_H);
      var ls = fitText(ctx, lab, cw - 48 * sc, ch * 0.38, { size: 30 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.25 });
      drawLines(ctx, ls.lines, cx + 24 * sc, y + ch * 0.68, ls.lh, ls.size, T.muted, "left", 400, FONT_B);
    }
  }

  function priceBadge(ctx, text, x, y, T, sc) {
    if (!text) return 0;
    var size = 62 * sc;
    ctx.font = fontStr(800, size, FONT_H);
    var tw = ctx.measureText(text).width;
    var pw = tw + 56 * sc, ph = size + 34 * sc;
    ctx.fillStyle = T.accent;
    roundRect(ctx, x, y, pw, ph, ph / 2);
    ctx.fill();
    ctx.fillStyle = T.accentInk;
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(text, x + 28 * sc, y + 17 * sc);
    return ph;
  }

  function footerMark(ctx, W, H, sl, index, total, T, sc) {
    var y = H - 54 * sc;
    if (sl.wm) {
      ctx.font = fontStr(700, 26 * sc, FONT_B);
      ctx.fillStyle = T.muted;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(sl.wm, 60 * sc, y);
    }
    if (sl.note) {
      var ns = fitText(ctx, sl.note, W * 0.5, 40 * sc, { size: 26 * sc, min: 16 * sc, weight: 400, family: FONT_B, lh: 1.2 });
      drawLines(ctx, ns.lines, 60 * sc, y - ns.height / 2, ns.lh, ns.size, T.muted, "left", 400, FONT_B);
    }
    ctx.font = fontStr(700, 26 * sc, FONT_B);
    ctx.fillStyle = T.muted;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0"), W - 60 * sc, y);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
  }

  function logoBadge(ctx, sl, W, H, T, sc) {
    if (!sl.logo) return;
    drawLogo(ctx, sl.logo, 60 * sc, 46 * sc, 150 * sc, 52 * sc, sc);
  }

  /* ---------- шаблоны слайдов ---------- */
  var DRAW = {};

  DRAW.cover = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    var hasPhoto = !!sl.photo;
    var pw = hasPhoto ? (isPortrait() ? W - 2 * M : W * 0.36) : 0;
    var ph = hasPhoto ? (isPortrait() ? H * 0.40 : H - 2 * M - 60 * sc) : 0;
    var tx = M;
    var tw = hasPhoto ? (isPortrait() ? W - 2 * M : W - pw - 2 * M - 40 * sc) : W - 2 * M;
    var ty;
    if (hasPhoto) {
      ty = isPortrait() ? M + ph + 46 * sc : M + 40 * sc;
      drawPhoto(ctx, sl.photo, isPortrait() ? M : W - M - pw, isPortrait() ? M : M, pw, ph, 22 * sc, sc);
    } else {
      ty = isPortrait() ? H * 0.30 : H * 0.30;
    }
    var avail = H - ty - 140 * sc;
    var ts = fitText(ctx, sl.title || "Заголовок услуги", tw, avail * 0.45, { size: (isPortrait() ? 76 : 92) * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 4 });
    drawLines(ctx, ts.lines, tx, ty, ts.lh, ts.size, T.ink, "left", 800, FONT_H);
    var y = ty + ts.height + 26 * sc;
    if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, tw, (avail - ts.height) * 0.4, { size: 40 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.3, maxLines: 4 });
      drawLines(ctx, ss.lines, tx, y, ss.lh, ss.size, T.muted, "left", 400, FONT_B);
      y += ss.height + 26 * sc;
    }
    if (sl.price) priceBadge(ctx, sl.price, tx, y, T, sc);
  };

  DRAW.features = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    var hasPhoto = !!sl.photo;
    var listW = hasPhoto && !isPortrait() ? W * 0.55 - M : W - 2 * M;
    var ts = fitText(ctx, sl.title || "Что входит в работу", W - 2 * M, 200 * sc, { size: 78 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 3 });
    drawLines(ctx, ts.lines, M, M, ts.lh, ts.size, T.ink, "left", 800, FONT_H);
    var top = M + ts.height + 30 * sc;
    if (hasPhoto && !isPortrait()) {
      drawPhoto(ctx, sl.photo, W - M - W * 0.34, top, W * 0.34, H - top - 90 * sc, 22 * sc, sc);
    }
    var items = (sl.bullets || []).filter(function (b) { return b.trim(); });
    if (items.length) {
      bulletList(ctx, items, M, top, listW, H - top - 100 * sc, T, sc, { size: 40 * sc });
    } else if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, listW, H - top - 100 * sc, { size: 40 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.35 });
      drawLines(ctx, ss.lines, M, top, ss.lh, ss.size, T.muted, "left", 400, FONT_B);
    }
  };

  DRAW.price = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    var ts = fitText(ctx, sl.title || "Стоимость", W - 2 * M, 180 * sc, { size: 74 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 3 });
    drawLines(ctx, ts.lines, M, M, ts.lh, ts.size, T.ink, "left", 800, FONT_H);
    var y = M + ts.height + 24 * sc;
    if (sl.price) {
      ctx.font = fontStr(800, 120 * sc, FONT_H);
      ctx.fillStyle = T.ink;
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      var pr = fitText(ctx, sl.price, W - 2 * M, 160 * sc, { size: 120 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.05, maxLines: 2 });
      drawLines(ctx, pr.lines, M, y, pr.lh, pr.size, T.ink, "left", 800, FONT_H);
      y += pr.height + 20 * sc;
    }
    var items = (sl.bullets || []).filter(function (b) { return b.trim(); });
    var bottom = H - 100 * sc;
    if (items.length) {
      var cols = isPortrait() ? 1 : 2;
      var gap = 30 * sc;
      var cw = (W - 2 * M - gap * (cols - 1)) / cols;
      var perCol = Math.ceil(items.length / cols);
      for (var c = 0; c < cols; c++) {
        var part = items.slice(c * perCol, (c + 1) * perCol);
        if (!part.length) continue;
        bulletList(ctx, part, M + c * (cw + gap), y, cw, bottom - y, T, sc, { size: 34 * sc });
      }
    } else if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, W - 2 * M, bottom - y, { size: 38 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.35 });
      drawLines(ctx, ss.lines, M, y, ss.lh, ss.size, T.muted, "left", 400, FONT_B);
    }
  };

  DRAW.stats = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    var ts = fitText(ctx, sl.title || "Результаты в цифрах", W - 2 * M, 170 * sc, { size: 74 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 3 });
    drawLines(ctx, ts.lines, M, M, ts.lh, ts.size, T.ink, "left", 800, FONT_H);
    var top = M + ts.height + 34 * sc;
    var items = (sl.bullets || []).filter(function (b) { return b.trim(); });
    var bottom = H - 110 * sc;
    if (items.length) {
      statCards(ctx, items, M, top, W - 2 * M, bottom - top, T, sc);
    } else {
      ctx.fillStyle = T.soft;
      roundRect(ctx, M, top, W - 2 * M, bottom - top, 22 * sc);
      ctx.fill();
      var ss = fitText(ctx, sl.subtitle || "12 — клиентов\n40 — проектов\n2 года — практика", W - 2 * M - 80 * sc, bottom - top - 80 * sc, { size: 44 * sc, min: minFontPx() * sc, weight: 600, family: FONT_B, lh: 1.4 });
      drawLines(ctx, ss.lines, M + 40 * sc, top + 40 * sc, ss.lh, ss.size, T.ink, "left", 600, FONT_B);
    }
  };

  DRAW.photo = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    if (sl.photo) {
      drawPhoto(ctx, sl.photo, 0, 0, W, H, 0, sc);
      var g = ctx.createLinearGradient(0, H * 0.35, 0, H);
      g.addColorStop(0, "rgba(10,12,16,0)");
      g.addColorStop(1, "rgba(10,12,16,.88)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = T.deep;
      ctx.fillRect(0, 0, W, H);
    }
    var tw = W - 2 * M;
    var ts = fitText(ctx, sl.title || "Большое фото товара", tw, 320 * sc, { size: 88 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 4 });
    var y = H - 120 * sc - ts.height;
    drawLines(ctx, ts.lines, M, y, ts.lh, ts.size, "#FFFFFF", "left", 800, FONT_H);
    if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, tw, 150 * sc, { size: 38 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.3, maxLines: 3 });
      drawLines(ctx, ss.lines, M, y + ts.height + 18 * sc, ss.lh, ss.size, "rgba(255,255,255,.82)", "left", 400, FONT_B);
    }
    if (sl.price) priceBadge(ctx, sl.price, M, H - 120 * sc - ts.height - 90 * sc, T, sc);
  };

  DRAW.trust = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    var ts = fitText(ctx, sl.title || "Почему нам доверяют", W - 2 * M, 170 * sc, { size: 74 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 3 });
    drawLines(ctx, ts.lines, M, M, ts.lh, ts.size, T.ink, "left", 800, FONT_H);
    var top = M + ts.height + 34 * sc;
    var items = (sl.bullets || []).filter(function (b) { return b.trim(); });
    var bottom = H - 110 * sc;
    if (!items.length) items = ["Работаем по договору", "Фиксированная цена", "Сдаём в срок"];
    var cols = isPortrait() ? 1 : 2;
    var rows = Math.ceil(items.length / cols);
    var gap = 26 * sc;
    var cw = (W - 2 * M - gap * (cols - 1)) / cols;
    var ch = Math.min((bottom - top - gap * (rows - 1)) / rows, 220 * sc);
    for (var i = 0; i < items.length; i++) {
      var c = i % cols, r = Math.floor(i / cols);
      var x = M + c * (cw + gap), y = top + r * (ch + gap);
      ctx.fillStyle = T.panel;
      roundRect(ctx, x, y, cw, ch, 20 * sc);
      ctx.fill();
      ctx.strokeStyle = T.line; ctx.lineWidth = Math.max(1, 2 * sc); ctx.stroke();
      ctx.fillStyle = T.accent;
      roundRect(ctx, x + 24 * sc, y + 26 * sc, 44 * sc, 44 * sc, 12 * sc);
      ctx.fill();
      ctx.strokeStyle = T.accentInk; ctx.lineWidth = Math.max(1.5, 4 * sc);
      ctx.beginPath();
      ctx.moveTo(x + 36 * sc, y + 48 * sc);
      ctx.lineTo(x + 44 * sc, y + 57 * sc);
      ctx.lineTo(x + 58 * sc, y + 38 * sc);
      ctx.stroke();
      var it = fitText(ctx, items[i], cw - 56 * sc, ch - 100 * sc, { size: 34 * sc, min: minFontPx() * sc, weight: 600, family: FONT_B, lh: 1.3 });
      drawLines(ctx, it.lines, x + 28 * sc, y + 90 * sc, it.lh, it.size, T.ink, "left", 600, FONT_B);
    }
    if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, W - 2 * M, 120 * sc, { size: 32 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.3 });
      drawLines(ctx, ss.lines, M, bottom - ss.height, ss.lh, ss.size, T.muted, "left", 400, FONT_B);
    }
  };

  DRAW.contact = function (ctx, W, H, sl, T, sc) {
    var M = 60 * sc;
    ctx.fillStyle = T.deep;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = T.accent;
    roundRect(ctx, 0, 0, W, 18 * sc, 0);
    ctx.fill();
    var tw = W - 2 * M;
    var ts = fitText(ctx, sl.title || "Давайте начнём", tw, 340 * sc, { size: 92 * sc, min: minFontPx() * sc, weight: 800, family: FONT_H, lh: 1.08, maxLines: 4 });
    var y = isPortrait() ? H * 0.24 : H * 0.28;
    drawLines(ctx, ts.lines, M, y, ts.lh, ts.size, "#FFFFFF", "left", 800, FONT_H);
    if (sl.subtitle) {
      var ss = fitText(ctx, sl.subtitle, tw, 240 * sc, { size: 40 * sc, min: minFontPx() * sc, weight: 400, family: FONT_B, lh: 1.35, maxLines: 4 });
      drawLines(ctx, ss.lines, M, y + ts.height + 24 * sc, ss.lh, ss.size, "rgba(255,255,255,.78)", "left", 400, FONT_B);
    }
    if (sl.note) {
      var ns = fitText(ctx, sl.note, tw, 120 * sc, { size: 46 * sc, min: minFontPx() * sc, weight: 700, family: FONT_B, lh: 1.25, maxLines: 3 });
      drawLines(ctx, ns.lines, M, H - 220 * sc, ns.lh, ns.size, T.accent, "left", 700, FONT_B);
    }
    if (sl.price) priceBadge(ctx, sl.price, M, H - 320 * sc, T, sc);
    if (sl.logo) drawLogo(ctx, sl.logo, M, M, 200 * sc, 70 * sc, sc);
  };

  function renderSlide(ctx, W, H, sl, T, sc, index, total, opts) {
    opts = opts || {};
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, W, H);
    // фирменный декор: графитовая диагональ + лаймовый акцент
    ctx.save();
    ctx.globalAlpha = state.theme === "dark" ? 0.10 : 0.035;
    ctx.fillStyle = T.deep;
    for (var i = -H; i < W; i += 120 * sc) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 40 * sc, 0); ctx.lineTo(i + 40 * sc - H, H); ctx.lineTo(i - H, H);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = T.accent;
    ctx.fillRect(0, 0, W, 14 * sc);

    var fn = DRAW[sl.template] || DRAW.cover;
    fn(ctx, W, H, sl, T, sc);

    if (!(sl.template === "contact")) {
      logoBadge(ctx, sl, W, H, T, sc);
      footerMark(ctx, W, H, sl, index, total, T, sc);
    }
    if (opts.watermark) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-Math.PI / 7);
      ctx.fillStyle = "#C6F24E";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = fontStr(800, 78 * sc, FONT_H);
      ctx.fillText("БЕЗ ЛИЦЕНЗИИ · KASPER", 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------- превью ---------- */
  function renderPreview() {
    var W = isPortrait() ? 540 : 960;
    var H = Math.round(W * (isPortrait() ? 1920 / 1080 : 1080 / 1920));
    if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
    var T = THEMES[state.theme];
    var sl = curSlide();
    renderSlide(ctx, W, H, sl, T, scaleOf(W), state.cur, state.slides.length, {});
    var meta = $("slide-meta");
    meta.textContent = "Слайд " + (state.cur + 1) + " / " + state.slides.length +
      " · " + (isPortrait() ? "9:16 (1080×1920)" : "16:9 (1920×1080)");
    renderStrip();
  }

  function renderStrip() {
    var strip = $("strip");
    strip.innerHTML = "";
    var W = isPortrait() ? 180 : 320;
    var H = Math.round(W * (isPortrait() ? 1920 / 1080 : 1080 / 1920));
    state.slides.forEach(function (sl, i) {
      var box = document.createElement("div");
      box.className = "th";
      var c = document.createElement("canvas");
      c.width = W; c.height = H;
      if (i === state.cur) c.className = "on";
      c.addEventListener("click", function () {
        state.cur = i;
        syncInputs();
        renderPreview();
        saveState();
      });
      var num = document.createElement("span");
      num.className = "num";
      num.textContent = String(i + 1).padStart(2, "0");
      box.appendChild(c); box.appendChild(num);
      strip.appendChild(box);
      var cc = c.getContext("2d");
      renderSlide(cc, W, H, sl, THEMES[state.theme], scaleOf(W), i, state.slides.length, {});
    });
  }

  /* ---------- интерфейс ---------- */
  function setMeta(id, text, cls) {
    var el = $(id); if (!el) return;
    el.textContent = text;
    el.className = "meta" + (cls ? " " + cls : "");
  }

  function syncInputs() {
    var sl = curSlide();
    $("format").value = state.format;
    $("theme").value = state.theme;
    $("s-title").value = sl.title;
    $("s-sub").value = sl.subtitle;
    $("s-price").value = sl.price;
    $("s-bullets").value = (sl.bullets || []).join("\n");
    $("s-note").value = sl.note;
    $("s-wm").value = sl.wm;
    var tplBox = $("templates");
    Array.prototype.forEach.call(tplBox.querySelectorAll(".tpl"), function (b) {
      b.className = "tpl" + (b.getAttribute("data-id") === sl.template ? " on" : "");
    });
    if (state.email) $("pay-email").value = state.email;
    if (state.license) $("key-license").value = state.license;
  }

  function renderTemplates() {
    var box = $("templates");
    box.innerHTML = "";
    TEMPLATES.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tpl";
      b.setAttribute("data-id", t.id);
      b.innerHTML = esc(t.name) + "<small>" + esc(t.hint) + "</small>";
      b.addEventListener("click", function () {
        curSlide().template = t.id;
        syncInputs(); renderPreview(); saveState();
      });
      box.appendChild(b);
    });
  }

  function readFile(input, cb) {
    var f = input.files && input.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () { cb(String(fr.result || "")); };
    fr.onerror = function () { setMeta("export-meta", "Не удалось прочитать файл."); };
    fr.readAsDataURL(f);
    input.value = "";
  }

  function bind() {
    $("format").addEventListener("change", function () {
      state.format = this.value;
      renderPreview(); saveState();
    });
    $("theme").addEventListener("change", function () {
      state.theme = this.value;
      renderPreview(); saveState();
    });
    $("s-title").addEventListener("input", function () { curSlide().title = this.value; renderPreview(); saveState(); });
    $("s-sub").addEventListener("input", function () { curSlide().subtitle = this.value; renderPreview(); saveState(); });
    $("s-price").addEventListener("input", function () { curSlide().price = this.value; renderPreview(); saveState(); });
    $("s-bullets").addEventListener("input", function () {
      curSlide().bullets = this.value.split("\n").slice(0, 8);
      renderPreview(); saveState();
    });
    $("s-note").addEventListener("input", function () { curSlide().note = this.value; renderPreview(); saveState(); });
    $("s-wm").addEventListener("input", function () { curSlide().wm = this.value; renderPreview(); saveState(); });
    $("s-photo").addEventListener("change", function () {
      var sl = curSlide();
      readFile(this, function (data) { sl.photo = data; renderPreview(); saveState(); });
    });
    $("s-logo").addEventListener("change", function () {
      var sl = curSlide();
      readFile(this, function (data) { sl.logo = data; renderPreview(); saveState(); });
    });
    $("btn-clear").addEventListener("click", function () {
      var sl = curSlide();
      sl.photo = ""; sl.logo = "";
      renderPreview(); saveState();
    });
    $("btn-add").addEventListener("click", function () {
      var sl = newSlide(curSlide().template);
      state.slides.splice(state.cur + 1, 0, sl);
      state.cur += 1;
      syncInputs(); renderPreview(); saveState();
    });
    $("btn-dup").addEventListener("click", function () {
      var src = curSlide();
      var copy = JSON.parse(JSON.stringify(src));
      state.slides.splice(state.cur + 1, 0, copy);
      state.cur += 1;
      syncInputs(); renderPreview(); saveState();
    });
    $("btn-del").addEventListener("click", function () {
      if (state.slides.length <= 1) { setMeta("export-meta", "Должен остаться хотя бы один слайд."); return; }
      state.slides.splice(state.cur, 1);
      state.cur = Math.max(0, Math.min(state.cur, state.slides.length - 1));
      syncInputs(); renderPreview(); saveState();
    });
    $("btn-prev").addEventListener("click", function () {
      state.cur = (state.cur - 1 + state.slides.length) % state.slides.length;
      syncInputs(); renderPreview();
    });
    $("btn-next").addEventListener("click", function () {
      state.cur = (state.cur + 1) % state.slides.length;
      syncInputs(); renderPreview();
    });

    $("btn-png").addEventListener("click", exportPNG);
    $("btn-pdf").addEventListener("click", exportPDF);
    $("btn-zip").addEventListener("click", exportZIP);

    Array.prototype.forEach.call(document.querySelectorAll("[data-buy]"), function (b) {
      b.addEventListener("click", function () { showPay(b.getAttribute("data-buy")); });
    });
    $("btn-pay").addEventListener("click", buy);
    $("btn-key").addEventListener("click", activate);
  }

  /* ---------- экспорт ---------- */
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }
  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }
  function renderFull(sl, index, opts) {
    opts = opts || {};
    var size = exportSize();
    var c = document.createElement("canvas");
    c.width = size.w; c.height = size.h;
    var cc = c.getContext("2d");
    renderSlide(cc, size.w, size.h, sl, THEMES[state.theme], 1, index, state.slides.length,
      { watermark: opts.noWatermark ? false : !state.license });
    return c;
  }
  function toBlob(canvasEl, type, q) {
    return new Promise(function (resolve, reject) {
      canvasEl.toBlob(function (b) { b ? resolve(b) : reject(new Error("toBlob failed")); }, type, q);
    });
  }
  function exportPNG() {
    setMeta("export-meta", "Готовлю PNG…");
    var c = renderFull(curSlide(), state.cur);
    toBlob(c, "image/png").then(function (b) {
      download(b, "prezentationiya-slide-" + String(state.cur + 1).padStart(2, "0") + ".png");
      setMeta("export-meta", "PNG готов: " + c.width + "×" + c.height + (state.license ? "" : " · с водяным знаком (без лицензии)."));
      track("deck_export_png");
    }).catch(function () { setMeta("export-meta", "Не удалось сохранить PNG.", "err"); });
  }

  /* --- минимальный PDF без внешних библиотек --- */
  function dataURLToBytes(dataUrl) {
    var b64 = dataUrl.split(",")[1] || "";
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function pdfText(s) {
    var bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
    return bytes;
  }
  function concatBytes(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].length;
    var out = new Uint8Array(total), p = 0;
    for (i = 0; i < list.length; i++) { out.set(list[i], p); p += list[i].length; }
    return out;
  }
  function buildPDF(pages) {
    // pages: [{bytes:Uint8Array(jpeg), w, h}]
    var objs = [];
    var n = pages.length;
    var pageObjNum = [];
    for (var i = 0; i < n; i++) pageObjNum.push(3 + i * 3);
    var kids = pageObjNum.map(function (k) { return k + " 0 R"; }).join(" ");
    objs[1] = pdfText("<< /Type /Catalog /Pages 2 0 R >>");
    objs[2] = pdfText("<< /Type /Pages /Kids [" + kids + "] /Count " + n + " >>");
    for (var i = 0; i < n; i++) {
      var pn = pageObjNum[i], cn = pn + 1, imn = pn + 2;
      var p = pages[i];
      var pw = Math.round(p.w / 2), ph = Math.round(p.h / 2);
      objs[pn] = pdfText("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] " +
        "/Resources << /XObject << /Im0 " + imn + " 0 R >> >> /Contents " + cn + " 0 R >>");
      var content = "q " + pw + " 0 0 " + ph + " 0 0 cm /Im0 Do Q";
      objs[cn] = pdfText("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
      objs[imn] = {
        dict: "<< /Type /XObject /Subtype /Image /Width " + p.w + " /Height " + p.h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + p.bytes.length + " >>",
        stream: p.bytes
      };
    }
    var parts = [];
    parts.push(pdfText("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"));
    var offsets = [];
    var maxObj = objs.length - 1;
    for (var k = 1; k <= maxObj; k++) {
      offsets[k] = parts.reduce(function (a, b) { return a + b.length; }, 0);
      parts.push(pdfText(k + " 0 obj\n"));
      if (objs[k] && objs[k].stream) {
        parts.push(pdfText(objs[k].dict + "\nstream\n"));
        parts.push(objs[k].stream);
        parts.push(pdfText("\nendstream\n"));
      } else {
        parts.push(objs[k]);
      }
      parts.push(pdfText("\nendobj\n"));
    }
    var xrefPos = parts.reduce(function (a, b) { return a + b.length; }, 0);
    var xref = pdfText("xref\n0 " + (maxObj + 1) + "\n0000000000 65535 f \n");
    for (var m = 1; m <= maxObj; m++) {
      xref = concatBytes([xref, pdfText(String(offsets[m]).padStart(10, "0") + " 00000 n \n")]);
    }
    parts.push(xref);
    var trailer = "trailer\n<< /Size " + (maxObj + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n";
    parts.push(pdfText(trailer));
    return concatBytes(parts);
  }

  function exportPDF() {
    setMeta("export-meta", "Собираю PDF…");
    var size = exportSize();
    var jobs = state.slides.map(function (sl, i) {
      var c = renderFull(sl, i);
      var url = c.toDataURL("image/jpeg", 0.9);
      return Promise.resolve().then(function () {
        return { bytes: dataURLToBytes(url), w: size.w, h: size.h };
      });
    });
    Promise.all(jobs).then(function (pages) {
      var pdf = buildPDF(pages);
      download(new Blob([pdf], { type: "application/pdf" }), "prezentatsiya-" + stamp() + ".pdf");
      setMeta("export-meta", "PDF готов: " + pages.length + " стр.");
      track("deck_export_pdf");
    }).catch(function () { setMeta("export-meta", "Не удалось собрать PDF.", "err"); });
  }

  /* --- минимальный ZIP (без сжатия) --- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function dosTime(d) {
    function p(n) { return (n < 10 ? "0" : "") + n; }
    var time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() / 2);
    var date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { t: time, d: date };
  }
  function buildZIP(files) {
    // files: [{name, data:Uint8Array}]
    var chunks = [], central = [], offset = 0;
    var now = dosTime(new Date());
    files.forEach(function (f) {
      var nameBytes = [];
      for (var i = 0; i < f.name.length; i++) nameBytes.push(f.name.charCodeAt(i) & 0xff);
      var name = new Uint8Array(nameBytes);
      var crc = crc32(f.data);
      var local = new Uint8Array(30);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);   // UTF-8 имя
      dv.setUint16(8, 0, true);        // метод: stored
      dv.setUint16(10, now.t, true);
      dv.setUint16(12, now.d, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, f.data.length, true);
      dv.setUint32(22, f.data.length, true);
      dv.setUint16(26, name.length, true);
      dv.setUint16(28, 0, true);
      chunks.push(local, name, f.data);
      var cd = new Uint8Array(46);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, now.t, true);
      cv.setUint16(14, now.d, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, f.data.length, true);
      cv.setUint32(24, f.data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      central.push(cd, name);
      offset += 30 + name.length + f.data.length;
    });
    var cdSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return concatBytes(chunks.concat(central, [end]));
  }

  function exportZIP() {
    setMeta("export-meta", "Готовлю ZIP…");
    var jobs = state.slides.map(function (sl, i) {
      var c = renderFull(sl, i);
      return toBlob(c, "image/png").then(function (b) {
        return { name: "slide-" + String(i + 1).padStart(2, "0") + ".png", data: new Uint8Array(b.arrayBuffer()) };
      });
    });
    Promise.all(jobs).then(function (files) {
      var zip = buildZIP(files);
      download(new Blob([zip], { type: "application/zip" }), "prezentatsiya-" + stamp() + ".zip");
      setMeta("export-meta", "ZIP готов: " + files.length + " слайдов.");
      track("deck_export_zip");
    }).catch(function () { setMeta("export-meta", "Не удалось собрать ZIP.", "err"); });
  }

  /* ---------- оплата ---------- */
  function showPay(plan) {
    $("pay").hidden = false;
    $("pay-plan").value = PLANS[plan] ? plan : "deck";
    $("pay").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function buy() {
    var plan = $("pay-plan").value;
    var email = $("pay-email").value.trim().toLowerCase();
    if (!email || email.indexOf("@") < 0) { setMeta("pay-status", "Укажите почту для ключа.", "err"); return; }
    if (!$("pay-consent").checked) { setMeta("pay-status", "Отметьте согласие на обработку данных.", "err"); return; }
    setMeta("pay-status", "Готовлю заявку…");
    apiPost("/pay/request", { email: email, plan: plan, app: "deck" }).then(function (data) {
      if (!data || data.error) {
        setMeta("pay-status", "Ошибка: " + (data && data.error ? data.error : "нет ответа сервера"), "err");
        return;
      }
      state.license = String(data.license || "").toUpperCase();
      state.email = email; saveState(); setLicenseBadge(true);
      var pay = data.payment || {};
      $("pay-details").hidden = false;
      $("pay-details").innerHTML =
        '<p>Сумма: <b>' + esc(data.amount) + " ₽</b>, тариф: " + esc(data.plan_name || plan) + ", доступ " + esc(data.days) + " дн.</p>" +
        '<ul><li><span>Карта (Т-Банк)</span><b>' + esc(pay.card || "") + "</b></li>" +
        '<li><span>ИНН получателя</span><b>' + esc(pay.inn || "") + "</b></li>" +
        '<li><span>Получатель</span><b>' + esc(pay.recipient || "") + "</b></li></ul>" +
        '<p>Ключ: <b>' + esc(data.license) + "</b>. Введите его в форме активации на этой же странице.</p>";
      setMeta("pay-status", "Оплатите по реквизитам и активируйте ключ.");
      track("deck_pay_request");
    }).catch(function () { setMeta("pay-status", "Сервер оплаты недоступен. Попробуйте позже.", "err"); });
  }
  function activate() {
    var email = $("key-email").value.trim().toLowerCase();
    var lic = $("key-license").value.trim().toUpperCase();
    if (!email || !lic) { setMeta("key-status", "Введите почту и ключ."); return; }
    setMeta("key-status", "Проверяю…");
    apiGet("/pay/check?email=" + encodeURIComponent(email) + "&license=" + encodeURIComponent(lic))
      .then(function (d) {
        var ok = d && (d.active === 1 || d.active === true || d.valid === true || d.ok === true);
        if (ok) {
          state.license = lic; state.email = email; saveState(); setLicenseBadge(true);
          setMeta("key-status", "Готово, доступ открыт. Водяной знак с экспорта убран.", "ok");
          renderPreview();
          track("deck_activate");
        } else {
          setMeta("key-status", "Ключ не найден или не активен.", "err");
        }
      }).catch(function () { setMeta("key-status", "Сервер недоступен.", "err"); });
  }
  function setLicenseBadge(on) {
    var b = $("license-badge");
    b.className = "license-badge " + (on ? "on" : "off");
    b.textContent = on ? "Лицензия активна" : "Без лицензии";
  }

  /* ---------- демо-режим для витрины ---------- */
  var DEMO = /[?&]demo=1/.test(location.search + location.hash);
  function demoSlides() {
    var a = newSlide("cover");
    a.title = "Разработка сайта за 14 дней";
    a.subtitle = "Лендинг под рекламу с готовым текстом и фото";
    a.price = "49 900 ₽";
    a.note = "Каспер · студия";
    a.wm = "@kasper";
    var b = newSlide("features");
    b.title = "Что входит в работу";
    b.bullets = ["Дизайн 5 экранов", "Вёрстка и адаптив под телефон", "Тексты и фото товара", "Запуск и настройка рекламы"];
    b.note = "Каспер · студия";
    var c = newSlide("contact");
    c.title = "Обсудим задачу";
    c.subtitle = "Отвечу в течение рабочего дня, покажу примеры и посчитаю смету";
    c.price = "Telegram @Andrik4444";
    return [a, b, c];
  }

  /* ---------- старт ---------- */
  function init() {
    loadState();
    if (DEMO) {
      state.slides = demoSlides();
      state.cur = 0;
      state.format = "landscape";
      state.theme = "light";
    }
    if (!state.slides.length) state.slides = [newSlide("cover")];
    renderTemplates();
    syncInputs();
    setLicenseBadge(!!state.license);
    if (DEMO) {
      var b = $("license-badge");
      b.className = "license-badge on";
      b.textContent = "Демо-режим";
    }
    bind();
    ensureFonts().then(function () { renderPreview(); });
    renderPreview();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () { });
    }
  }
  window.Deck = {
    state: state, renderFull: renderFull, buildPDF: buildPDF, buildZIP: buildZIP,
    exportPNG: exportPNG, exportPDF: exportPDF, exportZIP: exportZIP,
    dataURLToBytes: dataURLToBytes, THEMES: THEMES
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
