/* Картограф — генератор инфографики для карточек WB/Ozon.
   Всё считается в браузере: фото и тексты никуда не отправляются. */
(function () {
  "use strict";

  var W = 900, H = 1200;
  var STORE_KEY = "kartograf:v1";

  var TEMPLATES = [
    { id: "vygoda", name: "Акцент на выгоду", img: "/kartograf/img/tpl-vygoda.png",
      desc: "Крупный заголовок на цветной плашке, фото по центру, буллеты с точками." },
    { id: "spec", name: "Характеристики", img: "/kartograf/img/tpl-spec.png",
      desc: "Фото слева, справа — заголовок и характеристики списком." },
    { id: "skidka", name: "Скидка", img: "/kartograf/img/tpl-skidka.png",
      desc: "Акцентная заливка, круглый бейдж со скидкой, крупное фото." },
    { id: "minimal", name: "Минимализм", img: "/kartograf/img/tpl-minimal.png",
      desc: "Фото на весь слайд, текст внизу на затемнении." }
  ];

  var PALETTES = [
    { id: "light", name: "Светлая", bg: "#f2f4f7", text: "#14161c", accent: "#2563eb", sub: "#4b5563" },
    { id: "dark", name: "Тёмная", bg: "#14161c", text: "#ffffff", accent: "#f59e0b", sub: "#cbd5e1" },
    { id: "green", name: "Зелёная", bg: "#eaf7ee", text: "#10331b", accent: "#16a34a", sub: "#2f5d43" },
    { id: "red", name: "Красная", bg: "#fff1f0", text: "#2b0d0c", accent: "#dc2626", sub: "#7f1d1d" }
  ];

  var state = {
    template: "vygoda",
    palette: "light",
    title: "Название товара",
    subtitle: "Короткое описание",
    bullets: "Первое преимущество\nВторое преимущество",
    badge: ""
  };

  var image = null;          // загруженное фото
  var canvas, ctx;

  function $(id) { return document.getElementById(id); }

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
      Object.keys(state).forEach(function (k) { if (typeof data[k] === "string") state[k] = data[k]; });
    } catch (e) { /* пусто */ }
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

  function wrap(c, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [], line = "";
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + " " + words[i] : words[i];
      if (c.measureText(test).width > maxWidth && line) {
        lines.push(line); line = words[i];
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawLines(c, lines, x, y, lh, align) {
    c.textAlign = align || "left";
    lines.forEach(function (ln, i) { c.fillText(ln, x, y + i * lh); });
    return y + lines.length * lh;
  }

  function fitPhoto(c, img, x, y, w, h, mode) {
    if (!img) return;
    var ir = img.width / img.height, r = w / h;
    var sw, sh, sx, sy;
    if ((mode || "cover") === "cover") {
      if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
      else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) / 2; }
    } else {
      sw = img.width; sh = img.height; sx = 0; sy = 0;
    }
    c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function bulletsBlock(c, list, x, y, w, opts) {
    opts = opts || {};
    var size = opts.size || 30;
    var lh = size * 1.45;
    c.font = "500 " + size + "px 'Segoe UI', Roboto, Arial, sans-serif";
    c.fillStyle = opts.color || "#14161c";
    var cy = y;
    list.forEach(function (b) {
      c.beginPath();
      c.arc(x + size * 0.45, cy - size * 0.32, size * 0.22, 0, Math.PI * 2);
      c.fillStyle = opts.dot || "#2563eb";
      c.fill();
      c.fillStyle = opts.color || "#14161c";
      c.textAlign = "left";
      var lines = wrap(c, b, w - size * 1.4);
      lines.forEach(function (ln, i) { c.fillText(ln, x + size * 1.1, cy + i * lh); });
      cy += lines.length * lh + size * 0.35;
    });
    return cy;
  }

  function badgeChip(c, text, x, y, bg, fg) {
    c.font = "700 30px 'Segoe UI', Roboto, Arial, sans-serif";
    var tw = c.measureText(text).width;
    var w = tw + 56, h = 62;
    c.fillStyle = bg;
    roundRect(c, x, y, w, h, h / 2);
    c.fill();
    c.fillStyle = fg;
    c.textAlign = "left";
    c.fillText(text, x + 28, y + h - 19);
    return w;
  }

  var DRAW = {
    vygoda: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      // шапка
      c.fillStyle = p.accent; c.fillRect(0, 0, W, 470);
      var badge = state.badge.trim();
      if (badge) badgeChip(c, badge, 60, 54, "#ffffff", p.accent);
      c.fillStyle = "#ffffff";
      c.font = "800 62px 'Segoe UI', Roboto, Arial, sans-serif";
      var lines = wrap(c, state.title, W - 120);
      var y = badge ? 210 : 130;
      y = drawLines(c, lines, 60, y, 72) + 16;
      c.font = "400 32px 'Segoe UI', Roboto, Arial, sans-serif";
      c.fillStyle = "rgba(255,255,255,0.92)";
      var sl = wrap(c, state.subtitle, W - 120);
      drawLines(c, sl, 60, y, 42);
      // фото
      var fx = 60, fy = 520, fw = W - 120, fh = 420;
      c.save();
      roundRect(c, fx, fy, fw, fh, 28); c.clip();
      c.fillStyle = "#dfe3ea"; c.fillRect(fx, fy, fw, fh);
      fitPhoto(c, image, fx, fy, fw, fh, "cover");
      c.restore();
      // буллеты
      var bl = bullets();
      if (bl.length) {
        bulletsBlock(c, bl, 60, 1000, W - 120, { size: 32, color: p.text, dot: p.accent });
      }
    },

    spec: function (c) {
      var p = pal();
      c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
      var colW = 400;
      // левая колонка с фото
      c.save();
      c.beginPath(); c.rect(0, 0, colW, H); c.clip();
      c.fillStyle = "#dfe3ea"; c.fillRect(0, 0, colW, H);
      fitPhoto(c, image, 0, 0, colW, H, "cover");
      c.restore();
      c.fillStyle = p.accent; c.fillRect(colW, 0, 14, H);
      var x = colW + 60, w = W - colW - 120;
      var badge = state.badge.trim();
      var y = 80;
      if (badge) { badgeChip(c, badge, x, y, p.accent, "#ffffff"); y += 110; }
      c.fillStyle = p.text;
      c.font = "800 54px 'Segoe UI', Roboto, Arial, sans-serif";
      var lines = wrap(c, state.title, w);
      y = drawLines(c, lines, x, y, 64) + 10;
      c.font = "400 30px 'Segoe UI', Roboto, Arial, sans-serif";
      c.fillStyle = p.sub;
      y = drawLines(c, wrap(c, state.subtitle, w), x, y, 40) + 40;
      // характеристики списком с линиями
      var bl = bullets();
      c.font = "600 30px 'Segoe UI', Roboto, Arial, sans-serif";
      bl.forEach(function (b, i) {
        var ls = wrap(c, b, w - 50);
        ls.forEach(function (ln, k) {
          c.fillStyle = p.text;
          c.textAlign = "left";
          c.fillText(ln, x + 34, y + k * 42);
        });
        y += ls.length * 42 + 26;
        if (i < bl.length - 1) {
          c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = 1;
          c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + w, y - 14); c.stroke();
        }
      });
      // точка-акцент у строк
      c.fillStyle = p.accent;
      bl.forEach(function () { /* точки рисуем по факту ниже */ });
    },

    skidka: function (c) {
      var p = pal();
      c.fillStyle = p.accent; c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(0,0,0,0.06)";
      c.fillRect(0, 780, W, H - 780);
      var badge = state.badge.trim() || "−30 %";
      // круглый бейдж
      c.save();
      c.beginPath(); c.arc(W - 170, 180, 120, 0, Math.PI * 2);
      c.fillStyle = "#ffffff"; c.fill();
      c.fillStyle = p.accent;
      c.textAlign = "center";
      c.font = "800 46px 'Segoe UI', Roboto, Arial, sans-serif";
      c.fillText(badge, W - 170, 196);
      c.restore();
      // фото в белой карточке
      var mx = 90, my = 300, mw = W - 180, mh = 520;
      c.save();
      roundRect(c, mx, my, mw, mh, 32); c.clip();
      c.fillStyle = "#ffffff"; c.fillRect(mx, my, mw, mh);
      fitPhoto(c, image, mx, my, mw, mh, "contain");
      c.restore();
      c.fillStyle = "#ffffff";
      c.textAlign = "left";
      c.font = "800 58px 'Segoe UI', Roboto, Arial, sans-serif";
      var lines = wrap(c, state.title, W - 140);
      var y = 890;
      y = drawLines(c, lines, 70, y, 68) + 12;
      c.font = "400 32px 'Segoe UI', Roboto, Arial, sans-serif";
      drawLines(c, wrap(c, state.subtitle, W - 140), 70, y, 42);
      // буллеты мелким внизу
      var bl = bullets();
      if (bl.length) {
        c.font = "500 26px 'Segoe UI', Roboto, Arial, sans-serif";
        c.fillStyle = "rgba(255,255,255,0.92)";
        c.fillText(bl.join("  •  "), 70, Math.min(y + 90, H - 50));
      }
    },

    minimal: function (c) {
      var p = pal();
      c.fillStyle = "#101216"; c.fillRect(0, 0, W, H);
      fitPhoto(c, image, 0, 0, W, H, "cover");
      // затемнение снизу
      var g = c.createLinearGradient(0, H * 0.35, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.85)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      var badge = state.badge.trim();
      var y = 700;
      if (badge) { badgeChip(c, badge, 60, y, p.accent, "#ffffff"); y += 110; }
      c.fillStyle = "#ffffff";
      c.font = "800 60px 'Segoe UI', Roboto, Arial, sans-serif";
      y = drawLines(c, wrap(c, state.title, W - 120), 60, y, 70) + 10;
      c.font = "400 30px 'Segoe UI', Roboto, Arial, sans-serif";
      c.fillStyle = "rgba(255,255,255,0.88)";
      y = drawLines(c, wrap(c, state.subtitle, W - 120), 60, y, 40) + 26;
      var bl = bullets();
      if (bl.length) {
        bulletsBlock(c, bl, 60, y, W - 120, { size: 28, color: "#ffffff", dot: p.accent });
      }
    }
  };

  function render() {
    if (!ctx) return;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    DRAW[state.template](ctx);
    ctx.restore();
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
      b.innerHTML = '<img src="' + t.img + '" alt="Шаблон: ' + t.name + '" loading="lazy">' +
        "<span>" + t.name + "</span>";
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
      fig.innerHTML = '<img src="' + t.img + '" alt="' + t.name + ' — ' + t.desc + '" loading="lazy">' +
        "<figcaption>" + t.name + "</figcaption>";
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
      b.classList.toggle("is-active", b.getAttribute("data-tpl") === state.template);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".pal-btn"), function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-pal") === state.palette);
    });
  }

  function bindInputs() {
    ["title", "subtitle", "bullets", "badge"].forEach(function (id) {
      var el = $(id);
      el.addEventListener("input", function () {
        state[id] = el.value; save(); render();
      });
    });
  }

  function bindPhoto() {
    $("photo").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () { image = img; render(); setStatus("Фото загружено. Сохраняем только в вашем браузере."); };
        img.onerror = function () { setStatus("Не удалось прочитать файл."); };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
    $("photo-clear").addEventListener("click", function () {
      image = null; $("photo").value = ""; render(); setStatus("Фото убрано.");
    });
  }

  function setStatus(text) { $("status").textContent = text; }

  function exportPNG() {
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
      setStatus("PNG сохранён.");
    }, "image/png");
  }

  function exportPDF() {
    var win = window.open("", "_blank");
    if (!win) { setStatus("Разрешите всплывающие окна для экспорта в PDF."); return; }
    var data = canvas.toDataURL("image/png");
    win.document.write(
      '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Картограф — печать</title>' +
      '<style>@page{size:900px 1200px;margin:0}body{margin:0;background:#fff}' +
      'img{width:900px;height:1200px;display:block}</style></head><body>' +
      '<img src="' + data + '" onload="setTimeout(function(){window.print()},250)">' +
      '<p style="font-family:sans-serif;font-size:14px;padding:12px">' +
      'В диалоге печати выберите «Сохранить в PDF».</p>' +
      '</body></html>'
    );
    win.document.close();
    setStatus("Открыто окно печати — выберите «Сохранить в PDF».");
  }

  function bindButtons() {
    $("export-png").addEventListener("click", exportPNG);
    $("export-pdf").addEventListener("click", exportPDF);
    $("reset").addEventListener("click", function () {
      state.template = "vygoda"; state.palette = "light";
      state.title = "Название товара"; state.subtitle = "Короткое описание";
      state.bullets = "Первое преимущество\nВторое преимущество"; state.badge = "";
      image = null; $("photo").value = "";
      save(); syncUI(); render(); setStatus("Сброшено.");
    });
  }

  function bindPlanButtons() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-plan]"), function (b) {
      b.addEventListener("click", function () {
        $("lead-plan").value = b.getAttribute("data-plan");
        document.getElementById("lead").scrollIntoView({ behavior: "smooth" });
        $("lead-contact").focus();
      });
    });
  }

  function bindLeadForm() {
    var form = $("lead-form");
    form.addEventListener("submit", function () {
      $("lead-status").textContent = "Отправляем заявку…";
      try {
        var p = new URLSearchParams(location.search);
        form.querySelector("input[name=sub1]").value = "kartograf-" + (p.get("utm_source") || "site");
      } catch (e) { /* пусто */ }
      setTimeout(function () {
        $("lead-status").textContent = "Заявка отправлена — откроется подтверждение, напишу в Telegram в течение 2 часов в рабочее время.";
      }, 800);
    });
  }

  function registerSW() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/kartograf/sw.js").catch(function () { /* офлайн-режим недоступен */ });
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
    render();
    registerSW();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
