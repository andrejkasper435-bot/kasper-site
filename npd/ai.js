/* Калькулятор НПД — модуль «ИИ-функции» (локально, без внешних API):
   1. Разбор фото чека: Tesseract.js (ворд-файлы лежат в /npd/ocr/) + разбор реквизитов.
   2. Автозаполнение чека из данных калькулятора («Сделать чек»).
   3. График дохода и налога по месяцам (canvas) + экспорт PNG.
   4. Планировщик напоминаний: список, yearly/once, Notification API, экспорт ICS.
   5. Сравнение двух периодов и «сводка для налоговой» в PDF.
   6. Проверка корректности: предупреждения по лимиту, отрицательному налогу, чеку сверх оплаты.
   7. Тёмная тема с сохранением выбора.
   Все данные — в localStorage, на сервер не уходят. */
(function () {
  "use strict";

  var STORE = "npd:ai:v1";
  var LIMIT_YEAR = 2400000;
  var MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

  var state = {
    months: [],          /* [{fiz, legal}] по 12 месяцев */
    reminders: [],       /* [{id, title, date, repeat}] */
    compareA: { income: "", rate: "4" },
    compareB: { income: "", rate: "4" },
    fio: "", inn: ""
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) {
    if (v == null) return NaN;
    var s = String(v).replace(/[\s ]/g, "").replace(",", ".");
    var n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  }
  function money(n) {
    if (!isFinite(n)) return "—";
    var neg = n < 0;
    var a = Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (neg ? "−" : "") + a + " ₽";
  }
  function taxOf(income, rate) { return income * rate / 100; }
  function isoDate(d) {
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    if (m.length < 2) m = "0" + m;
    if (day.length < 2) day = "0" + day;
    return d.getFullYear() + "-" + m + "-" + day;
  }
  function dateFromIso(iso) {
    if (!iso) return "";
    var p = String(iso).split("-");
    if (p.length !== 3) return iso;
    return p[2] + "." + p[1] + "." + p[0];
  }
  function daysLeft(iso) {
    if (!iso) return null;
    var p = String(iso).split("-");
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d.getTime())) return null;
    var t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - t.getTime()) / 86400000);
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {}
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) { ensureMonths(); return; }
      var data = JSON.parse(raw);
      if (Array.isArray(data.months)) state.months = data.months.slice(0, 12);
      if (Array.isArray(data.reminders)) state.reminders = data.reminders.slice(0, 100);
      if (data.compareA) state.compareA = data.compareA;
      if (data.compareB) state.compareB = data.compareB;
      if (data.fio) state.fio = data.fio;
      if (data.inn) state.inn = data.inn;
    } catch (e) {}
    ensureMonths();
  }
  function ensureMonths() {
    while (state.months.length < 12) state.months.push({ fiz: "", legal: "" });
    state.months = state.months.slice(0, 12);
    for (var i = 0; i < state.months.length; i++) {
      var m = state.months[i] || {};
      state.months[i] = { fiz: m.fiz || "", legal: m.legal || "" };
    }
  }

  /* ================= 7. Тёмная тема ================= */
  var THEME_KEY = "npd:theme";
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    var btn = $("theme-btn");
    if (btn) {
      btn.textContent = theme === "dark" ? "☀ Светлая тема" : "☾ Тёмная тема";
      btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    }
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }
  function initTheme() {
    var t = "light";
    try { t = localStorage.getItem(THEME_KEY) || "light"; } catch (e) {}
    if (t !== "dark" && t !== "light") t = "light";
    applyTheme(t);
    var btn = $("theme-btn");
    if (btn) btn.addEventListener("click", function () {
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });
  }

  /* ================= 6. Проверка корректности ================= */
  /* Возвращает список предупреждений по текущим данным приложения. */
  function checkWarnings() {
    var w = [];
    var income = num($("income") ? $("income").value : "");
    var yearIncome = num($("year-income") ? $("year-income").value : "");
    var total = (isFinite(income) ? income : 0) + (isFinite(yearIncome) ? yearIncome : 0);
    if (total > LIMIT_YEAR) {
      w.push({
        level: "bad",
        text: "Доход " + money(total) + " превышает лимит 2 400 000 ₽ — НПД больше не применяется, нужен переход на УСН."
      });
    } else if (total > LIMIT_YEAR * 0.8) {
      w.push({
        level: "warn",
        text: "Доход " + money(total) + " — это " + Math.round(total / LIMIT_YEAR * 100) +
          "% лимита. Осталось " + money(LIMIT_YEAR - total) + "."
      });
    }
    /* налог отрицательный */
    var neg = [];
    if (isFinite(income) && income < 0) neg.push("доход за период отрицательный");
    if (isFinite(yearIncome) && yearIncome < 0) neg.push("накопленный доход отрицательный");
    if (neg.length) w.push({ level: "bad", text: "Налог посчитан некорректно: " + neg.join(", ") + "." });

    /* чек больше оплаты: сумма чека против суммы заказа */
    var chSum = num($("ch-sum") ? $("ch-sum").value : "");
    var orderSum = num($("order-sum") ? $("order-sum").value : "");
    if (isFinite(chSum) && isFinite(orderSum) && orderSum > 0 && chSum > orderSum) {
      w.push({
        level: "warn",
        text: "Чек на " + money(chSum) + " больше расчётной суммы заказа " + money(orderSum) +
          ". Проверьте реквизиты — чек выдан на сумму больше оплаты."
      });
    }
    var inn = $("ch-inn") ? $("ch-inn").value.trim() : "";
    if (inn && !/^\d{12}$/.test(inn)) {
      w.push({ level: "bad", text: "ИНН должен содержать 12 цифр — введено " + inn.length + "." });
    }
    return w;
  }
  function renderWarnings() {
    var box = $("ai-warn-box");
    if (!box) return;
    var w = checkWarnings();
    if (!w.length) {
      box.innerHTML = '<p class="res-note ok">Проверка пройдена: доход в пределах лимита, налог считается корректно, чек не превышает оплату.</p>';
      return;
    }
    box.innerHTML = w.map(function (x) {
      return '<p class="res-note ' + x.level + '">' + esc(x.text) + "</p>";
    }).join("");
  }

  /* ================= 1. Разбор фото чека (OCR) ================= */
  var ocrWorker = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "/npd/ocr/tesseract.min.js";
      s.onload = function () { resolve(window.Tesseract); };
      s.onerror = function () { reject(new Error("Не удалось загрузить библиотеку распознавания")); };
      document.head.appendChild(s);
    });
  }
  function getOcrWorker(onProgress) {
    if (ocrWorker) return Promise.resolve(ocrWorker);
    return loadTesseract().then(function (T) {
      return T.createWorker("rus", 1, {
        workerPath: "/npd/ocr/worker.min.js",
        corePath: "/npd/ocr/",
        langPath: "/npd/ocr/",
        logger: function (m) {
          if (onProgress && m && typeof m.progress === "number") {
            onProgress(Math.round(m.progress * 100), m.status || "");
          }
        }
      });
    }).then(function (w) { ocrWorker = w; return w; });
  }

  /* Проверка контрольной суммы ИНН (12 знаков, физлицо/ИП) */
  function innOk(d) {
    if (!/^\d{12}$/.test(d)) return false;
    var w = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8], sum = 0;
    for (var i = 0; i < 10; i++) sum += +d[i] * w[i];
    return (sum % 11) % 10 === +d[10];
  }

  /* Разбор распознанного текста: ИНН, дата, сумма, услуга, номер чека. */
  function parseReceiptText(text) {
    var out = { inn: "", date: "", sum: NaN, service: "", num: "", raw: text };
    if (!text) return out;
    var norm = text.replace(/ /g, " ");
    var lines = norm.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

    /* ИНН — 12 цифр: ищем строку со словом «ИНН», проверяем контрольную сумму */
    var cands = [];
    var re = /(?:^|[^\w])(?:ИНН|ИНН\/КПП|ФН)[^0-9]{0,8}(\d{11,14})/gim;
    var mm2;
    while ((mm2 = re.exec(norm)) !== null) cands.push(mm2[1]);
    var bare = norm.match(/\d{12,14}/g);
    if (bare) cands = cands.concat(bare);
    var valid = null, first = null;
    for (var ci = 0; ci < cands.length; ci++) {
      var cand12 = cands[ci].replace(/\D/g, "").slice(0, 12);
      if (cand12.length !== 12) continue;
      if (!first) first = cand12;
      if (innOk(cand12)) { valid = cand12; break; }
    }
    out.inn = valid || first || "";

    /* дата: dd.mm.yyyy или yyyy-mm-dd */
    var dM = norm.match(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})\b/);
    if (dM) {
      var dd = +dM[1], mm = +dM[2], yy = +dM[3];
      if (yy < 100) yy += 2000;
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        out.date = yy + "-" + (mm < 10 ? "0" + mm : mm) + "-" + (dd < 10 ? "0" + dd : dd);
      }
    }

    /* сумма: число рядом с ₽ / руб / итог */
    var sum = NaN;
    var sumRe = /(итог|сумма|всего|оплат[аи]?|на\s+руки|amount|total)?\s*[:\-]?\s*([\d\s .,]{3,15})\s*(₽|руб(?:\.|лей|ля)?|р\.?)/ig;
    var m;
    while ((m = sumRe.exec(norm)) !== null) {
      var v = num(m[2]);
      if (isFinite(v) && v > 0 && (isNaN(sum) || v > sum)) sum = v;
    }
    if (isNaN(sum)) {
      var anyM = norm.match(/([\d\s .,]{3,15})\s*(₽|руб)/);
      if (anyM) {
        var v2 = num(anyM[1]);
        if (isFinite(v2) && v2 > 0) sum = v2;
      }
    }
    out.sum = sum;

    /* номер чека */
    var nM = norm.match(/(?:№|N|номер\s+чека|чек\s*№)\s*[:\-]?\s*([0-9]{1,12})/i);
    if (nM) out.num = nM[1];

    /* услуга: строка после слов «услуга/товар/наименование/работы» или самая длинная строка */
    var kwRe = /услуг[аи]?|товар[аы]?|наименовани\w*|работ[аы]?|заказ\w*|оплата за|предмет\w*|услуги/i;
    for (var i = 0; i < lines.length; i++) {
      if (!kwRe.test(lines[i])) continue;
      var cand = lines[i].replace(/^[\s\S]*?(?:услуг[аи]?|товар[аы]?|наименовани\w*|работ[аы]?|заказ\w*|оплата за|предмет\w*)/i, "");
      cand = cand.replace(/^[:\-–—,.\s]+/, "").replace(/\s{2,}/g, " ").trim();
      if (cand.length >= 3 && cand.length <= 90 && !/^[\d\s.,₽]+$/.test(cand)) { out.service = cand; break; }
    }
    if (!out.service) {
      var best = "";
      for (var j = 0; j < lines.length; j++) {
        var l = lines[j];
        if (l.length >= 8 && l.length <= 90 && /[а-яёa-z]/i.test(l) &&
            !/итог|сумм|налог|инн|дата|чек|номер|фио|всего|оплат/i.test(l) &&
            !/^\d+$/.test(l)) {
          if (l.length > best.length) best = l;
        }
      }
      out.service = best;
    }
    return out;
  }

  function bindPhoto() {
    var input = $("photo-file");
    var btn = $("photo-run");
    var st = $("photo-status");
    var out = $("photo-fields");
    var img = $("photo-preview");
    if (!input || !btn) return;

    function setStatus(t, cls) {
      if (!st) return;
      st.textContent = t;
      st.className = "muted" + (cls ? " " + cls : "");
    }

    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (!f) return;
      if (img) {
        img.src = URL.createObjectURL(f);
        img.hidden = false;
      }
      if (out) out.hidden = true;
      setStatus("Фото «" + f.name + "» загружено. Нажмите «Распознать и заполнить».");
    });

    btn.addEventListener("click", function () {
      var f = input.files && input.files[0];
      if (!f) { setStatus("Сначала выберите фото чека (jpg или png)."); return; }
      setStatus("Распознаём… первый запуск подгружает локальную библиотеку, это занимает несколько секунд.");
      getOcrWorker(function (p, status) {
        setStatus("Распознаём: " + p + "%" + (status ? " (" + status + ")" : ""));
      }).then(function (worker) {
        return worker.recognize(f);
      }).then(function (res) {
        var text = (res && res.data && res.data.text) || "";
        var parsed = parseReceiptText(text);
        if (out) {
          out.hidden = false;
          out.innerHTML =
            '<p class="out-sub">Что удалось распознать</p>' +
            '<ul class="res-list">' +
            row("ИНН", parsed.inn ? (innOk(parsed.inn) ? parsed.inn : parsed.inn + " (сверьте цифры)") : "не найден") +
            row("Дата", parsed.date ? dateFromIso(parsed.date) : "не найдена") +
            row("Сумма", isFinite(parsed.sum) ? money(parsed.sum) : "не найдена") +
            row("Услуга", parsed.service || "не найдена") +
            row("Номер чека", parsed.num || "подставится автоматически") +
            "</ul>" +
            '<div class="btns">' +
            '<button type="button" class="btn" id="photo-fill">Заполнить форму чека</button>' +
            '<button type="button" class="btn ghost" id="photo-raw">Показать текст</button>' +
            "</div>" +
            '<pre class="ai-raw" id="photo-raw-text" hidden>' + esc(text.slice(0, 4000)) + "</pre>";
          var fill = $("photo-fill");
          if (fill) fill.addEventListener("click", function () { fillCheckFields(parsed); });
          var raw = $("photo-raw");
          if (raw) raw.addEventListener("click", function () {
            var pre = $("photo-raw-text");
            if (pre) pre.hidden = !pre.hidden;
          });
        }
        var bits = [];
        if (parsed.inn) bits.push("ИНН");
        if (parsed.date) bits.push("дата");
        if (isFinite(parsed.sum)) bits.push("сумма");
        if (parsed.service) bits.push("услуга");
        var warnInn = parsed.inn && !innOk(parsed.inn);
        setStatus(bits.length
          ? "Распознано: " + bits.join(", ") + ". Проверьте поля и нажмите «Заполнить форму чека»."
              + (warnInn ? " ИНН распознан с ошибкой — сверьте цифры вручную." : "")
          : "Текст распознан, но реквизиты не найдены. Заполните поля вручную или попробуйте чёткое фото.");
      }).catch(function (err) {
        setStatus("Не удалось распознать: " + (err && err.message ? err.message : "ошибка") +
          ". Заполните реквизиты вручную — чек всё равно можно собрать.");
      });
    });
    function row(k, v) {
      return "<li><span>" + esc(k) + "</span><b>" + esc(v) + "</b></li>";
    }
  }

  /* ================= 2. Автозаполнение чека ================= */
  function setField(id, value) {
    var el = $(id);
    if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function fillCheckFields(parsed) {
    var fio = state.fio || ($("ch-fio") ? $("ch-fio").value : "");
    var inn = (parsed && parsed.inn) || state.inn || ($("ch-inn") ? $("ch-inn").value : "");
    if (parsed && parsed.date) setField("ch-date", parsed.date);
    if (parsed && isFinite(parsed.sum)) setField("ch-sum", String(parsed.sum));
    if (parsed && parsed.service) setField("ch-service", parsed.service);
    if (parsed && parsed.num) setField("ch-num", parsed.num);
    if (fio) setField("ch-fio", fio);
    if (inn) setField("ch-inn", inn);
    var st = $("photo-status");
    if (st) st.textContent = "Поля чека заполнены. Проверьте ФИО, ИНН, дату и сумму, затем сохраните чек или скачайте PDF/PNG.";
    renderWarnings();
    scrollToId("check");
  }
  function scrollToId(id) {
    var el = $(id);
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* «Сделать чек» из данных калькулятора */
  function bindMakeCheck() {
    var btn = $("make-check-btn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var income = num($("income") ? $("income").value : "");
      var period = $("period") ? $("period").value : "month";
      var rate = $("rate-pick") && $("rate-pick").querySelector(".is-active")
        ? $("rate-pick").querySelector(".is-active").getAttribute("data-rate") : "4";
      var periodWord = period === "year" ? "за год" : (period === "quarter" ? "за квартал" : "за месяц");
      if (!isFinite(income) || income <= 0) {
        var st = $("make-check-status");
        if (st) st.textContent = "Сначала посчитайте доход: введите сумму и нажмите «Посчитать».";
        scrollToId("calc");
        return;
      }
      var service = $("ch-service") && $("ch-service").value.trim();
      if (!service) service = "Услуги " + periodWord;
      setField("ch-sum", String(income));
      setField("ch-service", service);
      setField("ch-date", isoDate(new Date()));
      var st2 = $("make-check-status");
      if (st2) st2.textContent = "Чек на " + money(income) + " (" + rate + " %) готов — сумма и услуга подставлены в форму чека.";
      renderWarnings();
      scrollToId("check");
    });
  }

  /* ================= 3. График по месяцам ================= */
  function buildMonthInputs() {
    var box = $("ai-months");
    if (!box) return;
    var html = '<div class="ai-month-head"><span>Месяц</span><span>С физлиц, ₽</span><span>С юрлиц, ₽</span></div>';
    for (var i = 0; i < 12; i++) {
      html += '<div class="ai-month-row">' +
        '<span class="ai-month-name">' + MONTHS[i] + "</span>" +
        '<input type="text" inputmode="numeric" data-m="' + i + '" data-k="fiz" placeholder="0">' +
        '<input type="text" inputmode="numeric" data-m="' + i + '" data-k="legal" placeholder="0">' +
        "</div>";
    }
    box.innerHTML = html;
    var inputs = box.querySelectorAll("input");
    Array.prototype.forEach.call(inputs, function (el) {
      var i = +el.getAttribute("data-m"), k = el.getAttribute("data-k");
      var v = state.months[i] && state.months[i][k];
      if (v) el.value = v;
      el.addEventListener("input", function () {
        state.months[i][k] = el.value;
        save();
        drawChart();
      });
    });
  }

  function chartData() {
    var rows = [];
    var totalFiz = 0, totalLegal = 0;
    for (var i = 0; i < 12; i++) {
      var m = state.months[i] || { fiz: "", legal: "" };
      var f = num(m.fiz) || 0, l = num(m.legal) || 0;
      totalFiz += f; totalLegal += l;
      rows.push({ month: MONTHS[i], fiz: f, legal: l, tax: taxOf(f, 4) + taxOf(l, 6), sum: f + l });
    }
    return {
      rows: rows, totalFiz: totalFiz, totalLegal: totalLegal,
      total: totalFiz + totalLegal,
      tax: taxOf(totalFiz, 4) + taxOf(totalLegal, 6)
    };
  }

  function drawChart() {
    var c = $("ai-chart");
    if (!c) return;
    var d = chartData();
    var dpr = window.devicePixelRatio || 1;
    var cssW = Math.max(280, c.clientWidth || 640);
    var cssH = 320;
    c.width = cssW * dpr; c.height = cssH * dpr;
    c.style.height = cssH + "px";
    var ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var css = getComputedStyle(document.body);
    var ink = css.getPropertyValue("--ink").trim() || "#1D2A24";
    var muted = css.getPropertyValue("--muted").trim() || "#5E6D64";
    var teal = css.getPropertyValue("--teal").trim() || "#16A398";
    var coral = css.getPropertyValue("--coral").trim() || "#FF8564";
    var line = css.getPropertyValue("--line-strong").trim() || "rgba(22,163,152,.34)";

    var padL = 54, padR = 12, padT = 16, padB = 34;
    var W = cssW - padL - padR, H = cssH - padT - padB;
    var maxV = Math.max.apply(null, d.rows.map(function (r) { return r.sum; }).concat([1]));
    /* лимит 2,4 млн на месяц — подсказка масштаба */
    var limit = LIMIT_YEAR;
    var scaleMax = maxV;
    if (limit / 12 <= maxV * 1.05) scaleMax = Math.max(maxV, limit / 12);

    /* сетка и подписи */
    ctx.strokeStyle = line;
    ctx.fillStyle = muted;
    ctx.font = '500 12px ' + (css.getPropertyValue("--font").trim() || "sans-serif");
    ctx.textAlign = "right";
    for (var g = 0; g <= 4; g++) {
      var y = padT + H - H * g / 4;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + W, y); ctx.stroke();
      var val = scaleMax * g / 4;
      ctx.fillText(Math.round(val / 1000) + "к", padL - 8, y + 4);
    }

    /* столбцы: доход и налог */
    var n = d.rows.length;
    var step = W / n;
    var bw = Math.max(6, step * 0.62);
    for (var i = 0; i < n; i++) {
      var r = d.rows[i];
      var x = padL + step * i + (step - bw) / 2;
      var hInc = scaleMax ? r.sum / scaleMax * H : 0;
      var hTax = scaleMax ? r.tax / scaleMax * H : 0;
      ctx.fillStyle = teal;
      roundRect(ctx, x, padT + H - hInc, bw, Math.max(hInc, r.sum ? 2 : 0), 4);
      ctx.fill();
      if (r.tax > 0) {
        ctx.fillStyle = coral;
        roundRect(ctx, x, padT + H - hInc - hTax, bw, Math.max(hTax, 2), 4);
        ctx.fill();
      }
      ctx.fillStyle = muted;
      ctx.textAlign = "center";
      ctx.font = '500 11px ' + (css.getPropertyValue("--font").trim() || "sans-serif");
      ctx.fillText(MONTHS[i].slice(0, 3), x + bw / 2, cssH - 12);
    }

    /* легенда */
    ctx.textAlign = "left";
    ctx.font = '600 12px ' + (css.getPropertyValue("--font").trim() || "sans-serif");
    ctx.fillStyle = teal; ctx.fillRect(padL, 4, 10, 10);
    ctx.fillStyle = muted; ctx.fillText("доход", padL + 15, 14);
    ctx.fillStyle = coral; ctx.fillRect(padL + 70, 4, 10, 10);
    ctx.fillStyle = muted; ctx.fillText("налог", padL + 85, 14);
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  function renderChartStats() {
    var box = $("ai-chart-stats");
    if (!box) return;
    var d = chartData();
    var eff = d.total > 0 ? d.tax / d.total * 100 : 0;
    var rest = LIMIT_YEAR - d.total;
    var rows = [
      ["Доход за год", money(d.total)],
      ["С физлиц", money(d.totalFiz) + " (налог " + money(taxOf(d.totalFiz, 4)) + ")"],
      ["С юрлиц и ИП", money(d.totalLegal) + " (налог " + money(taxOf(d.totalLegal, 6)) + ")"],
      ["Налог всего", money(d.tax)],
      ["Эффективная ставка", eff.toFixed(2) + " %"],
      ["Остаток лимита 2,4 млн", rest >= 0 ? money(rest) : "превышен на " + money(-rest)]
    ];
    box.innerHTML = '<ul class="res-list">' + rows.map(function (r) {
      return "<li><span>" + esc(r[0]) + "</span><b>" + esc(r[1]) + "</b></li>";
    }).join("") + "</ul>";
    if (d.total > LIMIT_YEAR) {
      box.innerHTML += '<p class="res-note bad">Годовой доход ' + money(d.total) +
        ' превышает лимит 2 400 000 ₽ — НПД больше не применяется.</p>';
    }
  }
  function exportChartPng() {
    var c = $("ai-chart");
    if (!c) return;
    var st = $("ai-chart-status");
    var tmp = document.createElement("canvas");
    tmp.width = c.width; tmp.height = c.height;
    var ctx = tmp.getContext("2d");
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--surface").trim() || "#fff";
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(c, 0, 0);
    tmp.toBlob(function (blob) {
      if (!blob) { if (st) st.textContent = "Не удалось сохранить PNG."; return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "npd-grafik-" + isoDate(new Date()) + ".png";
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
      if (st) st.textContent = "График сохранён в PNG.";
    }, "image/png");
  }
  function bindChart() {
    var btn = $("ai-chart-btn");
    if (btn) btn.addEventListener("click", function () { drawChart(); renderChartStats(); renderWarnings(); });
    var png = $("ai-chart-png");
    if (png) png.addEventListener("click", exportChartPng);
    window.addEventListener("resize", function () { drawChart(); });
  }

  /* ================= 4. Планировщик напоминаний ================= */
  function renderReminders() {
    var box = $("ai-rem-list");
    if (!box) return;
    if (!state.reminders.length) {
      box.innerHTML = '<p class="out-empty">Напоминаний пока нет. Добавьте дату — например, уплату налога до 28-го или отчётность до 25-го.</p>';
      return;
    }
    var sorted = state.reminders.slice().sort(function (a, b) {
      if (a.date === b.date) return (a.title || "").localeCompare(b.title || "");
      return a.date < b.date ? -1 : 1;
    });
    box.innerHTML = sorted.map(function (r) {
      var d = daysLeft(r.date);
      var cls = "rem-item";
      var note = "";
      if (d !== null) {
        if (d < 0) { cls += " past"; note = "просрочено на " + Math.abs(d) + " дн."; }
        else if (d === 0) { cls += " soon"; note = "сегодня"; }
        else if (d <= 7) { cls += " soon"; note = "через " + d + " " + plural(d, "день", "дня", "дней"); }
        else note = "через " + d + " " + plural(d, "день", "дня", "дней");
      }
      return '<div class="' + cls + '"><div class="rem-item-txt"><b>' + esc(r.title) +
        '</b><span class="muted">' + esc(dateFromIso(r.date)) +
        (r.repeat === "yearly" ? " · каждый год" : " · один раз") + (note ? " · " + esc(note) : "") +
        "</span></div>" +
        '<button type="button" class="btn ghost btn-sm" data-del-rem="' + esc(r.id) + '">Удалить</button></div>';
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll("[data-del-rem]"), function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-del-rem");
        state.reminders = state.reminders.filter(function (r) { return r.id !== id; });
        save(); renderReminders();
      });
    });
  }
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }
  function addReminder() {
    var title = ($("ai-rem-title") ? $("ai-rem-title").value : "").trim();
    var date = $("ai-rem-date") ? $("ai-rem-date").value : "";
    var repeat = $("ai-rem-repeat") ? $("ai-rem-repeat").value : "once";
    var st = $("ai-rem-status");
    if (!title || !date) {
      if (st) st.textContent = "Укажите название и дату напоминания.";
      return;
    }
    state.reminders.push({
      id: "r" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      title: title, date: date, repeat: repeat
    });
    state.reminders = state.reminders.slice(0, 100);
    save(); renderReminders();
    if ($("ai-rem-title")) $("ai-rem-title").value = "";
    if (st) st.textContent = "Напоминание добавлено.";
    checkNotifications();
  }
  function exportIcs() {
    var st = $("ai-rem-status");
    if (!state.reminders.length) {
      if (st) st.textContent = "Список пуст — добавить нечего.";
      return;
    }
    var lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Калькулятор НПД//НПД//RU",
      "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:НПД — сроки"
    ];
    var now = new Date();
    var stamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    state.reminders.forEach(function (r) {
      var p = r.date.split("-");
      var d = p[0] + p[1] + p[2];
      var next = r.date;
      if (r.repeat === "yearly") {
        var yy = now.getFullYear() + 1;
        if (r.date < isoDate(now)) yy = now.getFullYear() + 1;
        next = yy + "-" + p[1] + "-" + p[2];
      }
      var np = next.split("-");
      var nd = np[0] + np[1] + np[2];
      var nextDay = new Date(+np[0], +np[1] - 1, +np[2] + 1);
      var end = nextDay.getFullYear() + pad(nextDay.getMonth() + 1) + pad(nextDay.getDate());
      lines.push("BEGIN:VEVENT");
      lines.push("UID:" + r.id + "@npd");
      lines.push("DTSTAMP:" + stamp);
      lines.push("DTSTART;VALUE=DATE:" + d);
      lines.push("DTEND;VALUE=DATE:" + end);
      lines.push("RRULE:FREQ=YEARLY" + (r.repeat === "yearly" ? ";BYMONTH=" + +p[1] + ";BYMONTHDAY=" + +p[2] : ""));
      lines.push("SUMMARY:" + r.title);
      lines.push("DESCRIPTION:" + r.title + " — «Калькулятор НПД»");
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    var text = lines.join("\r\n") + "\r\n";
    var blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "npd-sroki.ics";
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
    if (st) st.textContent = "Файл .ics сохранён — можно импортировать в календарь телефона.";
  }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function checkNotifications() {
    if (!("Notification" in window)) return;
    var st = $("ai-notify-status");
    if (Notification.permission === "granted") {
      if (st) st.textContent = "Уведомления включены — напомним о сроках, пока вкладка открыта.";
    } else if (Notification.permission === "denied") {
      if (st) st.textContent = "Уведомления заблокированы в браузере — сроки всё равно видны в списке.";
    }
  }
  function requestNotifyPermission() {
    var st = $("ai-notify-status");
    if (!("Notification" in window)) {
      if (st) st.textContent = "Браузер не поддерживает уведомления. Сроки хранятся в списке напоминаний.";
      return;
    }
    if (Notification.permission === "granted") { checkNotifications(); return; }
    Notification.requestPermission().then(function () { checkNotifications(); });
  }
  function notifyDue() {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var today = isoDate(new Date());
    state.reminders.forEach(function (r) {
      if (r.date !== today) return;
      if (r._notified === today) return;
      try {
        new Notification("Калькулятор НПД", { body: r.title, tag: r.id });
        r._notified = today;
        save();
      } catch (e) {}
    });
  }
  function bindPlanner() {
    var add = $("ai-rem-add");
    if (add) add.addEventListener("click", addReminder);
    var ics = $("ai-rem-ics");
    if (ics) ics.addEventListener("click", exportIcs);
    var notify = $("ai-rem-notify");
    if (notify) notify.addEventListener("click", requestNotifyPermission);
    setTimeout(notifyDue, 1200);
    setInterval(notifyDue, 60000);
  }

  /* ================= 5. Сравнение периодов и сводка в PDF ================= */
  function periodValues() {
    function read(prefix) {
      var income = num($(prefix + "-income") ? $(prefix + "-income").value : "");
      var rate = parseFloat($(prefix + "-rate") ? $(prefix + "-rate").value : "4");
      if (!isFinite(income) || income < 0) income = 0;
      return { income: income, rate: rate || 4, tax: taxOf(income, rate || 4), net: income - taxOf(income, rate || 4) };
    }
    return { a: read("ai-cmp-a"), b: read("ai-cmp-b") };
  }
  function renderCompare() {
    var box = $("ai-cmp-result");
    if (!box) return;
    var v = periodValues();
    var dInc = v.b.income - v.a.income;
    var dTax = v.b.tax - v.a.tax;
    var dNet = v.b.net - v.a.net;
    function row(k, a, b) {
      return "<li><span>" + esc(k) + "</span><b>" + esc(a) + " → " + esc(b) + "</b></li>";
    }
    box.innerHTML = '<ul class="res-list">' +
      row("Доход", money(v.a.income), money(v.b.income)) +
      row("Налог", money(v.a.tax), money(v.b.tax)) +
      row("На руки", money(v.a.net), money(v.b.net)) +
      "</ul>" +
      '<p class="res-note ' + (dNet >= 0 ? "ok" : "danger") + '">Разница на руки: ' +
      (dNet >= 0 ? "+" : "−") + money(Math.abs(dNet)) +
      " (доход " + (dInc >= 0 ? "+" : "−") + money(Math.abs(dInc)) +
      ", налог " + (dTax >= 0 ? "+" : "−") + money(Math.abs(dTax)) + ").</p>";
    return v;
  }
  /* Сводка для налоговой в PDF: рисуем в canvas и вкладываем изображением, как чек. */
  function exportSummaryPdf() {
    var st = $("ai-cmp-status");
    var v = renderCompare();
    var c = document.createElement("canvas");
    c.width = 1240; c.height = 1754; /* A4 при 150 dpi */
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    var ink = "#1D2A24", muted = "#5E6D64", teal = "#0D837A";
    ctx.fillStyle = teal;
    ctx.font = '700 44px ManropeLocal, sans-serif';
    ctx.fillText("Сводка по доходам НПД", 90, 120);
    ctx.fillStyle = muted;
    ctx.font = '400 26px ManropeLocal, sans-serif';
    ctx.fillText("Форма 54-ФЗ · налог на профессиональный доход · страница 1 из 1", 90, 164);
    ctx.strokeStyle = "rgba(22,163,152,.34)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(90, 200); ctx.lineTo(1150, 200); ctx.stroke();

    var rows = [
      ["Показатель", "Период 1", "Период 2"],
      ["Доход, ₽", Math.round(v.a.income).toLocaleString("ru-RU"), Math.round(v.b.income).toLocaleString("ru-RU")],
      ["Ставка налога", v.a.rate + " %", v.b.rate + " %"],
      ["Налог, ₽", Math.round(v.a.tax).toLocaleString("ru-RU"), Math.round(v.b.tax).toLocaleString("ru-RU")],
      ["На руки, ₽", Math.round(v.a.net).toLocaleString("ru-RU"), Math.round(v.b.net).toLocaleString("ru-RU")]
    ];
    var y = 260, colW = [420, 320, 320];
    rows.forEach(function (r, i) {
      var x = 90;
      ctx.font = (i === 0 ? '700 ' : '400 ') + '28px ManropeLocal, sans-serif';
      ctx.fillStyle = i === 0 ? teal : ink;
      r.forEach(function (cell, j) {
        ctx.fillText(String(cell), x, y);
        x += colW[j];
      });
      y += 56;
      if (i === 0) {
        ctx.strokeStyle = "rgba(22,163,152,.34)";
        ctx.beginPath(); ctx.moveTo(90, y - 36); ctx.lineTo(1150, y - 36); ctx.stroke();
      }
    });
    y += 30;
    ctx.fillStyle = muted;
    ctx.font = '400 24px ManropeLocal, sans-serif';
    var fio = state.fio || ($("ch-fio") ? $("ch-fio").value : "");
    var inn = state.inn || ($("ch-inn") ? $("ch-inn").value : "");
    if (fio) { ctx.fillText("Самозанятый: " + fio, 90, y); y += 40; }
    if (inn) { ctx.fillText("ИНН: " + inn, 90, y); y += 40; }
    ctx.fillText("Документ сформирован в браузере " + isoDate(new Date()) + ". Данные никуда не передавались.", 90, y + 20);

    var dataUrl = c.toDataURL("image/jpeg", 0.92);
    var bin = atob(dataUrl.split(",")[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var pdf = buildPdfFromImage(bytes, c.width, c.height, 595, 842);
    var blob = new Blob([pdf], { type: "application/pdf" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "npd-svodka-" + isoDate(new Date()) + ".pdf";
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
    if (st) st.textContent = "Сводка сохранена в PDF.";
  }
  /* Минимальный PDF с одним JPEG-изображением на страницу A4. */
  function buildPdfFromImage(jpegBytes, jpegW, jpegH, pageW, pageH) {
    var enc = new TextEncoder();
    var chunks = [], offsets = {}, pos = 0;
    function push(b) { chunks.push(b); pos += b.length; }
    function pushStr(s) { push(enc.encode(s)); }
    pushStr("%PDF-1.4\n");
    function obj(n, body, stream) {
      offsets[n] = pos;
      pushStr(n + " 0 obj\n" + body + "\n");
      if (stream) { pushStr("stream\n"); push(stream); pushStr("\nendstream\n"); }
      pushStr("endobj\n");
    }
    var content = "q " + pageW.toFixed(2) + " 0 0 " + pageH.toFixed(2) + " 0 0 cm /Im0 Do Q\n";
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pageW.toFixed(2) + " " + pageH.toFixed(2) +
      "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    obj(4, "<< /Type /XObject /Subtype /Image /Width " + jpegW + " /Height " + jpegH +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpegBytes.length + " >>", jpegBytes);
    obj(5, "<< /Length " + content.length + " >>", enc.encode(content));
    var xrefPos = pos, n = 6;
    var xref = "xref\n0 " + n + "\n0000000000 65535 f \n";
    for (var i = 1; i < n; i++) xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    pushStr(xref);
    pushStr("trailer\n<< /Size " + n + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");
    var total = 0, i2;
    for (i2 = 0; i2 < chunks.length; i2++) total += chunks[i2].length;
    var out = new Uint8Array(total), off = 0;
    for (i2 = 0; i2 < chunks.length; i2++) { out.set(chunks[i2], off); off += chunks[i2].length; }
    return out;
  }
  function bindCompare() {
    var btn = $("ai-cmp-btn");
    if (btn) btn.addEventListener("click", function () { renderCompare(); renderWarnings(); });
    var pdf = $("ai-cmp-pdf");
    if (pdf) pdf.addEventListener("click", exportSummaryPdf);
    var fio = $("ai-cmp-fio");
    if (fio) fio.addEventListener("input", function () { state.fio = fio.value; save(); });
    var inn = $("ai-cmp-inn");
    if (inn) inn.addEventListener("input", function () { state.inn = inn.value; save(); });
  }

  /* ================= инициализация ================= */
  function init() {
    initTheme();
    load();
    buildMonthInputs();
    bindPhoto();
    bindMakeCheck();
    bindChart();
    bindPlanner();
    bindCompare();
    drawChart();
    renderChartStats();
    renderReminders();
    renderCompare();
    renderWarnings();
    /* поля чека попадают в состояние модуля — для сводки и подсказок */
    var fio = $("ch-fio"), inn = $("ch-inn");
    if (fio) fio.addEventListener("input", function () { state.fio = fio.value; save(); });
    if (inn) inn.addEventListener("input", function () { state.inn = inn.value; save(); });
    var warn = $("ai-check-btn");
    if (warn) warn.addEventListener("click", renderWarnings);
    document.addEventListener("input", function (ev) {
      var t = ev.target;
      if (t && t.id && /^(income|year-income|ch-sum|order-sum|ch-inn)$/.test(t.id)) renderWarnings();
    }, true);
    window.addEventListener("resize", function () { drawChart(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
