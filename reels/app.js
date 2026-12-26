/* Reels-редактор: вертикальный монтаж 1080×1920 целиком в браузере. */
(function () {
  "use strict";

  var PAY_HOST = "https://kartograf-pay.spru.run";
  var TRACKER = "https://fcn-tracker-495.spru.run/lead";
  var OFFER = "svc-reels";
  var STORE_KEY = "reels-editor-state-v1";

  var PLANS = {
    reels: { name: "Reels-редактор — 30 дней", price: 990, days: 30 },
    reels_year: { name: "Reels-редактор — 365 дней", price: 8900, days: 365 }
  };

  var W = 1080, H = 1920, FPS = 30;

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("canvas"), ctx = canvas.getContext("2d");

  var video = document.createElement("video");
  video.playsInline = true; video.muted = false; video.crossOrigin = "anonymous";
  var img = new Image();

  var state = {
    kind: null,          // "video" | "photo"
    src: "", name: "", duration: 0,
    clips: [],           // [{s,e}] куски исходника
    zoom: 1.08, template: "clean", wm: "", logo: null,
    hook: "", hookSub: "", captions: [], music: "", musicVol: 0.12, voiceVol: 1,
    safe: false, email: "", license: "", playing: false
  };

  var audioCtx = null, voiceGain = null, musicGain = null, musicEl = null, dest = null;
  var recorder = null, chunks = [], rafId = 0;

  /* ---------- утилиты ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function fmt(t) {
    t = Math.max(0, t || 0);
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      ["hook", "hookSub", "template", "wm", "music", "email", "license"].forEach(function (k) {
        if (typeof d[k] === "string" && d[k]) state[k] = d[k];
      });
      ["zoom", "musicVol", "voiceVol"].forEach(function (k) {
        if (typeof d[k] === "number") state[k] = d[k];
      });
      if (Array.isArray(d.captions)) state.captions = d.captions;
    } catch (e) { /* повреждённое состояние игнорируем */ }
  }
  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        hook: state.hook, hookSub: state.hookSub, template: state.template, wm: state.wm,
        music: state.music, zoom: state.zoom, musicVol: state.musicVol, voiceVol: state.voiceVol,
        captions: state.captions, email: state.email, license: state.license
      }));
    } catch (e) { /* приватный режим */ }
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

  /* ---------- разметка каптионов ---------- */
  function parseCaption(text) {
    var parts = [], re = /\*\*(.+?)\*\*/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parts.push({ t: text.slice(last, m.index), a: false });
      parts.push({ t: m[1], a: true });
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ t: text.slice(last), a: false });
    if (!parts.length) parts.push({ t: text, a: false });
    return parts;
  }

  /* ---------- отрисовка кадра ---------- */
  var TEMPLATES = {
    clean: { top: null, accent: "#FDF7EE" },
    wb: { top: { bg: "#7B2AE8", text: "WILDBERRIES" }, accent: "#FFFFFF" },
    ozon: { top: { bg: "#005BFF", text: "OZON" }, accent: "#FFFFFF" },
    tiktok: { top: { bg: "#000000", text: "TIKTOK" }, accent: "#25F4EE" }
  };

  function drawCover(ctx2, src, sw, sh, zoom) {
    var z = zoom || 1;
    var scale = Math.max(W / sw, H / sh) * z;
    var dw = sw * scale, dh = sh * scale;
    ctx2.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  function wrapText(ctx2, text, maxWidth) {
    var words = String(text).split(/\s+/), lines = [], cur = "";
    words.forEach(function (w) {
      var t = cur ? cur + " " + w : w;
      if (ctx2.measureText(t).width > maxWidth && cur) { lines.push(cur); cur = w; }
      else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function drawCaption(ctx2, text, accentHex) {
    var parts = parseCaption(text);
    ctx2.font = "700 68px ManropeLocal, sans-serif";
    var full = parts.map(function (p) { return p.t; }).join("");
    var lines = wrapText(ctx2, full, W - 180);
    // переносим по словам с учётом акцента
    var styled = [], line = [];
    parts.forEach(function (p) {
      p.t.split(/\s+/).forEach(function (w, i, arr) {
        if (!w) return;
        line.push({ t: w, a: p.a });
        var test = line.map(function (x) { return x.t; }).join(" ");
        if (ctx2.measureText(test).width > W - 180 && line.length > 1) {
          styled.push(line); line = [{ t: w, a: p.a }];
        }
      });
    });
    if (line.length) styled.push(line);
    if (!styled.length) return;
    var lh = 86, total = styled.length * lh;
    var y = H - 620 - total + lh - 20;
    styled.forEach(function (ln, i) {
      var yy = y + i * lh;
      ctx2.textBaseline = "alphabetic";
      var wsum = 0;
      ln.forEach(function (w) { wsum += ctx2.measureText(w.t).width + 16; });
      var x = (W - wsum) / 2;
      ctx2.fillStyle = "rgba(0,0,0,.45)";
      ln.forEach(function (w) {
        var ww = ctx2.measureText(w.t).width;
        ctx2.fillText(w.t, x + 8, yy + 5);
        x += ww + 16;
      });
      x = (W - wsum) / 2;
      ln.forEach(function (w) {
        var ww = ctx2.measureText(w.t).width;
        ctx2.fillStyle = w.a ? "#FFD34D" : "#FFFFFF";
        ctx2.fillText(w.t, x, yy);
        x += ww + 16;
      });
    });
  }

  function drawFrame(src, sw, sh, timeInClip, zoom) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1512"; ctx.fillRect(0, 0, W, H);
    if (src) drawCover(ctx, src, sw, sh, zoom);

    var tpl = TEMPLATES[state.template] || TEMPLATES.clean;
    if (tpl.top) {
      ctx.fillStyle = tpl.top.bg;
      ctx.fillRect(0, 0, W, 120);
      ctx.fillStyle = "#fff";
      ctx.font = "700 56px UnboundedLocal, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(tpl.top.text, 60, 62);
    }

    if (timeInClip < 3 && (state.hook || state.hookSub)) {
      var fade = Math.min(1, timeInClip / 0.35) * Math.min(1, Math.max(0, (3 - timeInClip) / 0.5));
      ctx.globalAlpha = Math.max(0, fade);
      ctx.textBaseline = "alphabetic";
      if (state.hook) {
        ctx.font = "700 96px UnboundedLocal, sans-serif";
        var lines = wrapText(ctx, state.hook, W - 140);
        var y = 300;
        lines.forEach(function (l) {
          ctx.fillStyle = "rgba(0,0,0,.5)";
          ctx.fillText(l, 74, y + 6);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillText(l, 70, y);
          y += 104;
        });
      }
      if (state.hookSub) {
        ctx.font = "600 52px ManropeLocal, sans-serif";
        ctx.fillStyle = "rgba(0,0,0,.5)";
        ctx.fillText(state.hookSub, 76, y + 52);
        ctx.fillStyle = "#FFE2D6";
        ctx.fillText(state.hookSub, 72, y + 48);
      }
      ctx.globalAlpha = 1;
    }

    var capText = captionForTime(timeInClip);
    if (capText) drawCaption(ctx, capText, tpl.accent);

    if (state.wm) {
      ctx.font = "700 40px ManropeLocal, sans-serif";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(0,0,0,.4)";
      ctx.fillText(state.wm, 62, 152);
      ctx.fillStyle = "rgba(255,255,255,.92)";
      ctx.fillText(state.wm, 58, 148);
    }
    if (state.logo) {
      var lw = state.logo.width * 0.22;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(state.logo, W - lw - 56, 140, lw, state.logo.height * 0.22);
      ctx.globalAlpha = 1;
    }
    if (state.safe) {
      ctx.strokeStyle = "rgba(255,211,77,.85)"; ctx.lineWidth = 4; ctx.setLineDash([16, 12]);
      ctx.strokeRect(80, 200, W - 160, H - 520);
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255,211,77,.9)"; ctx.font = "600 32px ManropeLocal, sans-serif";
      ctx.fillText("безопасная зона", 92, 170);
    }
  }

  /* ---------- таймлайн ---------- */
  function totalDuration() {
    return state.clips.reduce(function (a, c) { return a + (c.e - c.s); }, 0);
  }
  function captionForTime(t) {
    var acc = 0;
    for (var i = 0; i < state.clips.length; i++) {
      var len = state.clips[i].e - state.clips[i].s;
      if (t < acc + len) {
        var idx = Math.floor(i * state.captions.length / Math.max(1, state.clips.length));
        return state.captions[idx] || "";
      }
      acc += len;
    }
    return state.captions[state.captions.length - 1] || "";
  }
  function renderTimeline() {
    var box = $("timeline");
    box.innerHTML = state.clips.map(function (c, i) {
      return '<span class="seg">Кусок ' + (i + 1) + ': ' + c.s.toFixed(1) + "–" + c.e.toFixed(1) + " c</span>";
    }).join("");
    $("cuts-meta").textContent = state.clips.length
      ? "Кусок за куском: " + state.clips.map(function (c) { return c.s.toFixed(1) + "–" + c.e.toFixed(1); }).join(" → ") + " с. Всего " + totalDuration().toFixed(1) + " с."
      : "Кусок за куском: 0.0 с → 3.0 с.";
  }

  /* ---------- загрузка исходника ---------- */
  function setSrcMeta(txt) { $("src-meta").textContent = txt; }

  function loadFile(file) {
    if (!file) return;
    var url = URL.createObjectURL(file);
    state.src = url; state.name = file.name; state.clips = []; state.kind = null;
    if (file.type.indexOf("video") === 0) {
      video.src = url; video.load();
      video.onloadedmetadata = function () {
        state.kind = "video"; state.duration = video.duration || 0;
        state.clips = [{ s: 0, e: Math.min(state.duration, 3) }];
        setSrcMeta(file.name + " · " + video.videoWidth + "×" + video.videoHeight + " · " + state.duration.toFixed(1) + " с");
        renderTimeline(); renderCurrent();
      };
      video.onerror = function () {
        setSrcMeta("Не удалось прочитать видео. Попробуйте MP4 (H.264).");
      };
    } else {
      img.onload = function () {
        state.kind = "photo"; state.duration = 8; state.clips = [{ s: 0, e: 8 }];
        setSrcMeta(file.name + " · " + img.naturalWidth + "×" + img.naturalHeight + " · фото 8 с");
        renderTimeline(); renderCurrent();
      };
      img.onerror = function () { setSrcMeta("Не удалось прочитать изображение."); };
      img.src = url;
    }
    $("stage-msg").hidden = true;
  }

  function loadDemo() {
    loadFile2("/reels/img/demo-photo.jpg", "Демо-кадр", "photo");
    state.hook = "3 способа продать быстрее";
    state.hookSub = "Собираем вертикальный ролик за 5 минут";
    state.captions = ["Показываем товар крупно", "**Цена** без перегруза", "Отзывы покупателей", "**Осталось** 12 штук"];
    state.template = "wb";
    state.zoom = 1.12;
    state.wm = "Ваш канал";
    syncInputs(); renderTimeline(); renderCurrent();
  }
  function loadFile2(url, label, kind) {
    img.onload = function () {
      state.kind = "photo"; state.src = url; state.name = label; state.duration = 8;
      state.clips = [{ s: 0, e: 8 }];
      setSrcMeta(label + " · 1080×1920 · фото 8 с");
      $("stage-msg").hidden = true;
      renderTimeline(); renderCurrent();
    };
    img.src = url;
  }

  /* ---------- анализ движения ---------- */
  function analyzeMotion() {
    if (state.kind !== "video") {
      $("cuts-meta").textContent = "Анализ движения работает только с видео.";
      return;
    }
    var step = 0.35, len = Number($("cut-len").value), dur = state.duration;
    var probe = document.createElement("canvas");
    probe.width = 64; probe.height = 114;
    var pctx = probe.getContext("2d", { willReadFrequently: true });
    var times = [], prev = null, diffs = [], i, t;
    for (t = 0; t < Math.min(dur, 60); t += step) times.push(t);

    var idx = 0;
    function next() {
      if (idx >= times.length) { finish(); return; }
      var tt = times[idx++];
      video.onseeked = function () {
        video.onseeked = null;
        pctx.drawImage(video, 0, 0, 64, 114);
        var d = pctx.getImageData(0, 0, 64, 114).data;
        if (prev) {
          var sum = 0;
          for (var k = 0; k < d.length; k += 4) {
            sum += Math.abs(d[k] - prev[k]) + Math.abs(d[k + 1] - prev[k + 1]) + Math.abs(d[k + 2] - prev[k + 2]);
          }
          diffs.push({ t: tt, v: sum / (64 * 114 * 3) });
        }
        prev = d;
        setTimeout(next, 0);
      };
      video.currentTime = tt;
    }
    function finish() {
      if (!diffs.length) { $("cuts-meta").textContent = "Не удалось проанализировать кадры."; return; }
      var vals = diffs.map(function (x) { return x.v; }).sort(function (a, b) { return a - b; });
      var med = vals[Math.floor(vals.length / 2)] || 1;
      var thresh = Math.max(med * 2.2, 8);
      var cuts = [0];
      diffs.forEach(function (x) {
        if (x.v > thresh && x.t - cuts[cuts.length - 1] >= len * 0.8) cuts.push(x.t);
      });
      var clips = [];
      for (var j = 0; j < cuts.length; j++) {
        var s = cuts[j];
        var e = Math.min(dur, s + len);
        if (dur - e < len * 0.5 && clips.length) { clips[clips.length - 1].e = dur; break; }
        clips.push({ s: s, e: e });
      }
      if (!clips.length) clips = [{ s: 0, e: Math.min(dur, len) }];
      state.clips = clips;
      renderTimeline();
      $("cuts-meta").textContent = "Готово: " + clips.length + " кусков по движению, длина " + len.toFixed(1) + " с.";
    }
    $("cuts-meta").textContent = "Анализирую кадры…";
    next();
  }

  /* ---------- воспроизведение / превью ---------- */
  function clipAt(timelineT) {
    var acc = 0;
    for (var i = 0; i < state.clips.length; i++) {
      var len = state.clips[i].e - state.clips[i].s;
      if (timelineT < acc + len) return { clip: state.clips[i], t: timelineT - acc, index: i };
      acc += len;
    }
    var last = state.clips[state.clips.length - 1];
    return last ? { clip: last, t: (last.e - last.s), index: state.clips.length - 1 } : null;
  }

  function renderCurrent() {
    if (!state.kind) return;
    if (state.kind === "photo") {
      drawFrame(img, img.naturalWidth || 1080, img.naturalHeight || 1920, 0, state.zoom);
      $("time-meta").textContent = "00:00 / " + fmt(totalDuration());
      return;
    }
    var info = clipAt(0);
    if (!info) return;
    video.currentTime = info.clip.s;
    video.onseeked = function () {
      video.onseeked = null;
      drawFrame(video, video.videoWidth, video.videoHeight, 0, state.zoom);
    };
  }

  function ensureAudio() {
    if (audioCtx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    dest = audioCtx.createMediaStreamDestination();
    voiceGain = audioCtx.createGain();
    voiceGain.gain.value = state.voiceVol;
    var comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    voiceGain.connect(comp); comp.connect(dest);
    try { audioCtx.createMediaElementSource(video).connect(voiceGain); } catch (e) { /* повтор */ }
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(dest);
    musicEl = new Audio();
    musicEl.loop = true; musicEl.crossOrigin = "anonymous";
    musicEl.addEventListener("canplaythrough", function () {
      if (state.music) { musicEl.src = state.music; musicEl.play().catch(function () {}); }
    });
    musicEl.addEventListener("error", function () { /* музыка не критична */ });
  }

  function applyMusic() {
    if (!musicEl) return;
    if (state.music) {
      if (musicEl.src.indexOf(state.music) < 0) musicEl.src = state.music;
      musicGain.gain.setTargetAtTime(state.musicVol, audioCtx.currentTime, 0.05);
      musicEl.play().catch(function () {});
    } else {
      musicGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
      musicEl.pause();
    }
  }

  function startPlayback(onEnd) {
    if (!state.kind) return;
    ensureAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    state.playing = true;
    var idx = 0;
    function playClip() {
      if (idx >= state.clips.length) { stopPlayback(); if (onEnd) onEnd(); return; }
      var c = state.clips[idx++];
      video.currentTime = c.s;
      video.onseeked = function () {
        video.onseeked = null;
        video.play().catch(function () {});
      };
      video.onended = playClip;
    }
    video.ontimeupdate = function () {
      if (!state.playing) return;
      var c = state.clips[Math.min(state.clips.length - 1, idx - 1)];
      if (!c) return;
      if (video.currentTime >= c.e - 0.02) {
        video.pause();
        if (idx >= state.clips.length) { stopPlayback(); if (onEnd) onEnd(); }
        else playClip();
        return;
      }
      var acc = 0;
      for (var i = 0; i < idx - 1; i++) acc += state.clips[i].e - state.clips[i].s;
      drawFrame(video, video.videoWidth, video.videoHeight, acc + (video.currentTime - c.s), state.zoom);
      $("time-meta").textContent = fmt(acc + (video.currentTime - c.s)) + " / " + fmt(totalDuration());
    };
    playClip();
  }

  function stopPlayback() {
    state.playing = false;
    try { video.pause(); } catch (e) {}
    if (musicEl) musicEl.pause();
  }

  /* ---------- экспорт ---------- */
  function pickMime() {
    var cands = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    for (var i = 0; i < cands.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(cands[i])) return cands[i];
    }
    return "";
  }

  function exportVideo() {
    if (!state.kind) { $("export-meta").textContent = "Сначала загрузите исходник."; return; }
    var mime = pickMime();
    if (!mime) { $("export-meta").textContent = "Браузер не умеет записывать видео."; return; }
    ensureAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    applyMusic();
    voiceGain.gain.value = state.voiceVol;

    var stream = canvas.captureStream(FPS);
    if (dest) dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
    } catch (e) {
      recorder = new MediaRecorder(stream);
    }
    chunks = [];
    recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = function () {
      var blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      var ext = (recorder.mimeType || "").indexOf("mp4") >= 0 ? "mp4" : "webm";
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "reels-" + Date.now() + "." + ext;
      document.body.appendChild(a); a.click(); a.remove();
      $("export-meta").textContent = "Готово: " + ext.toUpperCase() + ", " + (blob.size / 1048576).toFixed(1) + " МБ. Файл сохранён в загрузки.";
      $("progress").hidden = true;
      track("reels_export_" + ext);
    };
    recorder.start(200);
    $("progress").hidden = false;
    $("progress-bar").style.width = "0%";
    var total = totalDuration() || 1;
    var timer = setInterval(function () {
      var p = Math.min(95, (parseFloat($("progress-bar").style.width || "0") || 0) + 1.5);
      $("progress-bar").style.width = p + "%";
    }, 400);
    startPlayback(function () {
      clearInterval(timer);
      $("progress-bar").style.width = "100%";
      setTimeout(function () { if (recorder && recorder.state !== "inactive") recorder.stop(); }, 400);
    });
    $("export-meta").textContent = "Записываю в реальном времени, примерно " + total.toFixed(1) + " с.";
  }

  function exportPng() {
    if (!state.kind) { $("export-meta").textContent = "Сначала загрузите исходник."; return; }
    var out = document.createElement("canvas");
    out.width = 900; out.height = 1200;
    var octx = out.getContext("2d");
    octx.fillStyle = "#0d1512"; octx.fillRect(0, 0, 900, 1200);
    var sw, sh, src;
    if (state.kind === "photo") { src = img; sw = img.naturalWidth; sh = img.naturalHeight; }
    else { src = video; sw = video.videoWidth; sh = video.videoHeight; }
    var scale = Math.max(900 / sw, 1200 / sh) * state.zoom;
    var dw = sw * scale, dh = sh * scale;
    octx.drawImage(src, (900 - dw) / 2, (1200 - dh) / 2, dw, dh);
    out.toBlob(function (blob) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "reels-preview-900x1200.png";
      document.body.appendChild(a); a.click(); a.remove();
      $("export-meta").textContent = "Превью PNG 900×1200 сохранено.";
    }, "image/png");
  }

  /* ---------- OCR (Tesseract, локально) ---------- */
  var OCR_BASE = "/npd/ocr";
  var ocrWorker = null;
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  function getOcrWorker() {
    if (ocrWorker) return Promise.resolve(ocrWorker);
    var lib = window.Tesseract
      ? Promise.resolve(window.Tesseract)
      : loadScript(OCR_BASE + "/tesseract.min.js").then(function () { return window.Tesseract; });
    return lib.then(function (T) {
      return T.createWorker("rus", 1, {
        workerPath: OCR_BASE + "/worker.min.js",
        corePath: OCR_BASE + "/",
        langPath: OCR_BASE + "/"
      });
    }).then(function (w) { ocrWorker = w; return w; });
  }

  function ocrFrame() {
    var meta = $("ocr-meta");
    meta.textContent = "\u041e\u043f\u043e\u0437\u043d\u0430\u044e\u2026";
    getOcrWorker().then(function (w) { runOcr(w); })
      .catch(function () { meta.textContent = "OCR \u043d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c."; });
  }

  function runOcr(worker) {
    var meta = $("ocr-meta");
    if (!worker) { meta.textContent = "\u041d\u0435\u0442 \u043b\u043e\u043a\u0430\u043b\u044c\u043d\u043e\u0433\u043e OCR."; return; }
    var shot = document.createElement("canvas");
    shot.width = 720; shot.height = 1280;
    var sctx = shot.getContext("2d");
    var src = state.kind === "photo" ? img : video;
    var sw = state.kind === "photo" ? img.naturalWidth : video.videoWidth;
    var sh = state.kind === "photo" ? img.naturalHeight : video.videoHeight;
    sctx.drawImage(src, 0, 0, 720, 1280, 0, 0, 720, 1280);
    worker.recognize(shot).then(function (r) {
      var txt = (r && r.data && r.data.text || "").replace(/\s+/g, " ").trim();
      meta.textContent = txt ? "\u0420\u0430\u0441\u043f\u043e\u0437\u043d\u0430\u043d\u043e: " + txt.slice(0, 80) : "\u0422\u0435\u043a\u0441\u0442 \u0432 \u043a\u0430\u0434\u0440\u0435 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d.";
      if (txt) {
        var box = $("captions");
        if (!box.value.trim()) box.value = txt;
        syncInputs();
      }
    }).catch(function () { meta.textContent = "OCR \u043d\u0435 \u0443\u0434\u0430\u043b\u0441\u044f."; });
  }

  /* ---------- оплата ---------- */
  function setPayStatus(t, cls) {
    var el = $("pay-status"); el.textContent = t; el.className = "meta" + (cls ? " " + cls : "");
  }
  function showPay(plan) {
    $("pay").hidden = false;
    $("pay-plan").value = PLANS[plan] ? plan : "reels";
    $("pay").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function buy() {
    var plan = $("pay-plan").value;
    var email = $("pay-email").value.trim().toLowerCase();
    var contact = $("pay-contact").value.trim();
    if (!email || email.indexOf("@") < 0) { setPayStatus("Укажите почту для ключа.", "err"); return; }
    if (!$("pay-consent").checked) { setPayStatus("Отметьте согласие на обработку данных.", "err"); return; }
    setPayStatus("Готовлю заявку…");
    apiPost("/pay/request", { email: email, plan: plan, app: "reels" }).then(function (data) {
      if (!data || data.error) { setPayStatus("Ошибка: " + (data && data.error ? data.error : "нет ответа сервера"), "err"); return; }
      state.license = String(data.license || "").toUpperCase();
      state.email = email; saveState(); setLicenseBadge(true);
      var pay = data.payment || {};
      $("pay-details").hidden = false;
      $("pay-details").innerHTML =
        '<p>Сумма: <b>' + esc(data.amount) + " ₽</b>, тариф: " + esc(data.plan_name || plan) + ", доступ " + esc(data.days) + " дн.</p>" +
        '<ul><li><span>Карта (Т-Банк)</span><b>' + esc(pay.card || "") + "</b></li>" +
        '<li><span>ИНН получателя</span><b>' + esc(pay.inn || "") + "</b></li>" +
        '<li><span>Получатель</span><b>' + esc(pay.recipient || "") + "</b></li></ul>" +
        '<p>Ключ: <b id="pay-key">' + esc(data.license) + "</b>. Введите его в форме активации на этой же странице.</p>";
      setPayStatus("Оплатите по реквизитам и активируйте ключ.");
      track("reels_pay_request");
    }).catch(function () { setPayStatus("Сервер оплаты недоступен. Попробуйте позже.", "err"); });
  }
  function activate() {
    var email = $("key-email").value.trim().toLowerCase();
    var lic = $("key-license").value.trim().toUpperCase();
    if (!email || !lic) { $("key-status").textContent = "Введите почту и ключ."; return; }
    $("key-status").textContent = "Проверяю…";
    apiGet("/pay/check?email=" + encodeURIComponent(email) + "&license=" + encodeURIComponent(lic))
      .then(function (d) {
        var ok = d && (d.active === 1 || d.active === true || d.valid === true || d.ok === true);
        if (ok) {
          state.license = lic; state.email = email; saveState(); setLicenseBadge(true);
          $("key-status").textContent = "Готово, доступ открыт до " + (d.expires_at ? fmt(new Date(d.expires_at * 1000).getTime() / 1000) : "—") + ".";
          track("reels_activate");
        } else {
          $("key-status").textContent = "Ключ не найден или не активен.";
        }
      }).catch(function () { $("key-status").textContent = "Сервер недоступен."; });
  }
  function setLicenseBadge(on) {
    var b = $("license-badge");
    b.className = "license-badge " + (on ? "on" : "off");
    b.textContent = on ? "Лицензия активна" : "Без лицензии";
  }

  /* ---------- интерфейс ---------- */
  function syncInputs() {
    $("hook").value = state.hook;
    $("hook-sub").value = state.hookSub;
    $("captions").value = state.captions.join("\n");
    $("template").value = state.template;
    $("wm").value = state.wm;
    $("music").value = state.music;
    $("zoom").value = state.zoom; $("zoom-val").textContent = Number(state.zoom).toFixed(2);
    $("music-vol").value = state.musicVol; $("music-vol-val").textContent = Number(state.musicVol).toFixed(2);
    $("voice-vol").value = state.voiceVol; $("voice-vol-val").textContent = Number(state.voiceVol).toFixed(2);
    $("safe").checked = state.safe;
    if (state.email) $("pay-email").value = state.email;
    if (state.license) $("key-license").value = state.license;
  }

  function bind() {
    var drop = $("drop");
    drop.addEventListener("click", function () { $("file").click(); });
    $("file").addEventListener("change", function (e) { loadFile(e.target.files[0]); });
    ["dragover", "dragenter"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
    });
    $("btn-demo").addEventListener("click", loadDemo);
    $("btn-sample").addEventListener("click", function () {
      $("cut-mode").value = "manual";
      $("cuts-meta").textContent = "Тестовое видео готовится локально (демо-кадр). Загрузите свой файл для полной проверки.";
      loadDemo();
    });

    $("cut-len").addEventListener("input", function () { $("cut-len-val").textContent = Number(this.value).toFixed(1) + " с"; });
    $("btn-analyze").addEventListener("click", analyzeMotion);
    $("btn-clear-cuts").addEventListener("click", function () {
      if (state.kind === "video" && state.duration) state.clips = [{ s: 0, e: Math.min(state.duration, 3) }];
      else state.clips = [{ s: 0, e: 8 }];
      renderTimeline();
    });

    $("hook").addEventListener("input", function () { state.hook = this.value; saveState(); });
    $("hook-sub").addEventListener("input", function () { state.hookSub = this.value; saveState(); });
    $("captions").addEventListener("input", function () {
      state.captions = this.value.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
      saveState();
    });
    $("btn-ocr").addEventListener("click", ocrFrame);

    $("zoom").addEventListener("input", function () {
      state.zoom = Number(this.value); $("zoom-val").textContent = state.zoom.toFixed(2); saveState();
      if (!state.playing) renderCurrent();
    });
    $("music").addEventListener("change", function () { state.music = this.value; saveState(); applyMusic(); });
    $("music-vol").addEventListener("input", function () {
      state.musicVol = Number(this.value); $("music-vol-val").textContent = state.musicVol.toFixed(2); saveState();
      if (musicGain && audioCtx) musicGain.gain.setTargetAtTime(state.musicVol, audioCtx.currentTime, 0.05);
    });
    $("voice-vol").addEventListener("input", function () {
      state.voiceVol = Number(this.value); $("voice-vol-val").textContent = state.voiceVol.toFixed(2); saveState();
      if (voiceGain && audioCtx) voiceGain.gain.setTargetAtTime(state.voiceVol, audioCtx.currentTime, 0.05);
    });
    $("template").addEventListener("change", function () { state.template = this.value; saveState(); if (!state.playing) renderCurrent(); });
    $("wm").addEventListener("input", function () { state.wm = this.value; saveState(); if (!state.playing) renderCurrent(); });
    $("logo").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      var l = new Image();
      l.onload = function () { state.logo = l; if (!state.playing) renderCurrent(); };
      l.src = URL.createObjectURL(f);
    });
    $("safe").addEventListener("change", function () { state.safe = this.checked; if (!state.playing) renderCurrent(); });

    $("btn-play").addEventListener("click", function () {
      if (state.playing) { stopPlayback(); return; }
      startPlayback(null);
    });
    $("btn-stop").addEventListener("click", function () { stopPlayback(); });
    $("btn-export").addEventListener("click", exportVideo);
    $("btn-png").addEventListener("click", exportPng);

    Array.prototype.forEach.call(document.querySelectorAll("[data-buy]"), function (b) {
      b.addEventListener("click", function () { showPay(b.getAttribute("data-buy")); });
    });
    $("btn-pay").addEventListener("click", buy);
    $("btn-key").addEventListener("click", activate);

    window.addEventListener("beforeunload", saveState);
  }

  function init() {
    loadState();
    bind();
    syncInputs();
    setLicenseBadge(!!state.license);
    if (location.search.indexOf("demo=1") >= 0) loadDemo();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/reels/sw.js").catch(function () {});
    }
    // тёмная тема по системе
    var dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }
  document.addEventListener("DOMContentLoaded", init);
})();
