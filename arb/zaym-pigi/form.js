/* Форма заявки на лендингах FCN/партнёров.
   Собирает имя, телефон и согласие на обработку персональных данных,
   отправляет заявку в трекер лидов (fcn-tracker-495.spru.run/lead) и
   показывает кнопку перехода на страницу рекламодателя, чтобы заявку
   оформил партнёр — тогда FCN получает постбэк.

   Метки источника: sub1 задан в разметке страницы (landing-<offer_id> или
   site-<offer_id>), sub2…sub6 и utm_* подставляются из URL. */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);

  function val(name) {
    return (params.get(name) || "").slice(0, 256);
  }

  var SUBS = ["sub2", "sub3", "sub4", "sub5", "sub6"];
  var UTMS = ["utm_source", "utm_medium", "utm_campaign"];

  /* Прокидываем sub2…sub6 и utm в исходящую ссылку на трекер, чтобы FCN
     вернул их в постбэке. */
  function decorateOutboundLinks() {
    document.querySelectorAll("a[href*='/click?']").forEach(function (a) {
      var raw = a.getAttribute("href");
      if (!raw) return;
      var hash = raw.indexOf("#");
      var tail = hash >= 0 ? raw.slice(hash) : "";
      var head = hash >= 0 ? raw.slice(0, hash) : raw;
      var parts = head.split("?");
      var base = parts[0];
      var qs = [];
      parts.slice(1).join("?").split("&").forEach(function (kv) {
        if (kv) qs.push(kv);
      });
      var have = {};
      qs.forEach(function (kv) {
        var name = kv.split("=")[0];
        have[name] = true;
      });
      SUBS.concat(UTMS).forEach(function (name) {
        if (have[name]) return;
        var value = val(name);
        if (value) qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
      });
      a.setAttribute("href", base + (qs.length ? "?" + qs.join("&") : "") + tail);
    });
  }

  function fillHidden() {
    SUBS.concat(UTMS).forEach(function (name) {
      var value = val(name);
      if (!value) return;
      document.querySelectorAll('input[name="' + name + '"]').forEach(function (el) {
        el.value = value;
      });
    });
  }

  function partnerLink() {
    var scope = document.querySelector(".cta-block") || document.body;
    var a = scope.querySelector("a[href*='/click?']") ||
            document.querySelector("a[href*='/click?']");
    return a ? a.getAttribute("href") : "";
  }

  function box() {
    return document.querySelector(".toast") || document.querySelector(".form-msg");
  }

  function show(text, ok) {
    var b = box();
    if (!b) return;
    b.textContent = text;
    b.classList.add("on");
    b.classList.remove("err");
    if (!ok) b.classList.add("err");
    else b.classList.add("ok");
  }

  function init() {
    fillHidden();
    decorateOutboundLinks();
    var form = document.querySelector("form[data-endpoint]");
    if (!form) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var consent = form.querySelector('input[name="consent"]');
      if (consent && !consent.checked) {
        show("Без согласия на обработку данных заявку принять нельзя.", false);
        return;
      }

      var phone = form.querySelector('input[name="phone"]');
      if (phone && phone.value.replace(/\D/g, "").length < 10) {
        show("Проверьте номер телефона: нужно не менее 10 цифр.", false);
        return;
      }

      var btn = form.querySelector("button[type=submit]");
      var oldText = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Отправляем…";
      }

      var payload = new URLSearchParams(new FormData(form)).toString();

      fetch(form.getAttribute("data-endpoint"), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: payload
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.text();
        })
        .then(function () {
          var partner = partnerLink();
          var ok = box();
          if (ok) {
            ok.textContent = "Заявка принята. Мы свяжемся с вами.";
            ok.classList.add("on");
            ok.classList.remove("err");
            ok.classList.add("ok");
          }
          if (btn) {
            btn.disabled = false;
            btn.textContent = oldText;
          }
          if (partner) {
            var next = document.createElement("a");
            next.className = btn ? "btn btn-ghost" : "cta";
            next.href = partner;
            next.target = "_blank";
            next.rel = "nofollow noopener";
            next.textContent = "Продолжить оформление на странице партнёра";
            form.appendChild(next);
          }
        })
        .catch(function (err) {
          if (btn) {
            btn.disabled = false;
            btn.textContent = oldText;
          }
          show("Не удалось отправить заявку. Попробуйте ещё раз.", false);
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
