// Форма заявки и трекинг для страницы /uslugi/reels.
// Отправка идёт POST на трекер FCN (offer_id=svc-reels), дополнительные поля
// (ссылка на видео, ниша, сроки, бюджет) упаковываются в поле task.
(function () {
  var T = "https://fcn-tracker-495.spru.run";
  var OFFER = "svc-reels";
  var SUB1 = "uslugi-reels";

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

  function track(sub) {
    if (!sub) return;
    try {
      var qs = T + "/pv?offer_id=" + OFFER + "&sub1=" + encodeURIComponent(sub) +
        "&path=" + encodeURIComponent(location.pathname);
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

  function trackPageview() {
    try {
      var qs = T + "/pv?offer_id=" + OFFER + "&sub1=" + encodeURIComponent(SUB1) +
        "&path=" + encodeURIComponent(location.pathname);
      var u = utmQuery();
      if (u) qs += "&" + u;
      new Image().src = qs;
    } catch (e) {}
  }

  function setSub(sub) {
    var inputs = document.querySelectorAll('input[name="sub1"]');
    for (var i = 0; i < inputs.length; i++) inputs[i].value = sub;
  }

  injectUtmFields();
  trackPageview();

  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-cta]") : null;
    if (!el) return;
    var sub = el.getAttribute("data-cta");
    if (!sub) return;
    track(sub);
    setSub(sub);
  });

  function showOk(form) {
    var box = form.parentNode.querySelector(".lead-ok");
    if (!box) box = form.nextElementSibling;
    if (box) box.hidden = false;
    form.hidden = true;
    if (box && box.scrollIntoView) box.scrollIntoView({ block: "center" });
  }

  // Дополнительные поля → одной строкой в task.
  function packTask(fd) {
    var labels = {
      video_url: "Ссылка на видео",
      niche: "Ниша",
      deadline: "Сроки",
      budget: "Бюджет",
      format: "Формат"
    };
    var lines = [];
    Object.keys(labels).forEach(function (k) {
      var v = fd.get(k);
      if (v && String(v).trim()) lines.push(labels[k] + ": " + String(v).trim());
    });
    var base = (fd.get("task") || "").trim();
    if (base) lines.unshift(base);
    return lines.join(" | ").slice(0, 256);
  }

  var forms = document.querySelectorAll("form.lead-form");
  for (var i = 0; i < forms.length; i++) {
    (function (f) {
      f.addEventListener("submit", function (e) {
        if (!f.checkValidity()) return;
        e.preventDefault();
        var btn = f.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        var payload = {};
        var fd = new FormData(f);
        fd.forEach(function (v, k) {
          if (v === null || v === undefined) return;
          v = String(v).trim();
          if (!v) return;
          if (k === "consent") v = "1";
          payload[k] = v.slice(0, 256);
        });
        delete payload.video_url;
        delete payload.niche;
        delete payload.deadline;
        delete payload.budget;
        delete payload.format;
        var packed = packTask(fd);
        if (packed) payload.task = packed;
        else delete payload.task;
        try {
          var q = new URLSearchParams(location.search);
          ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) {
            var v = q.get(k);
            if (v && !payload[k]) payload[k] = v.slice(0, 128);
          });
          var s1 = f.querySelector('input[name="sub1"]');
          payload.sub1 = s1 ? s1.value : SUB1;
        } catch (err) {}
        payload.offer_id = payload.offer_id || OFFER;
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
