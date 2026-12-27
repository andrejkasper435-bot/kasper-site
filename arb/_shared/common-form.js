/* Общий скрипт лендинга с формой заявки: проброс SubID/utm, отправка формы
   в трекер лидов и переход на страницу рекламодателя.

   Форма собирает имя, телефон и согласие на обработку персональных данных,
   уходит в трекер (https://fcn-tracker-495.spru.run/lead) и после успешной
   отправки переводит посетителя на страницу партнёра с нашим партнёрским
   кодом, чтобы рекламодатель получил заявку, а FCN — постбэк.

   sub1 фиксирован для площадки (landing-<offer_id> / site-<offer_id>) и не
   переопределяется, sub2…sub6 и utm_source/utm_medium/utm_campaign — из URL. */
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

  /* Прокидываем метки источника в скрытые поля формы. */
  function fillHidden() {
    SUBS.concat(UTMS).forEach(function (name) {
      var value = val(name);
      if (!value) return;
      document.querySelectorAll('input[name="' + name + '"]').forEach(function (el) {
        if (name === "sub1" && el.value) return;
        el.value = value;
      });
    });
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
        /* sub1 площадки не трогаем: он уже задан в разметке. */
        var value = name === "sub1" ? (have[name] || "") : (val(name) || have[name] || "");
        if (value) {
          have[name] = value;
          qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
        }
      });
      UTMS.forEach(function (name) {
        var value = val(name) || have[name] || "";
        if (value) {
          have[name] = value;
          qs.push(encodeURIComponent(name) "=" + encodeURIComponent(value));
        }
      });
      Object.keys(have).forEach(function (k) {
        if (SUBS.indexOf(k) >= 0 || UTMS.indexOf(k) >= 0) return;
        qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(have[k]));
      });

      a.setAttribute("href", parsed.base + (qs.length ? "?" + qs.join("&") : ""));
    });
  }

  function endpoint() {
    var form = document.querySelector("form[data-endpoint]");
    if (form && form.dataset.endpoint) return form.dataset.endpoint;
    return window.TRACKER_URL || "";
  }

  function msgBox() {
    return document.querySelector(".toast") || document.querySelector(".form-msg");
  }

  function showError(text) {
    var box = msgBox();
    if (!box) return;
    box.textContent = text;
    box.classList.add("on");
    box.classList.remove("ok");
    box.classList.add("err");
  }

  function init() {
    fillHidden();
    decorateTrackerLinks();

    var form = document.querySelector("form[data-endpoint]");
    if (!form) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var consent = form.querySelector('input[name="consent"]');
      if (consent && !consent.checked) {
        showError("Нужно согласие на обработку персональных данных — без него заявку принять нельзя.");
        return;
      }

      var phone = form.querySelector('input[name="phone"]');
      if (phone && phone.value.replace(/\D/g, "").length < 10) {
        showError("Проверьте номер телефона: нужно не менее 10 цифр.");
        return;
      }

      var btn = form.querySelector("button[type=submit]");
      var oldText = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Отправляем…";
      }

      fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(new FormData(form)).toString()
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.text();
        })
        .then(function () {
          /* Заявка принята трекером — ведём посетителя на страницу рекламодателя,
             чтобы заявку оформил партнёр, а FCN получил постбэк. */
          var partner = form.getAttribute("data-partner");
          if (partner) {
            window.location.href = partner;
            return;
          }
          var box = msgBox();
          if (box) {
            box.textContent = "Заявка принята. Мы свяжемся с вами.";
            box.classList.add("on");
            box.classList.remove("err");
            box.classList.add("ok");
          }
          if (btn) {
            btn.disabled = false;
            btn.textContent = oldText;
          }
        })
        .catch(function (err) {
          if (btn) {
            btn.disabled = false;
            btn.textContent = oldText;
          }
          showError("Не удалось отправить заявку. Попробуйте ещё раз или перейдите на страницу партнёра.");
          console.error(err);
        });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
