/* Картограф — умные функции (локально, в браузере, без внешних API).
   Анализ фото, авто-выбор шаблона, авто-компоновка, водяной знак,
   умные тексты WB/Ozon, пакетный ZIP и общий PDF, проверка результата. */
(function () {
  "use strict";

  var App = null;
  var W = 900, H = 1200;

  var SMART = {
    product: "",
    benefits: "",
    logo: null,          // HTMLImageElement
    logoName: "",
    logoPos: "br",
    logoOpacity: 0.75,
    logoSize: 0.18,     // доля ширины карточки
    photos: [],          // [{name, img, url}]
    theme: "dark"
  };

  var THEME_KEY = "kartograf:theme";
  var LOGO_KEY = "kartograf:logo";

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function status(t) { if (App) App.setStatus(t); }

  /* ---------- 1. Анализ фото ---------- */

  function analyzeImage(img) {
    var N = 48;
    var c = document.createElement("canvas");
    c.width = N; c.height = N;
    var cx = c.getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0, N, N);
    var d = cx.getImageData(0, 0, N, N).data;

    var sum = 0, sum2 = 0, n = 0;
    var buckets = {};
    var gray = new Float32Array(N * N);
    for (var i = 0; i < N * N; i++) {
      var r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      var l = (0.2126 * r + 0.7152 * g + 0.0722 * b);
      gray[i] = l;
      sum += l; sum2 += l * l; n++;
      var key = (r >> 5) + "_" + (g >> 5) + "_" + (b >> 5);
      buckets[key] = (buckets[key] || 0) + 1;
    }
    var avg = sum / n;
    var variance = Math.max(0, sum2 / n - avg * avg);
    var contrast = Math.sqrt(variance);

    /* салиентность: энергия градиента по ячейкам 8×8 — грубый «объект» */
    var G = 6;
    var cell = N / G;
    var energy = new Float32Array(G * G);
    var wsum = 0, cxw = 0, cyw = 0, bestE = -1, bestX = 0, bestY = 0;
    for (var y = 1; y < N - 1; y++) {
      for (var x = 1; x < N - 1; x++) {
        var idx = y * N + x;
        var gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
        var gy = Math.abs(gray[idx + N] - gray[idx - N]);
        var e = gx + gy;
        var ci = Math.floor(y / cell) * G + Math.floor(x / cell);
        energy[ci] += e;
      }
    }
    for (var k = 0; k < G * G; k++) {
      var ex = (k % G + 0.5) / G, ey = (Math.floor(k / G) + 0.5) / G;
      wsum += energy[k]; cxw += energy[k] * ex; cyw += energy[k] * ey;
      if (energy[k] > bestE) { bestE = energy[k]; bestX = ex; bestY = ey; }
    }
    var focus = wsum > 0
      ? { x: cxw / wsum, y: cyw / wsum }
      : { x: 0.5, y: 0.5 };

    /* доминирующие цвета */
    var top = Object.keys(buckets).sort(function (a, b) { return buckets[b] - buckets[a]; }).slice(0, 3);
    var dom = top.map(function (k) {
      var p = k.split("_").map(function (v) { return parseInt(v, 10) * 32 + 16; });
      return { r: p[0], g: p[1], b: p[2], hex: rgbToHex(p[0], p[1], p[2]) };
    });

    var ratio = img.width / img.height;
    var orientation = ratio < 0.85 ? "vertical" : (ratio > 1.2 ? "horizontal" : "square");

    return {
      width: img.width, height: img.height, ratio: ratio,
      orientation: orientation,
      brightness: avg, contrast: contrast,
      dark: avg < 78,
      vivid: contrast > 58,
      dominant: dom,
      focus: focus,
      peak: { x: bestX, y: bestY }
    };
  }

  function rgbToHex(r, g, b) {
    function h(v) { var s = Math.max(0, Math.min(255, Math.round(v))).toString(16); return s.length < 2 ? "0" + s : s; }
    return "#" + h(r) + h(g) + h(b);
  }

  /* ---------- 2. Авто-выбор шаблона и палитры ---------- */

  function chooseTemplate(a, opts) {
    opts = opts || {};
    var reasons = [];
    var tpl = "vygoda", pal = "light";

    if (opts.badge) {
      tpl = "skidka";
      reasons.push("Заполнен бейдж со скидкой — беру шаблон «Скидка», где бейдж крупно выделен.");
    } else if (a.orientation === "horizontal") {
      tpl = "spec";
      reasons.push("Фото горизонтальное — в шаблоне «Характеристики» фото занимает половину кадра, и товар остаётся крупным.");
    } else if (a.orientation === "vertical") {
      tpl = "vygoda";
      reasons.push("Фото вертикальное — в шаблоне «Акцент на выгоду» фото занимает почти весь слайд, а заголовок ложится сверху.");
    } else {
      tpl = "minimal";
      reasons.push("Фото почти квадратное — беру «Минимализм»: фото на весь слайд, текст внизу.");
    }

    if (a.dark) {
      pal = "dark";
      reasons.push("Фото тёмное (средняя яркость " + Math.round(a.brightness) + " из 255) — беру тёмную палитру, чтобы белый текст читался.");
    } else {
      var d = a.dominant[0] || { r: 200, g: 200, b: 200 };
      var mx = Math.max(d.r, d.g, d.b), mn = Math.min(d.r, d.g, d.b);
      if (mx - mn > 46) {
        if (d.r >= d.g && d.r >= d.b) { pal = "red"; reasons.push("В кадре преобладает красный — палитра «Красная» усилит акцент на выгоде."); }
        else if (d.g >= d.r && d.g >= d.b) { pal = "green"; reasons.push("В кадре преобладает зелёный — палитра «Зелёная» поддержит природный товар."); }
        else { pal = "light"; reasons.push("Доминирующий цвет холодный — светлая палитра даст максимальный контраст текста."); }
      } else {
        pal = a.brightness > 170 ? "light" : "dark";
        reasons.push(a.brightness > 170
          ? "Фото светлое и спокойное — светлая палитра, текст тёмный, карточка выглядит чисто."
          : "Фото средней яркости — тёмная палитра, чтобы заголовок не потерялся.");
      }
    }
    if (a.vivid) reasons.push("Кадр контрастный (" + Math.round(a.contrast) + ") — крупный заголовок будет читаться без потери деталей.");
    return { template: tpl, palette: pal, reasons: reasons };
  }

  function applySmartTemplate() {
    if (!App) return;
    var img = App.getImage();
    var out = $("ai-auto-reason");
    if (!img) {
      if (out) { out.innerHTML = ""; out.appendChild(el("p", "muted", "Сначала загрузите фото товара — без фото шаблон подбирается только по тексту.")); }
      status("Нужно фото товара.");
      return;
    }
    var a = analyzeImage(img);
    var pick = chooseTemplate(a, { badge: (App.getState().badge || "").trim() });
    App.setState({ template: pick.template, palette: pick.palette });
    if (out) {
      out.innerHTML = "";
      out.appendChild(el("p", "ai-reason-head", "Выбрано автоматически: " + tplName(pick.template) + " + " + palName(pick.palette)));
      pick.reasons.forEach(function (r) { out.appendChild(el("p", "ai-reason-item", "— " + r)); });
    }
    status("Подобрал шаблон: " + tplName(pick.template) + ", палитра: " + palName(pick.palette) + ".");
  }

  function tplName(id) {
    var t = (App && App.templates) || [];
    for (var i = 0; i < t.length; i++) if (t[i].id === id) return t[i].name;
    return id;
  }
  function palName(id) {
    var p = (App && App.palettes) || [];
    for (var i = 0; i < p.length; i++) if (p[i].id === id) return p[i].name;
    return id;
  }

  /* ---------- 3. Умная обрезка ---------- */

  function smartCrop() {
    if (!App) return;
    var img = App.getImage();
    if (!img) { status("Сначала загрузите фото товара."); return; }
    var a = analyzeImage(img);
    var f = a.focus;
    App.setFocus(f.x, f.y);
    status("Обрезал по центру объекта: точка кадра " + Math.round(f.x * 100) + "% по ширине, " + Math.round(f.y * 100) + "% по высоте.");
  }

  /* ---------- 4. Водяной знак / логотип ---------- */

  function bindLogo() {
    var input = $("ai-logo");
    if (!input) return;
    input.addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|jpg)$/.test(file.type)) {
        status("Логотип нужен в формате PNG или JPG.");
        e.target.value = "";
        return;
      }
      if (file.size > 6 * 1024 * 1024) { status("Логотип больше 6 МБ — возьмите файл поменьше."); e.target.value = ""; return; }
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          SMART.logo = im;
          SMART.logoName = file.name;
          try { localStorage.setItem(LOGO_KEY, fr.result); } catch (err) { /* не влезло — без сохранения */ }
          var nameEl = $("ai-logo-name");
          if (nameEl) nameEl.textContent = file.name;
          App.render();
          status("Логотип загружен: " + file.name + ". Он ставится поверх карточки.");
        };
        im.onerror = function () { status("Не удалось прочитать файл логотипа."); };
        im.src = fr.result;
      };
      fr.onerror = function () { status("Не удалось прочитать файл логотипа."); };
      fr.readAsDataURL(file);
    });

    var pos = $("ai-logo-pos");
    if (pos) pos.addEventListener("change", function () { SMART.logoPos = pos.value; App.render(); });
    var op = $("ai-logo-opacity");
    if (op) op.addEventListener("input", function () {
      SMART.logoOpacity = parseInt(op.value, 10) / 100;
      var lbl = $("ai-logo-opacity-val");
      if (lbl) lbl.textContent = op.value + "%";
      App.render();
    });
    var sz = $("ai-logo-size");
    if (sz) sz.addEventListener("input", function () {
      SMART.logoSize = parseInt(sz.value, 10) / 100;
      var lbl = $("ai-logo-size-val");
      if (lbl) lbl.textContent = sz.value + "%";
      App.render();
    });
    var clr = $("ai-logo-clear");
    if (clr) clr.addEventListener("click", function () {
      SMART.logo = null; SMART.logoName = "";
      try { localStorage.removeItem(LOGO_KEY); } catch (e) {}
      var inp = $("ai-logo"); if (inp) inp.value = "";
      var nameEl = $("ai-logo-name"); if (nameEl) nameEl.textContent = "не загружен";
      App.render();
      status("Логотип убран.");
    });
  }

  function restoreLogo() {
    var raw = null;
    try { raw = localStorage.getItem(LOGO_KEY); } catch (e) {}
    if (!raw) return;
    var im = new Image();
    im.onload = function () {
      SMART.logo = im;
      var nameEl = $("ai-logo-name");
      if (nameEl) nameEl.textContent = "сохранённый логотип";
      App.render();
    };
    im.src = raw;
  }

  /* рисуем логотип поверх готовой карточки (вызывается из app.js) */
  window.KartografWatermark = {
    draw: function (ctx, cw, ch) {
      if (!SMART.logo) return;
      var w = cw * SMART.logoSize;
      var ratio = SMART.logo.height / SMART.logo.width;
      var h = w * ratio;
      var pad = 28;
      var x = pad, y = pad;
      if (SMART.logoPos === "tr") x = cw - w - pad;
      else if (SMART.logoPos === "bl") y = ch - h - pad;
      else if (SMART.logoPos === "br") { x = cw - w - pad; y = ch - h - pad; }
      else if (SMART.logoPos === "tl") { x = pad; y = pad; }
      ctx.save();
      ctx.globalAlpha = Math.max(0.3, Math.min(1, SMART.logoOpacity));
      ctx.drawImage(SMART.logo, x, y, w, h);
      ctx.restore();
    }
  };

  /* ---------- 5. Умные тексты WB/Ozon ---------- */

  var TITLE_TPL = {
    skidka: {
      btn: "Скидка",
      build: function (p, b, badge) {
        var disc = badge || "до 30%";
        return {
          title: p + " — скидка " + disc,
          subtitle: "Успейте забрать по выгодной цене, пока размеры в наличии",
          bullets: b.concat(["Цена действует ограниченное время"]).slice(0, 4)
        };
      }
    },
    novinka: {
      btn: "Новинка",
      build: function (p, b) {
        return {
          title: p + " — новинка",
          subtitle: "Новая коллекция уже в продаже — смотрите подробности",
          bullets: b.concat(["Новинка в наличии на складе"]).slice(0, 4)
        };
      }
    },
    hit: {
      btn: "Хит",
      build: function (p, b) {
        return {
          title: p + " — хит продаж",
          subtitle: "Выбор покупателей: заказывают чаще всего",
          bullets: b.concat(["Стабильно высокий спрос"]).slice(0, 4)
        };
      }
    },
    opt: {
      btn: "Опт",
      build: function (p, b) {
        return {
          title: p + " оптом от 10 шт",
          subtitle: "Выгодные условия для бизнеса и магазинов",
          bullets: b.concat(["Скидка при заказе от 10 штук"]).slice(0, 4)
        };
      }
    },
    gift: {
      btn: "Подарочный набор",
      build: function (p, b) {
        return {
          title: p + " в подарочном наборе",
          subtitle: "Готовый подарок: красивая упаковка и всё в одном комплекте",
          bullets: b.concat(["Подарочная упаковка в комплекте"]).slice(0, 4)
        };
      }
    }
  };

  function bindSmartText() {
    var box = $("ai-smart-text");
    if (!box) return;
    var prod = $("ai-product");
    var ben = $("ai-benefits");
    var out = $("ai-text-note");

    function apply(key) {
      var p = (prod && prod.value || "").trim();
      var b = (ben && ben.value || "").split("\n").map(function (s) { return s.trim(); })
        .filter(Boolean).slice(0, 3);
      if (!p) {
        if (out) out.textContent = "Впишите название товара — и тексты соберутся сами.";
        status("Нужно название товара.");
        return;
      }
      if (!b.length) b = ["Качественный товар", "Доступная цена"];
      var spec = TITLE_TPL[key];
      if (!spec) return;
      var t = spec.build(p, b, (App.getState().badge || "").trim());
      App.setState({ title: t.title.slice(0, 90), subtitle: t.subtitle.slice(0, 90), bullets: t.bullets.join("\n") });
      if (out) out.textContent = "Собрал текст по шаблону «" + spec.btn + "». Его можно править вручную — поля обновятся.";
      status("Текст собран по шаблону «" + spec.btn + "».");
    }

    Object.keys(TITLE_TPL).forEach(function (key) {
      var b = el("button", "btn ghost ai-tpl-btn", TITLE_TPL[key].btn);
      b.type = "button";
      b.addEventListener("click", function () { apply(key); });
      box.appendChild(b);
    });
    var gen = $("ai-text-generate");
    if (gen) gen.addEventListener("click", function () { apply("skidka"); });
  }

  /* ---------- 6. Проверка результата перед сохранением ---------- */

  function luminance(r, g, b) {
    var a = [r, g, b].map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function contrastRatio(c1, c2) {
    var l1 = luminance(c1.r, c1.g, c1.b), l2 = luminance(c2.r, c2.g, c2.b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function hexToRgb(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function checkResult() {
    if (!App) return [];
    var res = [];
    var d = App.diag();
    var st = App.getState();

    /* 1. кегль меньше минимума */
    var minTitle = d.fonts && d.fonts.title;
    if (minTitle && minTitle < 28) {
      res.push({ level: "warn", text: "Заголовок получился " + minTitle + " px — меньше минимума 28 px. Сократите текст или выберите другой шаблон." });
    }
    if (d.fonts && d.fonts.bullets && d.fonts.bullets < 22) {
      res.push({ level: "warn", text: "Буллеты ужались до " + d.fonts.bullets + " px — текст будет мелким на мобильном. Уберите один пункт." });
    }
    if (d.overflow) {
      res.push({ level: "warn", text: "Текст не помещается в блок и был подрезан. Сократите заголовок или подзаголовок." });
    }

    /* 2. текст у краёв */
    var margin = 40;
    (d.boxes || []).forEach(function (b) {
      if (b.label === "bullet") return;
      if (b.x < margin - 6 || b.y < margin - 6 || (b.y + b.h) > H - margin + 6) {
        res.push({ level: "warn", text: "Блок «" + b.label + "» подходит к самому краю карточки — WB может обрезать его. Сдвиньте текст короче." });
      }
    });

    /* 3. контраст палитры */
    var p = App.pal();
    var ratio = contrastRatio(hexToRgb(p.text), hexToRgb(p.bg));
    if (ratio < 4.5) {
      res.push({ level: "warn", text: "Контраст текста и фона низкий (" + ratio.toFixed(1) + ":1 при норме 4.5:1). Смените цветовую схему." });
    }

    /* 4. слишком тёмное фото */
    var img = App.getImage();
    if (img) {
      var a = analyzeImage(img);
      if (a.brightness < 55) {
        res.push({ level: "warn", text: "Фото очень тёмное (яркость " + Math.round(a.brightness) + " из 255) — товар будет плохо виден в каталоге. Добавьте света или смените шаблон." });
      } else if (a.brightness < 90) {
        res.push({ level: "note", text: "Фото тёмновато (яркость " + Math.round(a.brightness) + "). Тёмный шаблон или осветление помогут." });
      }
      if (!App.getFitMode || App.getFitMode() !== "blur") {
        res.push({ level: "note", text: "Кадрирование по центру объекта: " + Math.round(App.getFocus().x * 100) + "% / " + Math.round(App.getFocus().y * 100) + ". Можно пересчитать кнопкой «Обрезать по объекту»." });
      }
    } else {
      res.push({ level: "warn", text: "Фото не загружено — карточка уйдёт без изображения товара." });
    }
    if (!String(st.title || "").trim() || st.title === "Название товара") {
      res.push({ level: "warn", text: "Заголовок не заполнен или остался шаблонным — замените его на название товара." });
    }
    if (!String(st.subtitle || "").trim() || st.subtitle === "Короткое описание") {
      res.push({ level: "note", text: "Подзаголовок шаблонный — добавьте пару слов о выгоде." });
    }
    return res;
  }

  function renderChecks() {
    var box = $("ai-checks");
    if (!box) return;
    box.innerHTML = "";
    var res = checkResult();
    if (!res.length) {
      box.appendChild(el("p", "ai-ok", "Всё в порядке: текст влезает, контраст нормальный, фото достаточно светлое."));
      return res;
    }
    res.forEach(function (r) {
      var p = el("p", r.level === "warn" ? "ai-warn" : "ai-note");
      p.textContent = (r.level === "warn" ? "⚠ " : "• ") + r.text;
      box.appendChild(p);
    });
    return res;
  }

  function bindChecks() {
    var btn = $("ai-check");
    if (btn) btn.addEventListener("click", function () {
      var res = renderChecks();
      var warn = res.filter(function (r) { return r.level === "warn"; }).length;
      status(warn ? "Проверка: " + warn + " предупреждений — смотрите список под карточкой." : "Проверка пройдена: серьёзных проблем не найдено.");
    });
  }

  /* ---------- 7. Пакетный ZIP и общий PDF ---------- */

  function crc32Table() {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  }
  var CRC_TABLE = crc32Table();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZip(files) {
    var enc = new TextEncoder();
    var parts = [];
    var central = [];
    var offset = 0;
    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var crc = crc32(f.data);
      var size = f.data.length;
      var lh = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);   // флаг: UTF-8
      dv.setUint16(8, 0, true);        // метод: store
      dv.setUint16(10, 0, true);       // время
      dv.setUint16(12, 0x21, true);    // дата (1996-01-01)
      dv.setUint32(14, crc, true);
      dv.setUint32(18, size, true);
      dv.setUint32(22, size, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      parts.push(lh, f.data);
      central.push({ name: nameBytes, crc: crc, size: size, offset: offset });
      offset += lh.length + size;
    });

    var cdStart = offset;
    central.forEach(function (e) {
      var ch = new Uint8Array(46 + e.name.length);
      var dv = new DataView(ch.buffer);
      dv.setUint32(0, 0x02014b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 20, true);
      dv.setUint16(8, 0x0800, true);
      dv.setUint16(10, 0, true);
      dv.setUint16(12, 0, true);
      dv.setUint16(14, 0x21, true);
      dv.setUint32(16, e.crc, true);
      dv.setUint32(20, e.size, true);
      dv.setUint32(24, e.size, true);
      dv.setUint16(28, e.name.length, true);
      dv.setUint32(42, e.offset, true);
      ch.set(e.name, 46);
      parts.push(ch);
      offset += ch.length;
    });

    var cdSize = offset - cdStart;
    var end = new Uint8Array(22);
    var edv = new DataView(end.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, central.length, true);
    edv.setUint16(10, central.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, cdStart, true);
    parts.push(end);

    var total = 0;
    parts.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total);
    var pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  function dataUrlToBytes(url) {
    var b64 = url.split(",")[1] || "";
    var bin = atob(b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  /* PDF с картинками JPEG (DCTDecode) — без внешних библиотек */
  function buildPdf(pages) {
    var enc = new TextEncoder();
    var chunks = [];
    var offsets = [];
    var length = 0;
    function push(bytes) { chunks.push(bytes); length += bytes.length; }
    function startObj(n) { offsets[n] = length; push(enc.encode(n + " 0 obj\n")); }
    function endObj() { push(enc.encode("endobj\n")); }

    push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    var count = pages.length;
    /* 1 каталог, 2 страницы, затем по 3 объекта на страницу */
    var pageIds = [];
    for (var i = 0; i < count; i++) pageIds.push(5 + i * 3);

    startObj(1);
    push(enc.encode("<< /Type /Catalog /Pages 2 0 R >>\n"));
    endObj();

    startObj(2);
    push(enc.encode("<< /Type /Pages /Kids [" + pageIds.map(function (n) { return n + " 0 R"; }).join(" ") +
      "] /Count " + count + " >>\n"));
    endObj();

    pages.forEach(function (pg, idx) {
      var imgId = 3 + idx * 3, contentId = 4 + idx * 3, pageId = 5 + idx * 3;
      startObj(imgId);
      push(enc.encode("<< /Type /XObject /Subtype /Image /Width " + pg.width + " /Height " + pg.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + pg.jpeg.length + " >>\nstream\n"));
      push(pg.jpeg);
      push(enc.encode("\nendstream\n"));
      endObj();

      var content = "q\n0.5 0 0 0.5 0 0 cm\n" + pg.width + " 0 0 " + pg.height + " 0 0 cm\n/Im0 Do\nQ\n";
      var cb = enc.encode(content);
      startObj(contentId);
      push(enc.encode("<< /Length " + cb.length + " >>\nstream\n"));
      push(cb);
      push(enc.encode("endstream\n"));
      endObj();

      startObj(pageId);
      push(enc.encode("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + Math.round(pg.width * 0.5) + " " + Math.round(pg.height * 0.5) +
        "] /Resources << /XObject << /Im0 " + imgId + " 0 R >> >> /Contents " + contentId + " 0 R >>\n"));
      endObj();
    });

    var xrefPos = length;
    var total = 3 + count * 3 - 1;
    var head = "xref\n0 " + (total + 1) + "\n0000000000 65535 f \n";
    push(enc.encode(head));
    for (var n = 1; n <= total; n++) {
      var off = offsets[n] == null ? 0 : offsets[n];
      push(enc.encode(("0000000000" + off).slice(-10) + " 00000 n \n"));
    }
    push(enc.encode("trailer\n<< /Size " + (total + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n"));
    var out = new Uint8Array(length);
    var pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }

  function downloadBytes(bytes, name, mime) {
    var blob = new Blob([bytes], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  /* Собираем слайды: строки пакетного списка и/или несколько фото */
  function collectSlides(cb) {
    var rows = [];
    var raw = ($("batch-list") && $("batch-list").value || "").trim();
    if (raw) {
      rows = raw.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    }
    var photos = SMART.photos;
    var total = Math.max(rows.length, photos.length);
    if (!total) {
      status("Добавьте строки в пакетный список или загрузите несколько фото.");
      return;
    }
    var p = App.plan();
    if (p && p.batchLimit && total > p.batchLimit) {
      total = p.batchLimit;
      status("Ограничение тарифа: беру первые " + total + " карточек.");
    }
    var saved = {
      title: App.getState().title, subtitle: App.getState().subtitle, bullets: App.getState().bullets,
      template: App.getState().template, palette: App.getState().palette
    };
    var origImage = App.getImage();
    var slides = [];
    var i = 0;
    function next() {
      if (i >= total) {
        App.setState(saved);
        App.setImage(origImage, { persist: false });
        cb(slides);
        return;
      }
      var parts = rows[i] ? rows[i].split("|").map(function (s) { return s.trim(); }) : [];
      var patch = {};
      if (parts[0]) patch.title = parts[0];
      if (parts[1]) patch.subtitle = parts[1];
      if (parts[2]) patch.bullets = parts[2].split(";").map(function (s) { return s.trim(); }).filter(Boolean).join("\n");
      App.setState(patch, { render: false });
      if (photos.length) {
        App.setImage(photos[i % photos.length].img, { persist: false });
      }
      App.render();
      var c = App.canvas();
      var png = c.toDataURL("image/png");
      var jpg = c.toDataURL("image/jpeg", 0.92);
      slides.push({
        png: png, jpeg: jpg, width: c.width, height: c.height,
        name: "kartograf-" + (i + 1) + ".png"
      });
      i++;
      setTimeout(next, 30);
    }
    next();
  }

  function bindBatchExports() {
    var zipBtn = $("ai-export-zip");
    if (zipBtn) zipBtn.addEventListener("click", function () {
      var p = App.plan();
      if (!p || !p.batch) {
        status("ZIP-выгрузка доступна на тарифе «Максимальный» (1 500 ₽/мес) и «Премиум» (2 200 ₽/мес).");
        App.goToLead("Максимальный — 1 500 ₽/мес");
        return;
      }
      status("Собираю карточки в ZIP…");
      collectSlides(function (slides) {
        var files = slides.map(function (s) { return { name: s.name, data: dataUrlToBytes(s.png) }; });
        var zip = buildZip(files);
        downloadBytes(zip, "kartograf-cards.zip", "application/zip");
        status("Готово: " + files.length + " карточек в ZIP.");
      });
    });

    var pdfBtn = $("ai-export-pdf-all");
    if (pdfBtn) pdfBtn.addEventListener("click", function () {
      var p = App.plan();
      if (!p || !p.pdf) {
        status("Общий PDF доступен на тарифе «Максимальный» (1 500 ₽/мес) и «Премиум» (2 200 ₽/мес).");
        App.goToLead("Максимальный — 1 500 ₽/мес");
        return;
      }
      status("Собираю общий PDF…");
      collectSlides(function (slides) {
        var pages = slides.map(function (s) {
          return { jpeg: dataUrlToBytes(s.jpeg), width: s.width, height: s.height };
        });
        var pdf = buildPdf(pages);
        downloadBytes(pdf, "kartograf-cards.pdf", "application/pdf");
        status("Готово: " + pages.length + " страниц в одном PDF.");
      });
    });

    var photos = $("ai-photos");
    if (photos) photos.addEventListener("change", function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      SMART.photos = [];
      var loaded = 0;
      files.forEach(function (file) {
        if (!/^image\//.test(file.type)) return;
        var fr = new FileReader();
        fr.onload = function () {
          var im = new Image();
          im.onload = function () {
            SMART.photos.push({ name: file.name, img: im, url: fr.result });
            loaded++;
            if (loaded === files.length) {
              status("Загружено фото: " + SMART.photos.length + ". Каждая станет отдельным слайдом.");
              var lbl = $("ai-photos-count");
              if (lbl) lbl.textContent = String(SMART.photos.length);
            }
          };
          im.src = fr.result;
        };
        fr.readAsDataURL(file);
      });
    });
  }

  /* ---------- 8. Тема интерфейса ---------- */

  function applyTheme(theme) {
    SMART.theme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", SMART.theme);
    try { localStorage.setItem(THEME_KEY, SMART.theme); } catch (e) {}
    var btn = $("theme-toggle");
    if (btn) btn.textContent = SMART.theme === "light" ? "🌙 Тёмная тема" : "☀ Светлая тема";
    var btn2 = $("theme-toggle-2");
    if (btn2) btn2.textContent = SMART.theme === "light" ? "🌙 Тёмная тема" : "☀ Светлая тема";
  }

  function bindTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
    applyTheme(saved || "dark");
    ["theme-toggle", "theme-toggle-2"].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener("click", function () { applyTheme(SMART.theme === "light" ? "dark" : "light"); });
    });
  }

  /* ---------- запуск ---------- */

  function init() {
    App = window.KartografApp;
    if (!App) return;
    bindTheme();
    bindLogo();
    restoreLogo();
    bindSmartText();
    bindChecks();
    bindBatchExports();

    var at = $("ai-auto-template");
    if (at) at.addEventListener("click", applySmartTemplate);
    var sc = $("ai-smart-crop");
    if (sc) sc.addEventListener("click", smartCrop);
    var blur = $("ai-fit-mode");
    if (blur) blur.addEventListener("change", function () {
      App.setFitMode(blur.value);
      status(blur.value === "blur"
        ? "Режим: фото вписано целиком, фон — размытая копия."
        : "Режим: фото заполняет кадр с обрезкой по центру объекта.");
    });
    var gen = $("ai-text-generate");
    if (gen) gen.addEventListener("click", function () { /* обрабатывается в bindSmartText */ });

    /* автоподбор сразу после загрузки фото */
    var photoInput = $("photo");
    if (photoInput) photoInput.addEventListener("change", function () {
      setTimeout(function () {
        if (App.getImage()) applySmartTemplate();
      }, 400);
    });

    renderChecks();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
