// Единый обработчик форм заявки для страниц без app.js (blog, offer, apps, downloads, kalkulyator).
// Отправка — AJAX POST на трекер FCN, показ блока «Заявка принята», резервный путь — обычная отправка формы.
// Поля не меняются: имя, телефон и согласие обязательны (валидация браузера + проверка согласия).
(function () {
  var T = "https://fcn-tracker-495.spru.run";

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
    var box = null;
    var p = form.parentNode;
    while (p && !box) {
      var boxes = p.querySelectorAll(".lead-ok");
      if (boxes.length) {
        // берём ближайший блок, который идёт после формы в документе
        for (var i = 0; i < boxes.length; i++) {
          var b = boxes[i];
          var pos = b.compareDocumentPosition(form);
          if (pos & 2) { box = b; break; } // DOCUMENT_POSITION_PRECEDING: форма раньше блока
        }
        if (!box) box = boxes[boxes.length - 1];
      }
      p = p.parentNode;
    }
    if (!box) box = document.querySelector(".lead-ok");
    if (box) {
      box.hidden = false;
      if (box.scrollIntoView) box.scrollIntoView({ block: "center" });
    }
    form.hidden = true;
  }

  injectUtmFields();

  document.querySelectorAll("form.lead-form").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (!f.checkValidity()) return;
      var consent = f.querySelector('input[name="consent"]');
      if (consent && !consent.checked) {
        e.preventDefault();
        consent.focus();
        return;
      }
      e.preventDefault();
      var btn = f.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      var fd = new FormData(f);
      var payload = {};
      fd.forEach(function (v, k) {
        if (v === null || v === undefined) return;
        v = String(v).trim();
        if (!v) return;
        if (k === "consent") v = "1";
        payload[k] = v.slice(0, 256);
      });
      payload.consent = "1";
      if (!payload.offer_id) payload.offer_id = "svc-marketing";
      try {
        var q = new URLSearchParams(location.search);
        ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) {
          var v = q.get(k);
          if (v && !payload[k]) payload[k] = v.slice(0, 128);
        });
      } catch (err) {}
      fetch(f.action || T + "/lead", {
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
          if (btn) btn.disabled = false;
          f.submit();
        });
    });
  });
})();
