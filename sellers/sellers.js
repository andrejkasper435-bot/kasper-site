// Формы раздела /sellers: отправка в трекер FCN, offer_id=svc-sellers,
// sub1 фиксирует конкретную услугу, UTM-метки добавляются из адресной строки.
// Отправка идёт JSON-ом: трекер принимает application/json, поэтому заявка
// падает в базу без перезагрузки страницы (multipart раньше отбивался 400).
(function () {
  var T = "https://fcn-tracker-495.spru.run";
  var OFFER = "svc-sellers";

  function utmParams() {
    var q = new URLSearchParams(location.search);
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

  // Собираем payload из формы: только заполненные поля.
  function collect(form) {
    var data = {};
    var fd = new FormData(form);
    fd.forEach(function (v, k) {
      if (v === null || v === undefined) return;
      v = String(v).trim();
      if (!v) return;
      if (k === "consent") v = "1";
      data[k] = v.slice(0, 256);
    });
    var q = new URLSearchParams(location.search);
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = q.get(k);
      if (v && !data[k]) data[k] = v.slice(0, 128);
    });
    data.offer_id = OFFER;
    if (!data.sub1) data.sub1 = "sellers-hub";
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

  injectUtmFields();

  document.querySelectorAll("form.lead-form").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (!f.checkValidity()) return;
      e.preventDefault();
      var btn = f.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Отправляю…"; }
      var payload = collect(f);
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
})();
