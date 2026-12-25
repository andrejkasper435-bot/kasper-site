/* Калькулятор НПД — налог, лимит 2,4 млн ₽, чеки по 54-ФЗ, напоминания.
   Расчёты, чеки и напоминания живут только в браузере (localStorage), на сервер не уходят.
   Подписка: сервер kartograf-pay.spru.run — POST /pay/request (заявка + лицензионный ключ),
   оплата картой напрямую по реквизитам, GET /pay/check (активация ключа). */
(function () {
  "use strict";

  var STORE_KEY = "npd:v1";
  var TRACKER = "https://fcn-tracker-495.spru.run/lead";
  var PAY_API = "https://kartograf-pay.spru.run";
  var LIMIT_YEAR = 2400000;

  /* Тарифы приложения. Идентификаторы совпадают с /pay/request на сервере. */
  var PLANS = {
    npd_basic: { id: "npd_basic", name: "Базовый", period: "мес", price: 199, pdf: true, branded: false, checks: 10 },
    npd_basic_year: { id: "npd_basic_year", name: "Базовый", period: "год", price: 1910, pdf: true, branded: false, checks: 10 },
    npd_premium: { id: "npd_premium", name: "Премиум", period: "мес", price: 299, pdf: true, branded: true, checks: Infinity },
    npd_premium_year: { id: "npd_premium_year", name: "Премиум", period: "год", price: 2870, pdf: true, branded: true, checks: Infinity }
  };

  var state = {
    plan: "",
    rate: "4",
    income: "",
    period: "month",
    yearIncome: "",
    orderSum: "",
    share: "",
    orderRate: "4",
    want: "",
    chFio: "",
    chInn: "",
    chDate: "",
    chSum: "",
    chService: "",
    chNum: "",
    rmLimit: "",
    rmTax: "",
    rmDecl: "",
    checks: [],
    license: "",
    licenseEmail: "",
    until: 0
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function num(v) {
    if (v == null) return NaN;
    var s = String(v).replace(/\s| /g, "").replace(",", ".");
    var n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  }

  function money(n) {
    if (!isFinite(n)) return "—";
    var neg = n < 0;
    var a = Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (neg ? "−" : "") + a + " ₽";
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  /* дата для <input type="date"> — ISO yyyy-mm-dd */
  function isoDate(d) {
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    if (m.length < 2) m = "0" + m;
    if (day.length < 2) day = "0" + day;
    return d.getFullYear() + "-" + m + "-" + day;
  }

  /* дата для показа в чеке — 26.12.2026 */
  function dateStr(d) {
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    if (m.length < 2) m = "0" + m;
    if (day.length < 2) day = "0" + day;
    return day + "." + m + "." + d.getFullYear();
  }

  /* дата ISO (yyyy-mm-dd) -> 26.12.2026 */
  function dateFromIso(iso) {
    if (!iso) return "";
    var p = String(iso).split("-");
    if (p.length !== 3) return iso;
    return p[2] + "." + p[1] + "." + p[0];
  }

  function daysLeft(iso) {
    if (!iso) return null;
    var parts = String(iso).split("-");
    if (parts.length !== 3) return null;
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    if (isNaN(d.getTime())) return null;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var diff = Math.round((d.getTime() - today.getTime()) / 86400000);
    return diff;
  }

  /* ---------- сохранение ---------- */
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      Object.keys(state).forEach(function (k) {
        if (data[k] !== undefined && data[k] !== null) {
          if (k === "plan") {
            if (PLANS[data[k]]) state[k] = data[k];
            else if (data[k] === "basic") state[k] = "npd_basic";
            else if (data[k] === "premium") state[k] = "npd_premium";
          }
          else if (k === "checks") { if (Array.isArray(data[k])) state[k] = data[k]; }
          else state[k] = data[k];
        }
      });
    } catch (e) {}
  }

  function plan() { return PLANS[state.plan] || null; }

  function checksMonthCount() {
    var m = new Date().getMonth(), y = new Date().getFullYear(), n = 0;
    (state.checks || []).forEach(function (c) {
      var t = new Date(c.date || Date.now());
      if (t.getMonth() === m && t.getFullYear() === y) n++;
    });
    return n;
  }

  /* ---------- лицензионный ключ ---------- */
  /* Ключ выдаёт сервер в ответе на POST /pay/request после заявки на оплату.
     Покупатель платит картой по реквизитам, присылает ключ владельцу,
     владелец активирует его, покупатель вводит ключ — GET /pay/check. */
  function apiPost(path, payload) {
    return fetch(PAY_API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error((data && data.error) ? data.error : ("http_" + res.status));
        return data;
      });
    });
  }

  function apiGet(path) {
    return fetch(PAY_API + path).then(function (res) {
      if (!res.ok) throw new Error("http_" + res.status);
      return res.json();
    });
  }

  /* Проверка ключа на сервере. Возвращает промис с ответом /pay/check. */
  function checkLicense(email, license) {
    return apiGet("/pay/check?email=" + encodeURIComponent(email || "") +
                  "&license=" + encodeURIComponent(license || ""));
  }

  function applyLicense(email, license, planId, until) {
    state.license = String(license || "").trim().toUpperCase();
    state.licenseEmail = String(email || "").trim().toLowerCase();
    state.plan = PLANS[planId] ? planId : "";
    state.until = Number(until) || 0;
    save(); syncUI();
  }

  function untilText() {
    if (!state.until) return "";
    var d = new Date(state.until * 1000);
    return dateStr(d);
  }

  function syncUI() {
    var p = plan();
    var badge = $("plan-badge"), usage = $("plan-usage"), paid = $("paid-note");
    if (!p) {
      if (badge) badge.textContent = "Подписка не оформлена";
      if (usage) usage.textContent = "расчёты бесплатны; PDF и больше 3 сохранённых чеков в месяц — по подписке";
    } else {
      if (badge) badge.textContent = "Тариф «" + p.name + "» активен" +
        (state.until ? " — до " + untilText() : "");
      if (usage) usage.textContent = p.pdf
        ? "PDF с брендированной шапкой, чеки без ограничений"
        : "чеки: " + checksMonthCount() + " из " + p.checks + " в этом месяце";
    }
    if (paid) {
      paid.hidden = !p;
      if (p) {
        var untilEl = $("paid-until");
        if (untilEl) untilEl.textContent = state.until ? ("Оплачено до " + untilText()) : "";
      }
    }
    var pdfBtn = $("ch-pdf");
    if (pdfBtn) {
      var allowed = !!(p && p.pdf);
      pdfBtn.disabled = !allowed;
      pdfBtn.title = allowed ? "" : "Экспорт в PDF — от тарифа «Базовый»; брендированная шапка — «Премиум»";
    }
    var keyInput = $("key-input");
    if (keyInput && state.license && !keyInput.value) keyInput.value = state.license;
    var keyEmail = $("key-email");
    if (keyEmail && state.licenseEmail && !keyEmail.value) keyEmail.value = state.licenseEmail;
  }

  /* ---------- расчёт налога ---------- */
  function calcTax() {
    var income = num(state.income);
    var out = $("calc-result");
    var st = $("calc-status");
    if (!isFinite(income) || income <= 0) {
      out.innerHTML = '<p class="out-empty">Введите доход за период — например, 120 000 ₽.</p>';
      if (st) st.textContent = "";
      return;
    }
    var rate = parseFloat(state.rate);
    var tax = income * rate / 100;
    var net = income - tax;

    var year = num(state.yearIncome);
    var yearTotal = (isFinite(year) ? year : 0) + income;
    var rest = LIMIT_YEAR - yearTotal;
    var used = yearTotal / LIMIT_YEAR * 100;

    var period = state.period;
    var periodName = period === "month" ? "месяц" : (period === "quarter" ? "квартал" : "год");
    var limitNote = "";
    var limitClass = "ok";
    if (rest <= 0) {
      limitClass = "bad";
      limitNote = "Лимит 2,4 млн ₽ выбран. НПД больше не применяется — нужна другая система налогообложения (обычно УСН).";
    } else if (rest < LIMIT_YEAR * 0.1) {
      limitClass = "warn";
      limitNote = "Осталось меньше 10 % лимита (" + money(rest) + "). Дальше — либо УСН, либо успевайте до конца года.";
    } else if (rest < LIMIT_YEAR * 0.25) {
      limitClass = "warn";
      limitNote = "Лимит расходуется быстро: осталось " + money(rest) + " из 2 400 000 ₽.";
    }

    out.innerHTML =
      '<div class="res-main"><span class="res-num">' + money(tax) + '</span>' +
      '<span class="res-cap">налог НПД ' + rate + ' % за ' + periodName + '</span></div>' +
      '<ul class="res-list">' +
      '<li><span>Доход</span><b>' + money(income) + '</b></li>' +
      '<li><span>Налог ' + rate + ' %</span><b>' + money(tax) + '</b></li>' +
      '<li><span>На руки</span><b>' + money(net) + '</b></li>' +
      '<li><span>Доход за год (нарастающим)</span><b>' + money(yearTotal) + '</b></li>' +
      '<li><span>Остаток лимита 2,4 млн ₽</span><b>' + money(rest) + '</b></li>' +
      '</ul>' +
      '<div class="limit-bar"><i style="width:' + Math.min(100, Math.max(0, used)).toFixed(1) + '%"></i></div>' +
      '<p class="res-note ' + limitClass + '">' + (limitNote || "Лимит 2,4 млн ₽ в год не превышен — всё в порядке.") + '</p>';

    if (st) st.textContent = "Посчитано: налог " + money(tax) + ", на руки " + money(net) + ".";
    renderMiniTable();
  }

  function renderMiniTable() {
    var box = $("mini-table");
    if (!box) return;
    box.innerHTML =
      '<ul class="res-list">' +
      '<li><span>Физлица (4 %)</span><b>4 %</b></li>' +
      '<li><span>Юрлица (6 %)</span><b>6 %</b></li>' +
      '<li><span>Лимит в год</span><b>2 400 000 ₽</b></li>' +
      '<li><span>Уплата налога</span><b>до 28-го числа</b></li>' +
      '<li><span>Декларация</span><b>до 25-го числа</b></li>' +
      '</ul>';
  }

  /* ---------- ставка и цена заказа ---------- */
  function calcOrder() {
    var sum = num(state.orderSum);
    var share = num(state.share);
    var rate = parseFloat(state.orderRate);
    var want = num(state.want);
    var out = $("order-result");
    var st = $("order-status");
    if (!isFinite(sum) || sum <= 0) {
      out.innerHTML = '<p class="out-empty">Введите сумму заказа — например, 50 000 ₽.</p>';
      if (st) st.textContent = "";
      return;
    }
    if (!isFinite(share) || share <= 0 || share > 100) share = 100;
    var income = sum * share / 100;
    var tax = income * rate / 100;
    var net = income - tax;

    var priceBlock = "";
    if (isFinite(want) && want > 0) {
      /* Сколько взять с клиента, чтобы на руках осталось want:
         net = price * share/100 * (1 - rate/100) */
      var k = (share / 100) * (1 - rate / 100);
      var price = want / k;
      var taxFromPrice = price * share / 100 * rate / 100;
      priceBlock =
        '<div class="res-main"><span class="res-num">' + money(price) + '</span>' +
        '<span class="res-cap">надо взять с клиента, чтобы осталось ' + money(want) + '</span></div>' +
        '<ul class="res-list">' +
        '<li><span>Сумма заказа с клиента</span><b>' + money(price) + '</b></li>' +
        '<li><span>Ваша доля (' + share + ' %)</span><b>' + money(price * share / 100) + '</b></li>' +
        '<li><span>Налог ' + rate + ' %</span><b>' + money(taxFromPrice) + '</b></li>' +
        '<li><span>На руках</span><b>' + money(want) + '</b></li>' +
        '</ul>';
    }

    out.innerHTML =
      '<div class="res-main"><span class="res-num">' + money(net) + '</span>' +
      '<span class="res-cap">на руки с заказа ' + money(sum) + ' при доле ' + share + ' %</span></div>' +
      '<ul class="res-list">' +
      '<li><span>Сумма заказа</span><b>' + money(sum) + '</b></li>' +
      '<li><span>Ваша доля (' + share + ' %)</span><b>' + money(income) + '</b></li>' +
      '<li><span>Налог ' + rate + ' %</span><b>' + money(tax) + '</b></li>' +
      '<li><span>На руки</span><b>' + money(net) + '</b></li>' +
      '</ul>' + priceBlock;

    if (st) st.textContent = priceBlock
      ? "С заказа " + money(sum) + " на руках " + money(net) + ". Чтобы осталось " + money(want) + " — берите " + money(price) + "."
      : "С заказа " + money(sum) + " на руках " + money(net) + ".";
  }

  /* ---------- чек ---------- */
  var canvas, ctx;

  function receiptData() {
    return {
      fio: state.chFio.trim(),
      inn: state.chInn.trim(),
      date: state.chDate ? dateFromIso(state.chDate) : dateStr(new Date()),
      sum: num(state.chSum),
      service: state.chService.trim(),
      num: state.chNum.trim() || nextCheckNumber(),
      rate: parseFloat(state.rate)
    };
  }

  function nextCheckNumber() {
    var n = (state.checks || []).length + 1;
    return String(n).padStart(4, "0");
  }

  function drawReceipt() {
    if (!ctx) return;
    var d = receiptData();
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    var branded = !!(plan() && plan().branded);
    var pad = 48;

    /* шапка */
    ctx.fillStyle = branded ? "#0a0f1f" : "#f2f4f7";
    ctx.fillRect(0, 0, W, 190);
    if (branded) {
      ctx.fillStyle = "#e6c065";
      ctx.font = "700 46px ManropeLocal, sans-serif";
      ctx.fillText("❄ КАСПЕР", pad, 84);
      ctx.fillStyle = "#f3f6fc";
      ctx.font = "700 30px ManropeLocal, sans-serif";
      ctx.fillText("Калькулятор НПД", pad, 126);
      ctx.fillStyle = "#a9b6d4";
      ctx.font = "400 20px ManropeLocal, sans-serif";
      ctx.fillText("Чек самозанятого · НПД, без НДС", pad, 158);
    } else {
      ctx.fillStyle = "#0a0f1f";
      ctx.font = "700 40px ManropeLocal, sans-serif";
      ctx.fillText("❄ Чек самозанятого", pad, 84);
      ctx.fillStyle = "#3b4763";
      ctx.font = "400 22px ManropeLocal, sans-serif";
      ctx.fillText("НПД, без НДС · " + d.date, pad, 126);
    }

    ctx.fillStyle = "#0a0f1f";
    var y = 250;
    ctx.font = "700 24px ManropeLocal, sans-serif";
    ctx.fillText("Продавец: " + (d.fio || "—"), pad, y);
    ctx.font = "400 22px ManropeLocal, sans-serif";
    ctx.fillText("ИНН: " + (d.inn || "—"), pad, y + 34);
    y += 92;

    ctx.fillStyle = "#3b4763";
    ctx.font = "400 22px ManropeLocal, sans-serif";
    ctx.fillText("Дата: " + d.date, pad, y);
    ctx.fillText("Номер чека: " + d.num, pad, y + 32);
    y += 84;

    ctx.strokeStyle = "#d8dee9";
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += 46;

    ctx.fillStyle = "#0a0f1f";
    ctx.font = "700 30px ManropeLocal, sans-serif";
    ctx.fillText("Услуга:", pad, y);
    ctx.font = "400 24px ManropeLocal, sans-serif";
    var svc = d.service || "—";
    wrapText(ctx, svc, pad, y + 34, W - pad * 2, 30);
    y += 34 + Math.max(30, linesCount(ctx, svc, W - pad * 2) * 30) + 26;

    ctx.strokeStyle = "#d8dee9";
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += 52;

    ctx.fillStyle = "#0a0f1f";
    ctx.font = "700 34px ManropeLocal, sans-serif";
    var sumText = isFinite(d.sum) ? money(d.sum) : "—";
    ctx.textAlign = "right";
    ctx.fillText(sumText, W - pad, y);
    ctx.font = "400 22px ManropeLocal, sans-serif";
    ctx.fillStyle = "#3b4763";
    ctx.fillText("Итого к оплате", W - pad, y + 32);
    ctx.textAlign = "left";
    y += 78;

    ctx.font = "400 20px ManropeLocal, sans-serif";
    ctx.fillStyle = "#6b7896";
    ctx.fillText("Налог НПД " + d.rate + " % (" + (d.rate === 6 ? "юридическое лицо" : "физическое лицо") + ")", pad, y);
    ctx.fillText("НДС не облагается (п. 2 ст. 145 НК РФ)", pad, y + 30);
    y += 78;

    ctx.strokeStyle = "#d8dee9";
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += 46;

    ctx.fillStyle = "#3b4763";
    ctx.font = "400 19px ManropeLocal, sans-serif";
    ctx.fillText("Запись в реестре чеков: «Мой налог»", pad, y);
    ctx.fillText("Формат чека — 54-ФЗ, ст. 1.1. Документ сформирован в браузере.", pad, y + 28);
    y += 72;

    if (branded) {
      ctx.fillStyle = "#0a0f1f";
      ctx.fillRect(pad, y, W - pad * 2, 74);
      ctx.fillStyle = "#e6c065";
      ctx.font = "700 26px ManropeLocal, sans-serif";
      ctx.fillText("Сделано в «Калькуляторе НПД»", pad + 24, y + 46);
    } else {
      ctx.fillStyle = "#98a3bd";
      ctx.font = "400 17px ManropeLocal, sans-serif";
      ctx.fillText("Калькулятор НПД · kasper-vercel.vercel.app/npd", pad, y);
    }
  }

  function linesCount(c, text, maxW) {
    var words = String(text).split(" ");
    var lines = 1, cur = "";
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + " " + words[i] : words[i];
      if (c.measureText(t).width > maxW && cur) { lines++; cur = words[i]; }
      else cur = t;
    }
    return lines;
  }

  function wrapText(c, text, x, y, maxW, lh) {
    var words = String(text).split(" ");
    var cur = "";
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + " " + words[i] : words[i];
      if (c.measureText(t).width > maxW && cur) {
        c.fillText(cur, x, y); y += lh; cur = words[i];
      } else cur = t;
    }
    c.fillText(cur, x, y);
  }

  /* ---------- экспорт PDF (без внешних библиотек) ---------- */
  /* Рисуем чек в canvas, кодируем как JPEG (DCTDecode) и вкладываем
     изображением в минимальный PDF — без внешних сервисов и библиотек. */
  function buildPdf(jpegBytes, jpegW, jpegH, pageW, pageH) {
    var enc = new TextEncoder();
    var chunks = [];
    var offsets = [];
    var pos = 0;
    function push(bytes) { chunks.push(bytes); pos += bytes.length; }
    function pushStr(s) { push(enc.encode(s)); }

    pushStr("%PDF-1.4\n");
    var objs = [];

    function obj(num, body, streamBytes) {
      offsets[num] = pos;
      pushStr(num + " 0 obj\n" + body + "\n");
      if (streamBytes) {
        pushStr("stream\n");
        push(streamBytes);
        pushStr("\nendstream\n");
      }
      pushStr("endobj\n");
      objs.push(num);
    }

    var content = "q " + pageW.toFixed(2) + " 0 0 " + pageH.toFixed(2) + " 0 0 cm /Im0 Do Q\n";

    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pageW.toFixed(2) + " " + pageH.toFixed(2) +
           "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    obj(4, "<< /Type /XObject /Subtype /Image /Width " + jpegW + " /Height " + jpegH +
           " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpegBytes.length + " >>",
        jpegBytes);
    obj(5, "<< /Length " + content.length + " >>", enc.encode(content));

    var xrefPos = pos;
    var n = 6;
    var xref = "xref\n0 " + n + "\n0000000000 65535 f \n";
    for (var i = 1; i < n; i++) {
      xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    }
    pushStr(xref);
    pushStr("trailer\n<< /Size " + n + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");

    var total = 0, arr = [];
    for (var j = 0; j < chunks.length; j++) { arr.push(chunks[j]); total += chunks[j].length; }
    var out = new Uint8Array(total), off = 0;
    for (var k = 0; k < arr.length; k++) { out.set(arr[k], off); off += arr[k].length; }
    return out;
  }

  function download(bytes, mime, filename) {
    var blob = new Blob([bytes], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
  }

  function exportPdf() {
    var st = $("ch-status");
    var p = plan();
    if (!p || !p.pdf) {
      if (st) st.textContent = "Экспорт в PDF — в тарифе «Базовый» (199 ₽/мес) и выше. Брендированная шапка в PDF — в тарифе «Премиум» (299 ₽/мес). Оформите подписку ниже.";
      goToLead("npd_premium");
      return;
    }
    drawReceipt();
    var dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    var b64 = dataUrl.split(",")[1];
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    /* A4: 595 x 842 pt */
    var pdf = buildPdf(bytes, canvas.width, canvas.height, 595, 842);
    var d = receiptData();
    download(pdf, "application/pdf", "chek-npd-" + d.date.replace(/\./g, "-") + "-" + d.num.replace(/[^\w]/g, "") + ".pdf");
    if (st) st.textContent = "PDF скачан. Чек можно загрузить в «Мой налог» или отправить клиенту.";
  }

  function exportPng() {
    var st = $("ch-status");
    drawReceipt();
    canvas.toBlob(function (blob) {
      if (!blob) { if (st) st.textContent = "Не удалось сохранить PNG."; return; }
      var d = receiptData();
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "chek-npd-" + d.date.replace(/\./g, "-") + ".png";
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
      if (st) st.textContent = "PNG сохранён.";
    }, "image/png");
  }

  function saveCheck() {
    var st = $("ch-status");
    var d = receiptData();
    if (!d.fio || !d.inn || !isFinite(d.sum)) {
      if (st) st.textContent = "Заполните ФИО, ИНН и сумму — без них чек не сохранить.";
      return;
    }
    var p = plan();
    if (p && p.checks !== Infinity && checksMonthCount() >= p.checks) {
      if (st) st.textContent = "В этом месяце использовано " + p.checks + " чеков по тарифу «" + p.name + "». Дальше — «Премиум» без ограничений.";
      return;
    }
    if (!p && checksMonthCount() >= 3) {
      if (st) st.textContent = "Без подписки можно сохранить 3 чека в месяц. Тариф «Базовый» — 10 чеков в месяц, «Премиум» — без ограничений.";
      return;
    }
    state.checks.unshift({
      fio: d.fio, inn: d.inn, date: d.date, sum: d.sum,
      service: d.service, num: d.num, rate: d.rate, ts: Date.now()
    });
    state.checks = state.checks.slice(0, 200);
    save(); renderSaved(); syncUI();
    if (st) st.textContent = "Чек сохранён в «Мои чеки». Данные только в вашем браузере.";
  }

  function renderSaved() {
    var box = $("saved-list"), wrapBox = $("saved-block");
    if (!box) return;
    var list = state.checks || [];
    if (!list.length) { if (wrapBox) wrapBox.hidden = true; box.innerHTML = ""; return; }
    if (wrapBox) wrapBox.hidden = false;
    box.innerHTML = list.map(function (c, i) {
      return '<div class="saved-item"><b>' + esc(c.num) + '</b> · ' + esc(c.date) + ' · ' + esc(money(c.sum)) +
        '<span class="muted">' + esc(c.service || "без услуги") + '</span>' +
        '<button type="button" class="btn ghost btn-sm" data-del="' + i + '">Удалить</button></div>';
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll("[data-del]"), function (b) {
      b.addEventListener("click", function () {
        var i = parseInt(b.getAttribute("data-del"), 10);
        state.checks.splice(i, 1); save(); renderSaved(); syncUI();
      });
    });
  }

  /* ---------- напоминания ---------- */
  function renderReminders() {
    var out = $("rm-result");
    if (!out) return;
    var limit = num(state.rmLimit);
    var items = [];
    if (isFinite(limit) && limit > 0) {
      var rest = LIMIT_YEAR - limit;
      var used = limit / LIMIT_YEAR * 100;
      var cls = rest <= 0 ? "bad" : (rest < LIMIT_YEAR * 0.1 ? "warn" : "ok");
      var note = rest <= 0
        ? "Лимит 2,4 млн ₽ превышен — НПД больше не применяется."
        : (rest < LIMIT_YEAR * 0.1 ? "Осталось " + money(rest) + " — стоит проверить, нужна ли УСН." : "Лимит не превышен.");
      items.push('<div class="res-main"><span class="res-num">' + money(rest) + '</span>' +
        '<span class="res-cap">остаток лимита 2,4 млн ₽ (израсходовано ' + used.toFixed(1) + ' %)</span></div>' +
        '<div class="limit-bar"><i style="width:' + Math.min(100, used).toFixed(1) + '%"></i></div>' +
        '<p class="res-note ' + cls + '">' + note + '</p>');
    }
    var dt = daysLeft(state.rmTax);
    if (dt !== null) {
      items.push('<div class="rem-item ' + (dt < 0 ? "bad" : (dt <= 3 ? "warn" : "ok")) + '">' +
        '<b>' + (dt < 0 ? "Просрочено" : "Осталось " + dt + " " + plural(dt, "день", "дня", "дней")) + '</b>' +
        '<span>Уплата налога НПД — ' + esc(dateFromIso(state.rmTax)) + ' (до 28-го числа месяца после расчётного)</span></div>');
    }
    var dd = daysLeft(state.rmDecl);
    if (dd !== null) {
      items.push('<div class="rem-item ' + (dd < 0 ? "bad" : (dd <= 3 ? "warn" : "ok")) + '">' +
        '<b>' + (dd < 0 ? "Просрочено" : "Осталось " + dd + " " + plural(dd, "день", "дня", "дней")) + '</b>' +
        '<span>Декларация — ' + esc(dateFromIso(state.rmDecl)) + ' (до 25-го числа месяца после квартала)</span></div>');
    }
    if (!items.length) {
      items.push('<p class="out-empty">Укажите доход с начала года и даты — приложение посчитает остаток лимита и покажет, сколько дней осталось до уплаты налога и подачи декларации.</p>');
    }
    out.innerHTML = items.join("");
  }

  /* ---------- тарифы, оплата и активация ---------- */
  function goToLead(planId) {
    var sel = $("lead-plan");
    if (sel && planId && PLANS[planId]) sel.value = planId;
    var sec = document.getElementById("lead");
    if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    var e = $("lead-email");
    if (e && !e.value) e.focus();
  }

  /* Заявка на оплату: сервер выдаёт лицензионный ключ и реквизиты. */
  function bindLeadForm() {
    var form = $("lead-form");
    if (!form) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var st = $("lead-status");
      var box = $("pay-box");
      var email = ($("lead-email") ? $("lead-email").value.trim() : "").toLowerCase();
      var planId = $("lead-plan").value;
      var contact = ($("lead-contact") ? $("lead-contact").value.trim() : "");
      if (!contact) {
        if (st) st.textContent = "Укажите Telegram или телефон — через него я подтвержу оплату и выдам доступ.";
        return;
      }
      var consent = form.querySelector('input[name="consent"]');
      if (consent && !consent.checked) {
        if (st) st.textContent = "Отметьте согласие на обработку персональных данных.";
        return;
      }
      if (!email || email.indexOf("@") === -1 || email.indexOf(".") === -1) {
        if (st) st.textContent = "Укажите почту — она нужна, чтобы выдать лицензионный ключ и привязать оплату к аккаунту.";
        return;
      }
      if (!PLANS[planId]) { if (st) st.textContent = "Выберите тариф."; return; }
      if (st) st.textContent = "Отправляем заявку…";
      if (box) box.hidden = true;
      apiPost("/pay/request", { email: email, plan: planId, app: "npd" }).then(function (data) {
        state.license = String(data.license || "").trim().toUpperCase();
        state.licenseEmail = email;
        save();
        renderPayBox(data);
        if (st) st.textContent = "Готово. Оплатите по реквизитам ниже — и пришлите лицензионный ключ в Telegram @Andrik4444, я активирую доступ вручную.";
        notifyTracker(email, planId, contact);
      }).catch(function (err) {
        if (st) st.textContent = "Не удалось создать заявку (" + (err && err.message ? err.message : "ошибка") +
          "). Напишите в Telegram @Andrik4444 или попробуйте ещё раз через минуту.";
      });
    });
  }

  /* Дополнительное уведомление владельца (трекер). Ошибка не влияет на оплату. */
  function notifyTracker(email, planId, contact) {
    try {
      var body = new URLSearchParams();
      body.set("offer_id", "svc-npd");
      body.set("sub1", "npd");
      body.set("source", "landing");
      body.set("task", "Подписка НПД");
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

  function renderPayBox(data) {
    var box = $("pay-box");
    if (!box) return;
    var p = PLANS[data.plan] || null;
    var pay = data.payment || {};
    var amount = Number(data.amount) || (p ? p.price : 0);
    var days = data.days || 30;
    box.innerHTML =
      '<h3 class="out-sub">Оплата подписки «' + esc(p ? p.name : "Калькулятор НПД") + "»</h3>" +
      '<ul class="res-list">' +
      '<li><span>Сумма к оплате</span><b>' + money(amount) + "</b></li>" +
      '<li><span>Срок доступа</span><b>' + days + " " + plural(days, "день", "дня", "дней") + "</b></li>" +
      '<li><span>Карта (Т-Банк)</span><b>' + esc(pay.card || "2200 7021 8002 0617") + "</b></li>" +
      '<li><span>ИНН получателя</span><b>' + esc(pay.inn || "410225542401") + "</b></li>" +
      '<li><span>Получатель</span><b>' + esc(pay.recipient || "Каспухский Андрей Игоревич") + "</b></li>" +
      "</ul>" +
      '<p class="res-note warn">Оплата на карту, активируем вручную. Чек 54-ФЗ формируете сами в приложении — раздел «Чек самозанятого».</p>' +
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
      checkLicense(email, key).then(function (data) {
        if (data && data.active && PLANS[data.plan]) {
          applyLicense(email, key, data.plan, data.expires_at);
          if (st) st.textContent = "Тариф «" + PLANS[data.plan].name + "» активирован" +
            (data.expires_at ? " — доступ до " + untilText() : "") + ". Спасибо!";
        } else if (data && data.found) {
          applyLicense(email, key, data.plan || "", 0);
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
    if (!state.license || !state.licenseEmail) { syncUI(); return; }
    checkLicense(state.licenseEmail, state.license).then(function (data) {
      if (data && data.active && PLANS[data.plan]) {
        applyLicense(state.licenseEmail, state.license, data.plan, data.expires_at);
      } else if (data && !data.found) {
        state.license = ""; state.licenseEmail = ""; state.plan = ""; state.until = 0;
        save(); syncUI();
      } else {
        syncUI();
      }
    }).catch(function () { syncUI(); });
  }

  /* ---------- привязка полей ---------- */
  function bindInputs() {
    /* id элемента -> ключ состояния */
    var map = {
      income: "income", period: "period", "year-income": "yearIncome",
      "order-sum": "orderSum", share: "share", "order-rate": "orderRate", want: "want",
      "ch-fio": "chFio", "ch-inn": "chInn", "ch-date": "chDate", "ch-sum": "chSum",
      "ch-service": "chService", "ch-num": "chNum",
      "rm-limit": "rmLimit", "rm-tax": "rmTax", "rm-decl": "rmDecl"
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var key = map[id];
      var ev = (el.tagName === "SELECT") ? "change" : "input";
      el.addEventListener(ev, function () {
        state[key] = el.value;
        save();
        if (id.indexOf("ch") === 0) { if (!state.chNum) { $("ch-num").value = nextCheckNumber(); } drawReceipt(); }
        if (id.indexOf("rm") === 0) renderReminders();
      });
    });
    /* селектор ставки в разделе «Ставка и цена заказа» */
    var orderRate = $("order-rate");
    if (orderRate) orderRate.addEventListener("change", function () {
      state.orderRate = orderRate.value; save();
    });

    /* ставка 4 % / 6 % */
    var rateBtns = document.querySelectorAll(".rate-btn");
    Array.prototype.forEach.call(rateBtns, function (b) {
      b.addEventListener("click", function () {
        state.rate = b.getAttribute("data-rate");
        save(); syncRateButtons(); calcTax();
      });
    });

    /* кнопки тарифов */
    Array.prototype.forEach.call(document.querySelectorAll("[data-plan]"), function (b) {
      b.addEventListener("click", function () { goToLead(b.getAttribute("data-plan")); });
    });

    /* поле ключа — Enter отправляет проверку */
    var keyInput = $("key-input");
    if (keyInput) keyInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); var b = $("key-apply"); if (b) b.click(); }
    });
  }

  function syncRateButtons() {
    Array.prototype.forEach.call(document.querySelectorAll(".rate-btn"), function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-rate") === state.rate);
    });
    var hint = $("rate-hint");
    if (hint) hint.textContent = state.rate === "6"
      ? "6 % — работа с юридическими лицами и ИП."
      : "4 % — работа с физлицами (физическими лицами).";
  }

  function fillFields() {
    var map = {
      income: "income", period: "period", "year-income": "yearIncome",
      "order-sum": "orderSum", share: "share", "order-rate": "orderRate", want: "want",
      "ch-fio": "chFio", "ch-inn": "chInn", "ch-date": "chDate", "ch-sum": "chSum",
      "ch-service": "chService", "ch-num": "chNum",
      "rm-limit": "rmLimit", "rm-tax": "rmTax", "rm-decl": "rmDecl"
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el && state[map[id]] !== undefined && state[map[id]] !== "") el.value = state[map[id]];
    });
    if (!$("ch-date").value) $("ch-date").value = isoDate(new Date());
    if (!$("ch-num").value) $("ch-num").value = nextCheckNumber();
    if (!$("ch-inn").value) $("ch-inn").value = "";
    syncRateButtons();
  }

  function bindButtons() {
    var calcBtn = $("calc-btn");
    if (calcBtn) calcBtn.addEventListener("click", function () { calcTax(); });
    var calcReset = $("calc-reset");
    if (calcReset) calcReset.addEventListener("click", function () {
      state.income = ""; state.yearIncome = "";
      $("income").value = ""; $("year-income").value = "";
      calcTax(); save();
    });
    var orderBtn = $("order-btn");
    if (orderBtn) orderBtn.addEventListener("click", function () { calcOrder(); });
    var chPdf = $("ch-pdf");
    if (chPdf) chPdf.addEventListener("click", exportPdf);
    var chPng = $("ch-png");
    if (chPng) chPng.addEventListener("click", exportPng);
    var chSave = $("ch-save");
    if (chSave) chSave.addEventListener("click", saveCheck);
    var rmSave = $("rm-save");
    if (rmSave) rmSave.addEventListener("click", function () {
      renderReminders(); save();
      var st = $("rm-status");
      if (st) st.textContent = "Напоминания сохранены в этом браузере. Без интернета и без push — просто счётчик дней.";
    });

  }

  function registerSW() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  function init() {
    canvas = $("ch-canvas");
    if (canvas) ctx = canvas.getContext("2d");
    load();
    fillFields();
    syncUI();
    bindInputs();
    bindButtons();
    bindLeadForm();
    calcTax();
    calcOrder();
    renderMiniTable();
    renderSaved();
    renderReminders();
    drawReceipt();
    bindKeyForm();
    refreshSubscription();
    registerSW();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
