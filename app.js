// Форма заявки + трекинг CTA для сервисного сайта.
// Отправка идёт POST на трекер FCN (offer_id=svc-marketing), sub1 подставляется
// из последнего нажатого CTA (data-cta) либо из значения по умолчанию в форме.
(function () {
  var T = "https://fcn-tracker-495.spru.run";
  var OFFER = "svc-marketing";

  function track(sub) {
    if (!sub) return;
    try {
      new Image().src = T + "/click?offer_id=" + OFFER + "&sub1=" + encodeURIComponent(sub) +
        "&url=" + encodeURIComponent(location.pathname);
    } catch (e) {}
  }

  function setSub(sub) {
    var inputs = document.querySelectorAll('input[name="sub1"]');
    for (var i = 0; i < inputs.length; i++) inputs[i].value = sub;
  }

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

  var forms = document.querySelectorAll("form.lead-form");
  for (var i = 0; i < forms.length; i++) {
    (function (f) {
      f.addEventListener("submit", function (e) {
        if (!f.checkValidity()) return; // браузер покажет свои подсказки
        e.preventDefault();
        var btn = f.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        fetch(f.action, { method: "POST", body: new FormData(f), mode: "cors" })
          .then(function (r) {
            if (!r.ok) throw new Error("http " + r.status);
            return r.text();
          })
          .then(function () {
            showOk(f);
          })
          .catch(function () {
            if (btn) btn.disabled = false;
            f.submit(); // запасной путь: обычная отправка формы
          });
      });
    })(forms[i]);
  }
})();
