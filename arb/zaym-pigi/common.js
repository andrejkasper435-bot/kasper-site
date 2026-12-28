/* Общий скрипт лендинга: проброс SubID/utm в трекинговый переход /click трекера.
   Заявка принимается на странице партнёра, поэтому своей формы на сайте нет —
   скрипт только дописывает метки источника в ссылку перехода.

   sub1 площадки (landing-<offer_id>) — значение по умолчанию; явный ?sub1= в URL переопределяет его (атрибуция по каналу). sub2…sub6 и
   utm_source/utm_medium/utm_campaign — из URL. */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);

  function val(name) {
    return (params.get(name) || "").slice(0, 256);
  }

  var SUBS = ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6"];
  var UTMS = ["utm_source", "utm_medium", "utm_campaign"];

  /* Дописываем метки источника к существующей ссылке перехода:
     offer_id, sub1 и erid из разметки сохраняем как есть. */
  function decorateTrackerLinks() {
    document.querySelectorAll("a[href*='/click?']").forEach(function (a) {
      var href = a.getAttribute("href");
      var qs = [];
      SUBS.forEach(function (name) {
        /* sub1 площадки (landing-<offer_id>) — значение по умолчанию;
           явный ?sub1= в URL переопределяет его (атрибуция по каналу). */
        var value = name === "sub1" ? (val(name) || null) : val(name);
        if (value) qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
      });
      if (val("sub1")) {
        /* Заменяем метку sub1 в готовой ссылке перехода. */
        var href2 = a.getAttribute("href");
        var parts = href2.split("?");
        if (parts[1]) {
          var pairs = parts[1].split("&").filter(function (p) {
            return p && decodeURIComponent(p.split("=")[0]) !== "sub1";
          });
          pairs.unshift("sub1=" + encodeURIComponent(val("sub1")));
          a.setAttribute("href", parts[0] + "?" + pairs.join("&"));
        }
      }
      UTMS.forEach(function (name) {
        var value = val(name);
        if (value) qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
      });
      if (!qs.length) return;
      a.setAttribute("href", href + (href.indexOf("?") >= 0 ? "&" : "?") + qs.join("&"));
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
