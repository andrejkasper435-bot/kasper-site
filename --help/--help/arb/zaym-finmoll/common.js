/* Общий скрипт лендинга: проброс SubID/utm в трекинговый переход /click трекера.
   Заявка принимается на странице партнёра, поэтому своей формы на сайте нет —
   скрипт только дописывает метки источника в ссылку перехода.

   sub1 фиксирован для площадки (landing-<offer_id>), sub2…sub6 и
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
        /* sub1 площадки не переопределяем. */
        var value = name === "sub1" ? null : val(name);
        if (value) qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
      });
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
