/* Картограф — модуль оплаты подписки ЮKassa.
   Оплата идёт напрямую в приложение «Картограф» (не через Google Play):
   сервер обработки — https://kartograf-pay.spru.run (приём оплаты ЮKassa,
   самозанятый НПД, чек 54-ФЗ). Секретный ключ хранится только на сервере.

   Пока магазин ЮKassa не подключён, сервер отвечает 503 "payment_not_configured",
   приложение честно показывает, что онлайн-оплата ещё не включена, и ничего не списывает.
   Любая заявка дополнительно уходит в трекер:
     https://fcn-tracker-495.spru.run/lead
     (offer_id=svc-kartograf, sub1=kartograf, task="Подписка Картограф"). */
(function (global) {
  "use strict";

  var CONFIG = {
    /* Адрес сервера приёма оплаты (развёрнут на Spru). */
    ENDPOINT: "https://kartograf-pay.spru.run",
    RETURN_URL: (location.origin || "https://kasper-vercel.vercel.app") + "/kartograf/?pay=return",
    /* Тарифы: ключ тарифа -> сумма в рублях за месяц. */
    PLANS: {
      basic: 990,
      max: 1500,
      ultra: 2200
    },
    RECURRING_DAYS: 30
  };

  function post(path, payload) {
    return fetch(CONFIG.ENDPOINT + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          var err = new Error(data && data.error ? data.error : "http_" + res.status);
          err.detail = data;
          throw err;
        }
        return data;
      });
    });
  }

  function isConfigured() {
    return true; /* сервер сам проверит подключение магазина */
  }

  /* 1. Создание платежа подписки. Возвращает ссылку на оплату. */
  function createSubscriptionPayment(planKey, email) {
    if (!CONFIG.PLANS[planKey]) return Promise.reject(new Error("Неизвестный тариф: " + planKey));
    return post("/pay/create", {
      plan: planKey,
      email: email || "",
      return_url: CONFIG.RETURN_URL
    });
  }

  /* 2. Возврат покупателя после оплаты: подтверждаем статус на сервере. */
  function confirmReturn(paymentId, email) {
    return post("/pay/return", { payment_id: paymentId, email: email || "" });
  }

  /* 3. Отмена подписки: автосписаний больше не будет. */
  function cancelSubscription(email) {
    return post("/pay/cancel", { email: email || "" });
  }

  /* 4. Проверка активности подписки по почте. */
  function checkStatus(email) {
    return fetch(CONFIG.ENDPOINT + "/pay/status?email=" + encodeURIComponent(email || ""))
      .then(function (res) { return res.json(); });
  }

  /* 5. Обходной путь: заявка на оплату без подключённого магазина ЮKassa.
     Владелец видит её в списке ожидающих, подтверждает перевод и включает доступ. */
  function requestManualPayment(planKey, email) {
    if (!CONFIG.PLANS[planKey]) return Promise.reject(new Error("Неизвестный тариф: " + planKey));
    return post("/pay/manual", { plan: planKey, email: email || "" });
  }


  /* 6. Оплата напрямую на карту (НПД): сервер выдаёт лицензионный ключ и реквизиты.
     Покупатель платит на карту, присылает ключ в Telegram — владелец активирует
     доступ через /pay/activate, покупатель проверяет ключ через /pay/check. */
  function requestLicense(planKey, email) {
    if (!CONFIG.PLANS[planKey]) return Promise.reject(new Error("Неизвестный тариф: " + planKey));
    return post("/pay/request", { plan: planKey, email: email || "", app: "kartograf" });
  }

  function checkLicense(email, license) {
    return fetch(CONFIG.ENDPOINT + "/pay/check?email=" + encodeURIComponent(email || "") +
                 "&license=" + encodeURIComponent(license || ""))
      .then(function (res) { return res.json(); });
  }

  function status() {
    return fetch(CONFIG.ENDPOINT + "/health")
      .then(function (res) { return res.json(); })
      .then(function (h) {
        return {
          configured: !!h.payment_configured,
          endpoint: CONFIG.ENDPOINT,
          plans: CONFIG.PLANS,
          text: h.payment_configured
            ? "Онлайн-оплата подключена."
            : "Онлайн-оплата пока не подключена — оставьте заявку, я вышлю ссылку на оплату."
        };
      })
      .catch(function () {
        return {
          configured: false,
          endpoint: CONFIG.ENDPOINT,
          plans: CONFIG.PLANS,
          text: "Онлайн-оплата пока не подключена — оставьте заявку, я вышлю ссылку на оплату."
        };
      });
  }

  global.KartografPayment = {
    config: CONFIG,
    isConfigured: isConfigured,
    createSubscriptionPayment: createSubscriptionPayment,
    confirmReturn: confirmReturn,
    cancelSubscription: cancelSubscription,
    checkStatus: checkStatus,
    requestManualPayment: requestManualPayment,
    requestLicense: requestLicense,
    checkLicense: checkLicense,
    status: status
  };
})(window);
