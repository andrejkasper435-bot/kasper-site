/* Общий скрипт лендинга: проброс SubID/utm в трекинговый переход /click трекера.
   Заявка принимается на странице партнёра, поэтому своей формы на сайте нет —
   скрипт только дописывает метки источника в ссылку перехода.

   sub1 площадки (landing-<offer_id>) — значение по умолчанию; явный ?sub1= в URL переопределяет его (атрибуция по каналу).
   sub2…sub6 и utm_source/utm_medium/utm_campaign — из URL. */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);

  function val(name) {
    return (params.get(name) || "").slice(0, 256);
  }

  var SUBS = ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6"];
  var UTMS = ["utm_source", "utm_medium", "utm_campaign"];

  function parseQuery(full) {
    var have = {};
    var base = full.split("?")[0];
    if (full.indexOf("?") >= 0) {
      full.split("?")[1].split("&").forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split("=");
        have[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
      });
    }
    return { base: base, have: have };
  }

  /* Пересобираем ссылку перехода целиком: offer_id, sub1 и erid из разметки
     сохраняем, sub2…sub6 и utm-метки берём из URL (если они там есть). */
  function decorateTrackerLinks() {
    document.querySelectorAll("a[href*='/click?']").forEach(function (a) {
      var full = a.getAttribute("href");
      var parsed = parseQuery(full);
      var have = parsed.have;
      var qs = [];

      SUBS.forEach(function (name) {
        /* sub1 площадки — по умолчанию; явный ?sub1= в URL переопределяет. */
        var value = name === "sub1" ? (val(name) || have[name] || "") : (val(name) || have[name] || "");
        if (value) {
          have[name] = value;
          qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
        }
      });
      UTMS.forEach(function (name) {
        var value = val(name) || have[name] || "";
        if (value) {
          have[name] = value;
          qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
        }
      });
      Object.keys(have).forEach(function (k) {
        if (SUBS.indexOf(k) >= 0 || UTMS.indexOf(k) >= 0) return;
        qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(have[k]));
      });

      a.setAttribute("href", parsed.base + (qs.length ? "?" + qs.join("&") : ""));
    });
  }

  function init() {
    decorateTrackerLinks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
