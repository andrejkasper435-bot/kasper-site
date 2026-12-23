// Отправка формы заявки в трекер FCN для страниц услуг /uslugi/*.
// Offer и sub1 берутся из data-атрибутов body и форм.
// Все дополнительные поля упаковываются в поле task (лимит 256 символов).
(function () {
  var T = "https://fcn-tracker-495.spru.run";
  var body = document.body;
  var OFFER = body.getAttribute("data-offer") || "";
  var SUB1 = body.getAttribute("data-sub1") || "";

  function utmParams() {
    var q = new URLSearchParams(location.search);
    var out = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = (q.get(k) || "").slice(0, 128);
      if (v) out[k] = v;
    });
    return out;
  }

  function utmQuery() {
    var u = utmParams();
    return Object.keys(u).map(function (k) {
      return encodeURIComponent(k) + "=" + encodeURIComponent(u[k]);
    }).join("&");
  }

  function track(sub, path) {
    if (!sub) return;
    try {
      var qs = T + "/pv?offer_id=" + encodeURIComponent(OFFER) + "&sub1=" + encodeURIComponent(sub) +
        "&path=" + encodeURIComponent(path || location.pathname);
      var u = utmQuery();
      if (u) qs += "&" + u;
      new Image().src = qs;
    } catch (e) {}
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

  function setSub(sub) {
    var inputs = document.querySelectorAll('input[name="sub1"]');
    for (var i = 0; i < inputs.length; i++) inputs[i].value = sub;
  }

  function showOk(form) {
    var box = form.parentNode.querySelector(".lead-ok");
    if (!box) box = form.nextElementSibling;
    if (box) box.hidden = false;
    form.hidden = true;
    if (box && box.scrollIntoView) box.scrollIntoView({ block: "center" });
  }

  // Поля, которые уходят в task: всё, кроме служебных.
  var SERVICE = { offer_id: 1, sub1: 1, sub2: 1, sub3: 1, sub4: 1, sub5: 1, sub6: 1, name: 1, phone: 1, contact: 1, telegram: 1, consent: 1, task: 1 };

  function packTask(fd) {
    var lines = [];
    var base = (fd.get("task") || "").trim();
    if (base) lines.push(base);
    fd.forEach(function (v, k) {
      if (SERVICE[k]) return;
      v = (v === null || v === undefined) ? "" : String(v).trim();
      if (!v) return;
      var el = fd._labels && fd._labels[k];
      lines.push((el || k) + ": " + v);
    });
    return lines.join(" | ").slice(0, 256);
  }

  function labelsOf(form) {
    var map = {};
    form.querySelectorAll("[data-label]").forEach(function (el) {
      var n = el.getAttribute("name");
      if (n) map[n] = el.getAttribute("data-label");
    });
    return map;
  }

  injectUtmFields();
  track(SUB1);

  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-cta]") : null;
    if (!el) return;
    var sub = el.getAttribute("data-cta");
    if (!sub) return;
    track(sub);
    setSub(sub);
  });

  var forms = document.querySelectorAll("form.lead-form");
  for (var i = 0; i < forms.length; i++) {
    (function (f) {
      var formOffer = f.getAttribute("data-offer") || OFFER;
      var formSub = f.getAttribute("data-sub1") || SUB1;
      f.addEventListener("submit", function (e) {
        if (!f.checkValidity()) return;
        e.preventDefault();
        var btn = f.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        var fd = new FormData(f);
        fd._labels = labelsOf(f);
        var payload = {};
        fd.forEach(function (v, k) {
          if (v === null || v === undefined) return;
          v = String(v).trim();
          if (!v) return;
          if (k === "consent") v = "1";
          payload[k] = v.slice(0, 256);
        });
        ["niche", "channel", "process", "services", "deadline", "budget", "format", "video_url"].forEach(function (k) {
          delete payload[k];
        });
        var packed = packTask(fd);
        if (packed) payload.task = packed;
        else delete payload.task;
        try {
          var q = new URLSearchParams(location.search);
          ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) {
            var v = q.get(k);
            if (v && !payload[k]) payload[k] = v.slice(0, 128);
          });
        } catch (err) {}
        payload.sub1 = formSub;
        payload.offer_id = payload.offer_id || formOffer;
        if (!payload.consent) payload.consent = "1";
        fetch(f.action, {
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
    })(forms[i]);
  }
})();
