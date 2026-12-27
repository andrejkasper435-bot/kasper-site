/* Общий скрипт прелендинга: проброс SubID и отправка формы в трекер.
   Эндпоинт трекера задаётся в HTML через data-endpoint или TRACKER_URL. */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);

  function val(name) {
    return (params.get(name) || "").slice(0, 256);
  }

  var SUBS = ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6"];
  var UTMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];

  function fillHidden() {
    SUBS.concat(UTMS).forEach(function (name) {
      var value = val(name);
      if (!value) return;
      document.querySelectorAll('input[name="' + name + '"]').forEach(function (el) {
        el.value = value;
      });
    });
  }

  function endpoint() {
    var form = document.querySelector("form[data-endpoint]");
    if (form && form.dataset.endpoint) return form.dataset.endpoint;
    return window.TRACKER_URL || "";
  }

  function showError(msg) {
    var box = document.querySelector(".toast");
    if (!box) return;
    box.textContent = msg;
    box.classList.add("on");
  }

  /* Прокидываем sub-метки в исходящую ссылку на трекинговый линк FCN,
     чтобы FCN вернул их в постбэке как {sub1}…{sub6}. */
  function decorateOutboundLinks() {
    document.querySelectorAll("a[href*='t.fincpanetwork.ru']").forEach(function (a) {
      var base = a.getAttribute("href").split("?")[0];
      var qs = [];
      /* Только sub1…sub6: utm-метки FCN проставляет свои (utm_source=u_cpa_…),
         свои utm в трекинговую ссылку не добавляем. */
      SUBS.forEach(function (name) {
        var value = val(name);
        if (value) qs.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
      });
      a.setAttribute("href", base + (qs.length ? "?" + qs.join("&") : ""));
    });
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
        .then(function (html) {
          /* Заявка принята: показываем сообщение и кнопку перехода на
             страницу партнёра, чтобы FCN засчитал постбэк. */
          var box = document.querySelector(".toast");
          if (box) {
            box.textContent = "Заявка принята. Мы свяжемся с вами.";
            box.classList.add("on");
            box.classList.remove("err");
          }
          var partner = document.querySelector("a[href*='/click?']");
          if (partner) {
            var next = document.createElement("a");
            next.className = "btn btn-ghost";
            next.href = partner.getAttribute("href");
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
          showError("Не удалось отправить заявку. Попробуйте ещё раз или позвоните по телефону.");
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
