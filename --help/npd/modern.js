/* Расчёты 2026 для «Калькулятора НПД»: налоговый бонус 10 000 ₽, раздельный доход
   физлиц/юрлиц, добровольные пенсионные взносы СФР и лимит 60 часов на платформе.
   Данные считаются и хранятся только в браузере, на сервер не уходят. */
(function () {
  "use strict";

  var STORE_KEY = "npd:modern:v1";
  var LIMIT_YEAR = 2400000;

  /* Параметры 2026 года */
  var BONUS = 10000;          /* единовременный налоговый бонус, ₽ */
  var PENS_MIN = 71525.52;    /* минимальный добровольный взнос за 2026, ₽ */
  var PENS_MAX = 572204.16;   /* максимальный добровольный взнос за 2026, ₽ */
  var PENS_IPK_MIN = 1.09;    /* ИПК при минимальном взносе */
  var PENS_IPK_MAX = 8.72;    /* ИПК при максимальном взносе */
  var PENS_POINT_RUB = 156.76;/* стоимость одного балла в 2026, ₽ в месяц */
  var PLATFORM_LIMIT = 60;    /* часов в месяц на одного заказчика через платформу */
  var PLATFORM_MONTHS = 6;    /* подряд — основание для блокировки */

  var state = {
    ph: "", lg: "", priorF: "", priorL: "",
    pens: "", pensYears: "", hours: "", months: ""
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function num(v) {
    if (v == null) return NaN;
    var s = String(v).replace(/\s| /g, "").replace(",", ".");
    var n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  }

  function money(n) {
    if (!isFinite(n)) return "—";
    var neg = n < 0;
    var a = Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (neg ? "−" : "") + a + " ₽";
  }

  function dec(n, digits) {
    if (!isFinite(n)) return "—";
    return n.toFixed(digits).replace(".", ",");
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      Object.keys(state).forEach(function (k) {
        if (data[k] !== undefined && data[k] !== null) state[k] = data[k];
      });
    } catch (e) {}
  }

  /* ---------- 1. Налог 2026: бонус 10 000 ₽ и раздельный доход ---------- */

  /* Налог по накопленному доходу с учётом бонуса.
     base: 4 % с физлиц и 6 % с юрлиц; бонус уменьшает налог на 1 % с физлиц
     и на 2 % с юрлиц, пока не израсходованы 10 000 ₽. */
  function taxOf(rf, rl) {
    var full = 0.04 * rf + 0.06 * rl;
    var used = Math.min(BONUS, 0.01 * rf + 0.02 * rl);
    return { full: full, used: used, tax: full - used };
  }

  function calcNew2026() {
    var out = $("n-result"), st = $("n-status");
    if (!out) return;
    var rf = num(state.ph), rl = num(state.lg);
    var pf = num(state.priorF), pl = num(state.priorL);
    if (!isFinite(rf) && !isFinite(rl)) {
      out.innerHTML = '<p class="out-empty">Введите доход за период — например, 120 000 ₽ с физлиц.</p>';
      if (st) st.textContent = "";
      return;
    }
    if (!isFinite(rf) || rf < 0) rf = 0;
    if (!isFinite(rl) || rl < 0) rl = 0;
    if (!isFinite(pf) || pf < 0) pf = 0;
    if (!isFinite(pl) || pl < 0) pl = 0;

    var cur = taxOf(pf + rf, pl + rl);
    var prior = taxOf(pf, pl);
    var tax = cur.tax - prior.tax;
    var total = rf + rl;
    var net = total - tax;

    var yearTotal = pf + pl + total;
    var rest = LIMIT_YEAR - yearTotal;

    var bonusLeft = Math.max(0, BONUS - taxOf(pf + rf, pl + rl).used);
    var effF = rf > 0 ? (tax / total * 100) : 0;
    var rateNote = bonusLeft > 0
      ? "Бонус 10 000 ₽ ещё не израсходован: сейчас ставка 3 % с физлиц и 4 % с юрлиц."
      : "Бонус 10 000 ₽ израсходован: ставки снова 4 % и 6 %.";

    var limitCls = rest <= 0 ? "bad" : (rest < LIMIT_YEAR * 0.1 ? "warn" : "ok");
    var limitTxt = rest <= 0
      ? "Лимит 2,4 млн ₽ выбран — НПД больше не применяется, нужна другая система (обычно УСН)."
      : "Остаток лимита 2,4 млн ₽: " + money(rest) + ".";

    out.innerHTML =
      '<div class="res-main"><span class="res-num">' + money(tax) + '</span>' +
      '<span class="res-cap">налог НПД за период</span></div>' +
      '<ul class="res-list">' +
      '<li><span>С физлиц (3 % / 4 %)</span><b>' + money(rf) + '</b></li>' +
      '<li><span>С юрлиц и ИП (4 % / 6 %)</span><b>' + money(rl) + '</b></li>' +
      '<li><span>Доход за период</span><b>' + money(total) + '</b></li>' +
      '<li><span>Налог</span><b>' + money(tax) + '</b></li>' +
      '<li><span>На руки</span><b>' + money(net) + '</b></li>' +
      '<li><span>Остаток бонуса 10 000 ₽</span><b>' + money(bonusLeft) + '</b></li>' +
      '<li><span>Доход за год (нарастающим)</span><b>' + money(yearTotal) + '</b></li>' +
      '<li><span>Остаток лимита 2,4 млн ₽</span><b>' + money(rest) + '</b></li>' +
      '</ul>' +
      '<p class="res-note">' + esc(rateNote) + '</p>' +
      '<p class="res-note ' + limitCls + '">' + esc(limitTxt) + '</p>' +
      '<p class="res-note">Эффективная ставка по периоду: ' + dec(effF, 1) + ' %.</p>';

    if (st) st.textContent = "Посчитано: налог " + money(tax) + ", на руки " + money(net) + ".";
  }

  /* ---------- 2. Добровольные пенсионные взносы ---------- */

  function calcPension() {
    var out = $("p-result"), st = $("p-status");
    if (!out) return;
    var sum = num(state.pens), years = num(state.pensYears);
    if (!isFinite(sum) && !isFinite(years)) {
      out.innerHTML = '<p class="out-empty">Введите сумму взноса за 2026 год — например, 71 525,52 ₽.</p>';
      if (st) st.textContent = "";
      return;
    }
    if (!isFinite(sum) || sum < 0) sum = 0;
    if (!isFinite(years) || years < 0) years = 0;

    var rows = "";
    var note = "";
    var cls = "ok";

    if (sum > 0) {
      var months = Math.min(12, sum / PENS_MIN * 12);
      var ipk = Math.min(PENS_IPK_MAX, sum / PENS_MIN * PENS_IPK_MIN);
      var add = ipk * PENS_POINT_RUB;
      var stazh;
      if (sum >= PENS_MIN) stazh = "12 месяцев (1 год стажа)";
      else stazh = Math.round(months) + " " + plural(months, "месяц", "месяца", "месяцев") + " стажа";

      rows +=
        '<div class="res-main"><span class="res-num">' + dec(ipk, 2) + '</span>' +
        '<span class="res-cap">пенсионных баллов (ИПК)</span></div>' +
        '<ul class="res-list">' +
        '<li><span>Взнос за 2026 год</span><b>' + money(sum) + '</b></li>' +
        '<li><span>Стаж</span><b>' + esc(stazh) + '</b></li>' +
        '<li><span>Пенсионные баллы</span><b>' + dec(ipk, 2) + '</b></li>' +
        '<li><span>Прибавка к пенсии</span><b>≈ ' + money(add) + ' / мес</b></li>' +
        '</ul>';

      if (sum < PENS_MIN) {
        cls = "warn";
        note = "Взнос меньше минимального (71 525,52 ₽) — стаж идёт пропорционально сумме.";
      } else if (sum < PENS_MAX) {
        note = "Стаж уже идёт полным годом. Увеличение взноса сверх 71 525,52 ₽ добавляет только баллы.";
      } else {
        cls = "warn";
        note = "Взнос выше максимума 2026 года (572 204,16 ₽) — дополнительного стажа это не даёт.";
      }
    }

    if (years > 0) {
      var needMin = years * PENS_MIN;
      var needMax = years * PENS_MAX;
      var ipkMax = years * PENS_IPK_MAX;
      var ipkMin = years * PENS_IPK_MIN;
      rows +=
        '<h4 class="out-sub">На ' + dec(years, 0) + ' ' + plural(years, "год", "года", "лет") + ' стажа</h4>' +
        '<ul class="res-list">' +
        '<li><span>Минимум (1,09 балла за год)</span><b>' + money(needMin) + '</b></li>' +
        '<li><span>Максимум (8,72 балла за год)</span><b>' + money(needMax) + '</b></li>' +
        '<li><span>Баллов при максимуме</span><b>' + dec(ipkMax, 2) + '</b></li>' +
        '<li><span>Баллов при минимуме</span><b>' + dec(ipkMin, 2) + '</b></li>' +
        '</ul>';
      var need30 = 30 / PENS_IPK_MAX; /* лет при максимальном взносе до 30 баллов */
      rows += '<p class="res-note">30 баллов — это порог для обычной пенсии по старости. При максимальном взносе это ≈ ' +
        dec(need30, 1) + ' ' + plural(need30, "год", "года", "лет") + ' взносов, но взносы принимаются только за текущий год.</p>';
    }

    out.innerHTML = rows || '<p class="out-empty">Введите сумму взноса или желаемый стаж.</p>';
    if (note) {
      out.innerHTML += '<p class="res-note ' + cls + '">' + esc(note) + '</p>';
    }
    out.innerHTML += '<p class="res-note">Взносы принимаются только за текущий 2026 год — за прошлые годы платить нельзя. Срок уплаты — до 31 декабря 2026 года. Учёт ведётся в СФР через «Мой налог».</p>';

    if (st) st.textContent = "Взносы и баллы посчитаны.";
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  /* ---------- 3. 60 часов на цифровой платформе ---------- */

  function checkPlatform() {
    var out = $("h-result"), st = $("h-status");
    if (!out) return;
    var hours = num(state.hours), months = num(state.months);
    if (!isFinite(hours) || hours <= 0) {
      out.innerHTML = '<p class="out-empty">Введите, сколько часов в месяц вы работаете на платформе — например, 60.</p>';
      if (st) st.textContent = "";
      return;
    }
    if (!isFinite(months) || months <= 0) months = 1;

    var cls, note;
    if (hours > PLATFORM_LIMIT && months >= PLATFORM_MONTHS) {
      cls = "bad";
      note = "Больше " + PLATFORM_LIMIT + " часов в месяц с одним заказчиком " + PLATFORM_MONTHS +
        " месяцев подряд — основание для блокировки и перевода отношений в трудовые.";
    } else if (hours > PLATFORM_LIMIT) {
      cls = "warn";
      note = "Пока " + PLATFORM_LIMIT + " часов не превышены, но каждый месяц сверх лимита приближает блокировку.";
    } else {
      cls = "ok";
      note = "Вы в безопасной зоне: до " + PLATFORM_LIMIT + " часов на заказчика есть запас.";
    }

    out.innerHTML =
      '<div class="res-main"><span class="res-num">' + dec(hours, 0) + ' ч</span>' +
      '<span class="res-cap">в месяц на одного заказчика</span></div>' +
      '<ul class="res-list">' +
      '<li><span>Часов в месяц</span><b>' + dec(hours, 0) + '</b></li>' +
      '<li><span>Месяцев подряд</span><b>' + dec(months, 0) + '</b></li>' +
      '<li><span>Запас до лимита</span><b>' + dec(PLATFORM_LIMIT - hours, 0) + ' ч</b></li>' +
      '</ul>' +
      '<p class="res-note ' + cls + '">' + esc(note) + '</p>' +
      '<p class="res-note">С 1 октября 2026 года цифровые платформы обязаны передавать данные о таких исполнителях в ФНС, а за добровольное страхование дают преференцию минимум 2,9 % от дохода. Если в одном из шести месяцев отработано 60 часов или меньше, отсчёт обнуляется.</p>';

    if (st) st.textContent = "Проверка выполнена.";
  }

  /* ---------- 4. Выгрузка отчёта CSV ---------- */

  function buildCsv() {
    var rf = num(state.ph), rl = num(state.lg);
    var pf = num(state.priorF), pl = num(state.priorL);
    if (!isFinite(rf) || rf < 0) rf = 0;
    if (!isFinite(rl) || rl < 0) rl = 0;
    if (!isFinite(pf) || pf < 0) pf = 0;
    if (!isFinite(pl) || pl < 0) pl = 0;

    var cur = taxOf(rf, rl), prior = taxOf(pf, pl);
    var tax = cur.tax - prior.tax;
    var pens = num(state.pens), years = num(state.pensYears), hours = num(state.hours), months = num(state.months);
    if (!isFinite(pens) || pens < 0) pens = 0;
    if (!isFinite(years) || years < 0) years = 0;
    if (!isFinite(hours) || hours < 0) hours = 0;
    if (!isFinite(months) || months < 0) months = 0;
    var ipk = Math.min(PENS_IPK_MAX, pens / PENS_MIN * PENS_IPK_MIN);

    var rows = [
      ["Показатель", "Значение"],
      ["Доход с физлиц за период, ₽", rf],
      ["Доход с юрлиц за период, ₽", rl],
      ["Доход с начала года с физлиц, ₽", pf],
      ["Доход с начала года с юрлиц, ₽", pl],
      ["Налог НПД за период, ₽", Math.round(tax * 100) / 100],
      ["На руки, ₽", Math.round((rf + rl - tax) * 100) / 100],
      ["Остаток бонуса 10 000 ₽, ₽", Math.max(0, BONUS - taxOf(pf + rf, pl + rl).used)],
      ["Доход за год, ₽", pf + pl + rf + rl],
      ["Остаток лимита 2,4 млн ₽, ₽", LIMIT_YEAR - (pf + pl + rf + rl)],
      ["Пенсионный взнос за 2026, ₽", pens],
      ["Пенсионные баллы, ИПК", Math.round(ipk * 100) / 100],
      ["Желаемый стаж, лет", years],
      ["Часов в месяц на платформе", hours],
      ["Месяцев подряд", months],
      ["Дата отчёта", new Date().toISOString().slice(0, 10)]
    ];

    return rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c);
        return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(";");
    }).join("\r\n");
  }

  function exportCsv() {
    var st = $("n-status");
    var text = "﻿" + buildCsv();
    var bytes = new TextEncoder().encode(text);
    download(bytes, "text/csv;charset=utf-8", "npd-otchet-" + new Date().toISOString().slice(0, 10) + ".csv");
    if (st) st.textContent = "Отчёт выгружен в CSV.";
  }

  function download(bytes, mime, filename) {
    var blob = new Blob([bytes], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- init ---------- */

  function bind() {
    var map = {
      "n-ph": "ph", "n-lg": "lg", "n-prior-f": "priorF", "n-prior-l": "priorL",
      "p-sum": "pens", "p-years": "pensYears", "h-hours": "hours", "h-months": "months"
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.value = state[map[id]] || "";
      el.addEventListener("input", function () {
        state[map[id]] = el.value;
        save();
      });
    });

    var nBtn = $("n-btn"); if (nBtn) nBtn.addEventListener("click", calcNew2026);
    var pBtn = $("p-btn"); if (pBtn) pBtn.addEventListener("click", calcPension);
    var hBtn = $("h-btn"); if (hBtn) hBtn.addEventListener("click", checkPlatform);
    var csvBtn = $("n-csv"); if (csvBtn) csvBtn.addEventListener("click", exportCsv);
  }

  function init() {
    load();
    bind();
    calcNew2026();
    calcPension();
    checkPlatform();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
