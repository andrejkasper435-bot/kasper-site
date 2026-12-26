// Формы раздела /sellers: отправка в трекер FCN, offer_id=svc-sellers,
// sub1 фиксирует конкретную услугу, UTM-метки добавляются из адресной строки.
// Отправка идёт JSON-ом: трекер принимает application/json, поэтому заявка
// падает в базу без перезагрузки страницы (multipart раньше отбивался 400).
// Дополнительно считаем микроконверсии: клик по кнопке «Оставить заявку»
// и клик по Telegram фиксируются в трекере как клик с меткой страницы.
(function () {
  var T = "https://fcn-tracker-495.spru.run";
  var OFFER = "svc-sellers";
  var TG = "https://t.me/Andrik4444";

  function qs() {
    return new URLSearchParams(location.search);
  }

  function utmParams() {
    var q = qs();
    var out = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = (q.get(k) || "").slice(0, 128);
      if (v) out[k] = v;
    });
    return out;
  }

  function injectUtmFields() {
    var u = utmParams();
    if (!Object.keys(u).length) return;
    document.querySelectorAll("form.lead-form").forEach(function (f) {
      Object.keys(u).forEach(function (k) {
        if (f.querySelector('input[name="' + k + '"]')) return;
        var i = document.createElement("input");
        i.type = "hidden";
        i.name = k;
        i.value = u[k];
        f.appendChild(i);
      });
    });
  }

  function showOk(form) {
    var box = form.parentNode.querySelector(".lead-ok");
    if (!box) box = form.nextElementSibling;
    if (box) box.hidden = false;
    form.hidden = true;
    if (box && box.scrollIntoView) box.scrollIntoView({ block: "center" });
  }

  // Метка источника: из адресной строки, иначе из метки страницы.
  function sourceLabel(pageSub) {
    var q = qs();
    var urlSub = q.get("sub1");
    if (urlSub) return urlSub.slice(0, 128);
    var us = q.get("utm_source");
    if (us) return (pageSub + "-" + us).slice(0, 128);
    return pageSub;
  }

  // Микроконверсия: клик фиксируется в трекере как клик по своей услуге.
  function trackClick(pageSub, kind) {
    try {
      var q = new URLSearchParams();
      q.set("offer_id", OFFER);
      q.set("sub1", sourceLabel(pageSub));
      q.set("sub2", kind);
      q.set("url", "https://kasper-vercel.vercel.app/favicon.svg");
      var u = utmParams();
      Object.keys(u).forEach(function (k) { q.set(k, u[k]); });
      var img = document.createElement("img");
      img.src = T + "/click?" + q.toString();
      img.alt = "";
      img.width = 1;
      img.height = 1;
      img.style.position = "absolute";
      img.style.opacity = "0";
      document.body.appendChild(img);
    } catch (e) { /* трекинг не критичен */ }
  }

  // Собираем payload из формы: только заполненные поля.
  function collect(form, pageSub) {
    var data = {};
    var fd = new FormData(form);
    fd.forEach(function (v, k) {
      if (v === null || v === undefined) return;
      v = String(v).trim();
      if (!v) return;
      if (k === "consent") v = "1";
      data[k] = v.slice(0, 256);
    });
    var q = qs();
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = q.get(k);
      if (v && !data[k]) data[k] = v.slice(0, 128);
    });
    // Выбор способа связи: телефон или Telegram. Трекер принимает оба поля,
    // поэтому переносим значение в нужное имя (telegram/contact).
    var ct = data.contact_type;
    if (ct === "telegram" && data.phone) {
      data.telegram = data.phone;
      delete data.phone;
    } else if (ct === "phone" && data.telegram) {
      data.phone = data.telegram;
      delete data.telegram;
    }
    if (!data.phone && !data.telegram && !data.contact) {
      var inp = form.querySelector('input[name="phone"], input[name="telegram"]');
      if (inp && inp.value.trim()) {
        if (ct === "telegram") data.telegram = inp.value.trim();
        else data.phone = inp.value.trim();
      }
    }
    // Площадка, объём, бюджет и срок из формы у трекера отдельных полей нет,
    // поэтому собираем их в task — так данные заявки не теряются.
    var extra = [];
    ["platform", "sku_count", "budget", "deadline", "photos"].forEach(function (k) {
      if (data[k]) extra.push(k + "=" + data[k]);
    });
    if (extra.length) {
      var t = (data.task ? data.task + " | " : "") + extra.join(" | ");
      data.task = t.slice(0, 256);
    }
    data.offer_id = OFFER;
    if (!data.sub1) data.sub1 = pageSub;
    // Метка из адресной строки важнее метки страницы: она ведёт к источнику.
    var urlSub = q.get("sub1");
    if (urlSub) data.sub1 = urlSub.slice(0, 128);
    else {
      var us = q.get("utm_source");
      if (us) data.sub1 = String(data.sub1).slice(0, 100) + "-" + us;
    }
    if (!data.consent) data.consent = "1";
    return data;
  }

  // Метка страницы из скрытого поля формы (она уже на странице задана).
  function pageSub(form) {
    var f = form && form.querySelector('input[name="sub1"]');
    var v = f && f.value ? String(f.value).trim() : "";
    return v || "sellers";
  }

  injectUtmFields();

  document.querySelectorAll("form.lead-form").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (!f.checkValidity()) return;
      e.preventDefault();
      var btn = f.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Отправляю…"; }
      var payload = collect(f, pageSub(f));
      trackClick(payload.sub1, "submit");
      fetch(T + "/lead", {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          if (!r.ok) throw new Error("http " + r.status);
          return r.text();
        })
        .then(function () { showOk(f); })
        .catch(function () {
          // Сеть недоступна — отправляем нативно, заявка всё равно уйдёт.
          if (btn) { btn.disabled = false; btn.textContent = "Отправить заявку"; }
          f.submit();
        });
    });
  });

  // Telegram-кнопки: подставляем готовый текст запроса и считаем клик.
  document.querySelectorAll('a[href*="t.me/Andrik4444"]').forEach(function (a) {
    var msg = a.getAttribute("data-tg-text") || "Здравствуйте! Нужна услуга для селлера Ozon/WB.";
    var q = qs();
    var s = q.get("sub1");
    if (s) msg += " Источник: " + s + ".";
    a.setAttribute("href", TG + "?text=" + encodeURIComponent(msg));
    a.addEventListener("click", function () {
      var sub = q.get("sub1") || (a.getAttribute("data-sub") || "sellers");
      trackClick(sub, "telegram");
    });
  });

  // Кнопки «Оставить заявку» (anchors) — считаем клик до скролла.
  document.querySelectorAll('a[href="#zayavka"], a.cta[href*="/sellers/"]').forEach(function (a) {
    a.addEventListener("click", function () {
      var q2 = qs();
      var sub = q2.get("sub1") || "sellers";
      trackClick(sub, "cta");
    });
  });

  // Липкая кнопка на мобильных: быстрый контакт без скролла к форме.
  if (!document.querySelector(".sticky-cta") && window.matchMedia("(max-width: 980px)").matches) {
    var bar = document.createElement("div");
    bar.className = "sticky-cta";
    var tel = document.createElement("a");
    tel.className = "sticky-cta-btn sticky-cta-tg";
    tel.href = TG + "?text=" + encodeURIComponent("Здравствуйте! Нужна услуга для селлера Ozon/WB.");
    tel.target = "_blank";
    tel.rel = "noopener";
    tel.textContent = "Написать в Telegram";
    var zay = document.createElement("a");
    zay.className = "sticky-cta-btn sticky-cta-form";
    zay.href = "#zayavka";
    zay.textContent = "Оставить заявку";
    zay.addEventListener("click", function () {
      var q3 = qs();
      trackClick(q3.get("sub1") || "sellers", "sticky");
    });
    bar.appendChild(tel);
    bar.appendChild(zay);
    document.body.appendChild(bar);
  }
})();
