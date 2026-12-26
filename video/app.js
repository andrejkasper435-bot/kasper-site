/* Видео-обложки WB/Ozon — всё рендерится в браузере. */
(function () {
  "use strict";

  var PAY_HOST = "https://kartograf-pay.spru.run";
  var TRACKER = "https://fcn-tracker-495.spru.run/lead";
  var KEY = "video-cover-state-v1";
  var THEMES = ["light", "dark"];

  var PLANS = {
    video_cover: { name: "Видео-обложки — месяц", price: 1490, days: 30 },
    video_cover_year: { name: "Видео-обложки — год", price: 12900, days: 365 }
  };

  var TEMPLATES = {
    wb: { bg: "#F3F6F4", accent: "#7B2AE0", accent2: "#0E7C74", titleY: 0.20, plate: "left", priceBg: "#7B2AE0" },
    ozon: { bg: "#101C3A", accent: "#005BFF", accent2: "#FFB800", titleY: 0.16, plate: "right", priceBg: "#005BFF" },
    clean: { bg: "#FDF7EE", accent: "#0E7C74", accent2: "#C9553C", titleY: 0.18, plate: "center", priceBg: "#0E7C74" }
  };

  var state = {
    template: "wb",
    motion: "kenburns",
    transition: "fade",
    duration: 8,
    quality: 1080,
    title: "",
    price: "",
    watermark: "",
    license: "",
    email: "",
    theme: "light"
  };

  var img = null;          // HTMLImageElement с фото товара
  var logo = null;        // логотип
  var W = 1080, H = 1920;
  var sceneCanvas = document.createElement("canvas");
  var sceneCtx = sceneCanvas.getContext("2d");
  var bCanvas = document.createElement("canvas");
  var bCtx = bCanvas.getContext("2d");
  var playing = false;

  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- состояние ---------------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        Object.keys(state).forEach(function (k) {
          if (s[k] !== undefined && s[k] !== null) state[k] = s[k];
        });
      }
    } catch (e) {}
  }
  function save() {
    try {
      var out = {};
      Object.keys(state).forEach(function (k) { out[k] = state[k]; });
      localStorage.setItem(KEY, JSON.stringify(out));
    } catch (e) {}
  }

  /* ---------------- тема ---------------- */
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    state.theme = t;
    save();
  }
  function initTheme() {
    var saved = state.theme;
    if (!saved) {
      saved = (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
    }
    applyTheme(saved);
  }

  /* ---------------- утилиты ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function setStatus(text, kind) {
    var el = $("status");
    if (!el) return;
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }
  function setPayStatus(text, kind) {
    var el = $("pay-status");
    if (!el) return;
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }
  function setKeyStatus(text, kind) {
    var el = $("key-status");
    if (!el) return;
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }
  function pickMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    if (typeof MediaRecorder === "undefined") return "";
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return "";
  }

  /* ---------------- рисование ---------------- */
  function fitCover(iw, ih, w, h) {
    var s = Math.max(w / iw, h / ih);
    return { dw: iw * s, dh: ih * s };
  }

  /* Плавное движение: возвращает масштаб и смещение для прогресса p (0..1). */
  function motionParams(kind, p, seed) {
    var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; // easeInOutQuad
    switch (kind) {
      case "zoomout":
        return { s: 1.28 - 0.24 * e, tx: 0, ty: 0 };
      case "vertical":
        return { s: 1.16, tx: 0, ty: (0.5 - e) * 0.10 };
      case "rotate":
        return { s: 1.14 + 0.05 * Math.sin(e * Math.PI), tx: 0, ty: 0, angle: (e - 0.5) * Math.PI * 1.15 };
      default: /* kenburns */
        return { s: 1.06 + 0.16 * e, tx: (e - 0.5) * 0.06, ty: (0.5 - e) * 0.05 };
    }
  }

  /* Рисует фото в сцене с учётом движения; angle — 3D-подобный поворот. */
  function drawPhoto(ctx, mp, w, h) {
    if (!img) return;
    var f = fitCover(img.naturalWidth, img.naturalHeight, w, h);
    var s = f.dw * mp.s, sh = f.dh * mp.s;
    var cx = w / 2 + (mp.tx || 0) * w;
    var cy = h / 2 + (mp.ty || 0) * h;
    var x = cx - s / 2, y = cy - sh / 2;

    if (mp.angle) {
      /* Имитация вращения: полосы с перспективным сдвигом. */
      var strips = 72;
      var stripW = w / strips;
      var ca = Math.cos(mp.angle);
      var sa = Math.sin(mp.angle);
      var half = w / 2;
      for (var i = 0; i < strips; i++) {
        var px = i * stripW;
        var rel = (px + stripW / 2 - half) / half; // -1..1
        var depth = 1 - Math.abs(rel) * (1 - Math.abs(ca));
        var sx = px * mp.s;
        var sw = stripW * mp.s;
        var dx = cx - (s / 2) + sx + (rel * sa * w * 0.16);
        var dw = sw * Math.max(0.12, depth);
        var shade = 0.55 + 0.45 * Math.max(0, ca * (1 - Math.abs(rel) * 0.6));
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, 0, stripW + 0.6, h);
        ctx.clip();
        ctx.globalAlpha = 1;
        ctx.drawImage(img, sx, (y - (cy - sh / 2)), sw, sh, dx, cy - sh / 2, dw, sh);
        ctx.fillStyle = "rgba(0,0,0," + ((1 - shade) * 0.45).toFixed(3) + ")";
        ctx.fillRect(px, 0, stripW + 0.6, h);
        ctx.restore();
      }
    } else {
      ctx.drawImage(img, x, y, s, sh);
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, rr); return; }
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxWidth, maxLines) {
    var words = String(text).split(/\s+/).filter(Boolean);
    var lines = [], cur = "";
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length === maxLines && i < words.length - 1) {
      var last = lines[maxLines - 1];
      while (ctx.measureText(last + "…").width > maxWidth && last.length > 1) last = last.slice(0, -1);
      lines[maxLines - 1] = last + "…";
    }
    return lines;
  }

  /* Рисует декор шаблона, текст, плашку, логотип и водяной знак. */
  function drawOverlay(ctx, tpl, w, h, opts) {
    var t = TEMPLATES[tpl];
    var scale = w / 1080;
    var pad = 70 * scale;

    /* верхняя плашка площадки */
    ctx.fillStyle = t.accent;
    ctx.globalAlpha = 0.92;
    roundRect(ctx, pad, pad * 0.8, 220 * scale, 74 * scale, 24 * scale);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.font = "700 " + Math.round(34 * scale) + "px UnboundedLocal, ManropeLocal, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(tpl === "ozon" ? "OZON" : (tpl === "wb" ? "WB" : "VIDEO"), pad + 34 * scale, pad * 0.8 + 39 * scale);

    /* заголовок */
    if (state.title) {
      ctx.textAlign = "left";
      ctx.fillStyle = tpl === "ozon" ? "#ffffff" : "#15201C";
      ctx.font = "700 " + Math.round(64 * scale) + "px UnboundedLocal, ManropeLocal, sans-serif";
      var lines = wrapText(ctx, state.title, w - pad * 2, 3);
      var ly = h * t.titleY;
      for (var i = 0; i < lines.length; i++) {
        if (tpl !== "ozon") {
          ctx.fillStyle = "rgba(255,255,255,0.72)";
          ctx.fillText(lines[i], pad + 4 * scale, ly + i * 74 * scale + 4 * scale);
          ctx.fillStyle = "#15201C";
        }
        ctx.fillText(lines[i], pad, ly + i * 74 * scale);
      }
    }

    /* плашка цены */
    if (state.price) {
      ctx.font = "700 " + Math.round(56 * scale) + "px UnboundedLocal, ManropeLocal, sans-serif";
      var pw = ctx.measureText(state.price).width + 56 * scale;
      var ph = 104 * scale;
      var px, py = h * 0.62;
      if (t.plate === "left") px = pad;
      else if (t.plate === "right") px = w - pad - pw;
      else px = (w - pw) / 2;
      ctx.fillStyle = t.priceBg;
      roundRect(ctx, px, py, pw, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(state.price, px + pw / 2, py + ph / 2 + 2 * scale);
      ctx.textAlign = "left";
    }

    /* логотип */
    if (logo && opts && opts.logo) {
      var lw = 150 * scale, lh = lw * (logo.naturalHeight / logo.naturalWidth);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(logo, w - pad - lw, h - pad - lh, lw, lh);
      ctx.globalAlpha = 1;
    }

    /* водяной знак */
    if (state.watermark) {
      ctx.font = "600 " + Math.round(30 * scale) + "px ManropeLocal, sans-serif";
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 8 * scale;
      ctx.fillText(state.watermark, w - pad, h - pad - (logo ? 60 * scale : 0));
      ctx.shadowBlur = 0;
      ctx.textAlign = "left";
    }
  }

  /* Сцена = один кадр-сегмент. */
  function renderScene(ctx, sceneIndex, p, w, h) {
    var tpl = state.template;
    var t = TEMPLATES[tpl];
    ctx.save();
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, w, h);

    var kinds = ["kenburns", "zoomout", "vertical", "rotate"];
    var kind = kinds[(kinds.indexOf(state.motion) + sceneIndex) % kinds.length];
    var mp = motionParams(kind, p);
    drawPhoto(ctx, mp, w, h);

    /* мягкая виньетка сверху и снизу для читаемости текста */
    var grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "rgba(0,0,0,0.28)");
    grd.addColorStop(0.35, "rgba(0,0,0,0)");
    grd.addColorStop(0.75, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(0,0,0,0.34)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);

    drawOverlay(ctx, tpl, w, h, { logo: true });
    ctx.restore();
  }

  /* Таймлайн: 3 сцены, переходы между ними. */
  function buildTimeline() {
    var total = state.duration;
    var scenes = 3;
    var trDur = Math.min(0.7, total / (scenes + 2));
    var seg = (total - trDur * (scenes - 1)) / scenes;
    var list = [];
    for (var i = 0; i < scenes; i++) {
      list.push({ start: i * (seg + trDur), dur: seg, index: i });
    }
    return { scenes: list, total: total, tr: trDur };
  }

  /* Рисует кадр на указанное время (секунды) в ctx (w×h). */
  function renderAt(ctx, time, w, h) {
    var tl = buildTimeline();
    var cur = tl.scenes[tl.scenes.length - 1];
    for (var i = 0; i < tl.scenes.length; i++) {
      var s = tl.scenes[i];
      if (time >= s.start) { cur = s; break; }
    }
    var p = Math.max(0, Math.min(1, (time - cur.start) / cur.dur));

    var next = tl.scenes[cur.index + 1];
    var trStart = cur.start + cur.dur;
    if (next && time >= trStart && state.transition !== "fade") {
      var tp = Math.min(1, (time - trStart) / tl.tr);
      renderScene(ctx, cur.index, p, w, h);
      /* второй слой */
      bCanvas.width = w; bCanvas.height = h;
      renderScene(bCtx, next.index, 0, w, h);
      ctx.save();
      if (state.transition === "slide") {
        ctx.translate((1 - tp) * w, 0);
      } else {
        var zs = 1 + 0.18 * tp;
        ctx.translate(w / 2, h / 2);
        ctx.scale(zs, zs);
        ctx.translate(-w / 2, -h / 2);
      }
      ctx.globalAlpha = tp;
      ctx.drawImage(bCanvas, 0, 0);
      ctx.restore();
      return;
    }
    if (next && time >= trStart) {
      /* fade: доходим до конца первой сцены и плавно открываем вторую */
      renderScene(ctx, cur.index, p, w, h);
      var tp2 = Math.min(1, (time - trStart) / tl.tr);
      bCanvas.width = w; bCanvas.height = h;
      renderScene(bCtx, next.index, 0, w, h);
      ctx.save();
      ctx.globalAlpha = tp2;
      ctx.drawImage(bCanvas, 0, 0);
      ctx.restore();
      return;
    }
    renderScene(ctx, cur.index, p, w, h);
  }

  function drawPreviewFrame() {
    var cv = $("preview");
    if (!cv) return;
    var ctx = cv.getContext("2d");
    renderAt(ctx, 0, cv.width, cv.height);
  }

  /* ---------------- загрузка изображений ---------------- */
  function loadFile(file, cb) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { setStatus("Это не изображение.", "err"); return; }
    if (file.size > 25 * 1024 * 1024) { setStatus("Файл больше 25 МБ.", "err"); return; }
    var url = URL.createObjectURL(file);
    var el = new Image();
    el.onload = function () {
      URL.revokeObjectURL(url);
      cb(el);
    };
    el.onerror = function () {
      URL.revokeObjectURL(url);
      setStatus("Не удалось прочитать изображение.", "err");
    };
    el.src = url;
  }

  function onPhoto(file) {
    loadFile(file, function (el) {
      img = el;
      drawPreviewFrame();
      setStatus("Фото загружено. Настройте движение и нажмите «Собрать MP4».", "ok");
    });
  }

  /* ---------------- экспорт видео ---------------- */
  function exportVideo() {
    if (!img) { setStatus("Сначала загрузите фото товара.", "err"); return; }
    if (typeof MediaRecorder === "undefined") { setStatus("Браузер не умеет записывать видео. Скачайте PNG-превью.", "err"); return; }
    if (playing) return;

    var mime = pickMime();
    if (!mime) { setStatus("Браузер не поддерживает запись видео. Скачайте PNG-превью.", "err"); return; }

    var q = state.quality === 720 ? 720 : 1080;
    var w = q, h = Math.round(q * 16 / 9);
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    var ctx = cv.getContext("2d");

    var stream = cv.captureStream(0);
    var track = stream.getVideoTracks()[0];
    var rec;
    try {
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: q === 1080 ? 8e6 : 4e6 });
    } catch (e) {
      setStatus("Не удалось начать запись: " + e.message, "err");
      return;
    }
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      var blob = new Blob(chunks, { type: mime.split(";")[0] });
      var isMp4 = blob.type.indexOf("mp4") >= 0;
      var name = "video-cover-" + (isMp4 ? "wb-ozon.mp4" : "wb-ozon.webm");
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      playing = false;
      $("progress-wrap").hidden = true;
      setStatus("Готово: " + name + " (" + (blob.size / 1048576).toFixed(1) + " МБ). Без звука — так требуют WB и Ozon.", "ok");
      drawPreviewFrame();
    };

    var fps = 30;
    var total = state.duration;
    var frames = Math.round(total * fps);
    var start = performance.now();
    playing = true;
    $("progress-wrap").hidden = false;
    setStatus("Собираем видео…");
    rec.start();

    function step() {
      if (!playing) return;
      var elapsed = (performance.now() - start) / 1000;
      var frame = Math.min(frames, Math.round(elapsed * fps));
      var t = frame / fps;
      renderAt(ctx, t, w, h);
      if (track.requestFrame) track.requestFrame();
      $("progress").style.width = (100 * t / total).toFixed(1) + "%";
      if (frame >= frames) {
        playing = false;
        try { rec.stop(); } catch (e) {}
        return;
      }
      setTimeout(step, 1000 / fps);
    }
    step();
  }

  /* ---------------- экспорт PNG ---------------- */
  function exportPng() {
    if (!img) { setStatus("Сначала загрузите фото товара.", "err"); return; }
    var cv = document.createElement("canvas");
    cv.width = 900; cv.height = 1200;
    var ctx = cv.getContext("2d");
    /* Кадр из вертикального ролика, обрезанный под 3:4 */
    var tmp = document.createElement("canvas");
    tmp.width = 1080; tmp.height = 1920;
    renderAt(tmp.getContext("2d"), 0, 1080, 1920);
    var srcH = 1200;
    var srcY = Math.round((1920 - srcH) / 2);
    ctx.drawImage(tmp, 0, srcY, 1080, srcH, 0, 0, 900, 1200);
    cv.toBlob(function (blob) {
      if (!blob) { setStatus("Не удалось сохранить PNG.", "err"); return; }
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "video-cover-preview-900x1200.png";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
      setStatus("PNG 900×1200 сохранён — это размер превью карточки WB и Ozon.", "ok");
    }, "image/png");
  }

  /* ---------------- оплата ---------------- */
  function apiPost(path, body) {
    return fetch(PAY_HOST + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw new Error((d && d.detail) || ("HTTP " + r.status));
        return d;
      });
    });
  }
  function apiGet(path) {
    return fetch(PAY_HOST + path, { headers: { "Accept": "application/json" } }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw new Error((d && d.detail) || ("HTTP " + r.status));
        return d;
      });
    });
  }

  function renderPayBox(data) {
    var box = $("pay-box");
    if (!box) return;
    var plan = PLANS[data.plan] || { name: "Видео-обложки", price: data.amount, days: data.days };
    var pay = data.payment || {};
    box.innerHTML =
      '<h3>Оплата подписки «' + esc(plan.name) + '»</h3>' +
      '<ul class="res-list">' +
      '<li><span>Сумма к оплате</span><b>' + esc(String(data.amount || plan.price)) + " ₽</b></li>" +
      '<li><span>Срок доступа</span><b>' + esc(String(data.days || plan.days)) + " дн.</b></li>" +
      '<li><span>Карта (Т-Банк)</span><b>' + esc(pay.card || "2200 7021 8002 0617") + "</b></li>" +
      '<li><span>ИНН получателя</span><b>' + esc(pay.inn || "410225542401") + "</b></li>" +
      '<li><span>Получатель</span><b>' + esc(pay.recipient || "Каспухский Андрей Игоревич") + "</b></li>" +
      "</ul>" +
      '<p class="note">Оплата на карту, доступ активирую вручную. Чек самозанятого выдаю в «Мой налог» и присылаю на почту.</p>' +
      '<p class="muted">Ваш лицензионный ключ: <b id="pay-key">' + esc(data.license || "") + "</b>. " +
      "Пришлите его в Telegram @Andrik4444 после оплаты — подтвержу перевод и включу доступ.</p>" +
      '<p class="muted">Возврат — по первому запросу в течение 7 дней.</p>';
    box.hidden = false;
  }

  function bindPay() {
    var form = $("pay-form");
    if (!form) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = ($("pay-email").value || "").trim().toLowerCase();
      var planId = $("pay-plan").value;
      var contact = ($("pay-contact").value || "").trim();
      if (!contact) { setPayStatus("Укажите Telegram или телефон — через него подтвержу оплату.", "err"); return; }
      if (!$("pay-consent").checked) { setPayStatus("Отметьте согласие на обработку данных.", "err"); return; }
      if (!email || email.indexOf("@") === -1) { setPayStatus("Укажите корректную почту.", "err"); return; }
      if (!PLANS[planId]) { setPayStatus("Выберите тариф.", "err"); return; }
      setPayStatus("Создаём заявку…");
      $("pay-box").hidden = true;
      apiPost("/pay/request", { email: email, plan: planId, app: "video" }).then(function (data) {
        state.license = String(data.license || "").trim().toUpperCase();
        state.email = email;
        save();
        renderPayBox(data);
        setPayStatus("Готово. Оплатите по реквизитам и пришлите ключ в Telegram @Andrik4444.", "ok");
        notifyTracker(email, planId, contact);
      }).catch(function (err) {
        setPayStatus("Не удалось создать заявку (" + (err && err.message ? err.message : "ошибка") +
          "). Напишите в Telegram @Andrik4444 или повторите через минуту.", "err");
      });
    });
  }

  function notifyTracker(email, planId, contact) {
    try {
      var body = new URLSearchParams();
      body.set("offer_id", "svc-video");
      body.set("sub1", "video");
      body.set("source", "landing");
      body.set("task", "Подписка Видео-обложки");
      body.set("email", email);
      body.set("plan", planId);
      body.set("phone", contact || "");
      body.set("path", location.pathname);
      fetch(TRACKER, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: body.toString()
      }).catch(function () {});
    } catch (e) {}
  }

  function bindKey() {
    var form = $("key-form");
    if (!form) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = ($("key-email").value || "").trim().toLowerCase();
      var license = ($("key-license").value || "").trim().toUpperCase();
      if (!email || !license) { setKeyStatus("Введите почту и ключ.", "err"); return; }
      setKeyStatus("Проверяем ключ…");
      apiGet("/pay/check?email=" + encodeURIComponent(email) + "&license=" + encodeURIComponent(license))
        .then(function (data) {
          var ok = data && (data.active === 1 || data.active === true || data.valid === true || data.ok === true);
          if (ok) {
            state.license = license;
            state.email = email;
            save();
            setKeyStatus("Доступ активирован. Спасибо!", "ok");
            updateBadge();
          } else {
            setKeyStatus("Ключ не найден или срок истёк. Проверьте почту и ключ.", "err");
          }
        })
        .catch(function (err) {
          setKeyStatus("Ошибка проверки: " + (err && err.message ? err.message : "сеть недоступна"), "err");
        });
    });
  }

  function updateBadge() {
    var b = $("badge");
    if (!b) return;
    if (state.license) {
      b.textContent = "Доступ активен";
      b.className = "license-badge";
    } else {
      b.textContent = "Подписка не оформлена";
      b.className = "license-badge off";
    }
  }

  /* ---------------- интерфейс ---------------- */
  function bindChips(containerId, key, after) {
    var box = $(containerId);
    if (!box) return;
    box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-" + key + "]");
      if (!b) return;
      var val = b.getAttribute("data-" + key);
      state[key] = val;
      Array.prototype.forEach.call(box.querySelectorAll("[data-" + key + "]"), function (x) {
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      save();
      drawPreviewFrame();
      if (after) after(val);
    });
  }

  function syncChips() {
    [["templates", "template"], ["motions", "motion"], ["transitions", "transition"]].forEach(function (pair) {
      var box = $(pair[0]);
      if (!box) return;
      Array.prototype.forEach.call(box.querySelectorAll("[data-" + pair[1] + "]"), function (x) {
        x.setAttribute("aria-pressed", x.getAttribute("data-" + pair[1]) === state[pair[1]] ? "true" : "false");
      });
    });
  }

  function bindInputs() {
    [["title", "title"], ["price", "price"], ["watermark", "watermark"]].forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) return;
      el.value = state[pair[0]] || "";
      el.addEventListener("input", function () {
        state[pair[0]] = el.value;
        save();
        drawPreviewFrame();
      });
    });
    var dur = $("duration");
    if (dur) {
      dur.value = state.duration;
      dur.addEventListener("input", function () {
        state.duration = Math.max(3, Math.min(15, parseInt(dur.value, 10) || 8));
        save();
      });
    }
    var q = $("quality");
    if (q) {
      q.value = String(state.quality);
      q.addEventListener("change", function () {
        state.quality = parseInt(q.value, 10) === 720 ? 720 : 1080;
        save();
      });
    }
  }

  function bindUpload() {
    var file = $("file"), drop = $("drop"), logo = $("logo");
    if (file) file.addEventListener("change", function () { onPhoto(file.files[0]); });
    if (drop) {
      drop.addEventListener("click", function () { file.click(); });
      drop.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); file.click(); }
      });
      ["dragenter", "dragover"].forEach(function (e) {
        drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add("over"); });
      });
      ["dragleave", "drop"].forEach(function (e) {
        drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.remove("over"); });
      });
      drop.addEventListener("drop", function (ev) {
        var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (f) onPhoto(f);
      });
    }
    if (logo) {
      logo.addEventListener("change", function () {
        loadFile(logo.files[0], function (el) {
          logo = el;
          drawPreviewFrame();
          setStatus("Логотип добавлен.", "ok");
        });
      });
    }
  }

  function bindButtons() {
    var t = $("theme-toggle");
    if (t) t.addEventListener("click", function () {
      var cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(cur);
      drawPreviewFrame();
    });
    var r = $("btn-render");
    if (r) r.addEventListener("click", exportVideo);
    var p = $("btn-png");
    if (p) p.addEventListener("click", exportPng);
    Array.prototype.forEach.call(document.querySelectorAll("[data-buy]"), function (b) {
      b.addEventListener("click", function () {
        var sel = $("pay-plan");
        if (sel) sel.value = b.getAttribute("data-buy");
        var sec = $("pay");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        var em = $("pay-email");
        if (em && !em.value) em.focus();
      });
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    load();
    initTheme();
    syncChips();
    bindInputs();
    bindChips("templates", "template");
    bindChips("motions", "motion");
    bindChips("transitions", "transition");
    bindUpload();
    bindButtons();
    bindPay();
    bindKey();
    updateBadge();
    var cv = $("preview");
    if (cv) {
      cv.width = 1080; cv.height = 1920;
      drawPreviewFrame();
    }
    var em = $("pay-email"); if (em && state.email) em.value = state.email;
    var kl = $("key-license"); if (kl && state.license) kl.value = state.license;
    var ke = $("key-email"); if (ke && state.email) ke.value = state.email;
    // Демо-режим: /video/?demo=1 — сразу подставляет пример фото товара.
    try {
      if (/[?&]demo=1/.test(location.search)) {
        var demo = new Image();
        demo.onload = function () {
          img = demo;
          drawPreviewFrame();
          setStatus("Демо-фото загружено. Загрузите своё фото или нажмите «Собрать MP4».", "ok");
        };
        demo.onerror = function () {};
        demo.src = "img/demo-product.jpg";
      }
    } catch (e) {}
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
