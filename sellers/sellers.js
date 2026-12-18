// Формы раздела /sellers: отправка в трекер FCN, offer_id=svc-sellers,
// sub1 фиксирует конкретную услугу, UTM-метки добавляются из адресной строки.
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

  injectUtmFields();

  document.querySelectorAll("form.lead-form").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (!f.checkValidity()) return;
      e.preventDefault();
      var btn = f.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      var fd = new FormData(f);
      try {
        var q = new URLSearchParams(location.search);
        ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) {
          var v = q.get(k);
          if (v) fd.set(k, v);
        });
        var us = q.get("utm_source");
        var qs = q.get("sub1");
        var s1 = f.querySelector('input[name="sub1"]');
        var tag = qs || us;
        if (tag && s1 && s1.value.indexOf(tag) === -1) {
          s1.value = s1.value + "-" + tag;
        }
      } catch (err) {}
      fetch(f.action, { method: "POST", body: fd, mode: "cors" })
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
