/* Картограф — модуль оплаты ЮKassa.
   ВАЖНО: код подготовлен, но НЕ активирован.
   - SHOP_ID и SHOP_SECRET пустые — их вставляет владелец (или задаёт переменные
     окружения YOOKASSA_SHOP_ID / YOOKASSA_SHOP_SECRET на сервере).
   - Пока серверный обработчик не настроен, модуль ничего не списывает,
     а интерфейс показывает, что приём оплаты ещё не подключён.
   - Любое действие, дающее доступ к платному функционалу, сначала идёт
     в заявку на трекер: https://fcn-tracker-495.spru.run/lead
     (offer_id=svc-kartograf, sub1=kartograf, task="Подписка Картograf").

   Схема платежа:
   1. Создание платежа — capture:false (двухшаговая оплата), save_payment_method:true.
   2. Покупатель оплачивает, ЮKassa возвращает пользователя на return_url.
   3. Сервер (server/kartograf/payment/server.js) ловит callback, делает capture,
      сохраняет payment_method_id для автосписаний и формирует чек (54-ФЗ).
   4. Автосписание: новый платеж с сохранённым payment_method_id,
      capture:true, повторяется раз в 30 дней, до отмены. */
(function (global) {
  "use strict";

  var CONFIG = {
    /* ЗАПОЛНЯЕТ ВЛАДЕЛЕЦ. Пустые значения = модуль выключен. */
    SHOP_ID: "",
    SHOP_SECRET: "",
    /* Адрес серверного обработчика (Vercel-функция /api/kartograf-payment). */
    ENDPOINT: "/api/kartograf-payment",
    RETURN_URL: (location.origin || "https://kasper-vercel.vercel.app") + "/kartograf/?pay=return",
    /* Тарифы: ключ тарифа в приложении -> сумма в рублях за месяц. */
    PLANS: {
      basic: 990,
      max: 1500
    },
    /* Период автосписания, дней. */
    RECURRING_DAYS: 30,
    /* Реквизиты для чека (54-ФЗ). Заполняет владелец. */
    RECEIPT: {
      provider: "yookassa",
      vat_code: 1,        /* 1 = Без НДС (самозанятый, НПД) */
      email: "",          /* почта для чека покупателю */
      inn: "",            /* ИНН владельца */
      tax_system: "simple"
    }
  };

  function isConfigured() {
    return !!(CONFIG.SHOP_ID && CONFIG.SHOP_SECRET && CONFIG.ENDPOINT);
  }

  /* Клиентская часть: серверный обработчик сам держит секрет.
     В браузере секрет не хранится — только идентификатор тарифа и подпись. */
  function request(action, payload) {
    if (!isConfigured()) {
      return Promise.reject(new Error("Модуль оплаты не настроен: нет shop_id/shop_secret или серверного обработчика."));
    }
    return fetch(CONFIG.ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ action: action }, payload || {}))
    }).then(function (res) {
      if (!res.ok) throw new Error("Ошибка оплаты: HTTP " + res.status);
      return res.json();
    });
  }

  /* 1. Создание платежа (первый платёж подписки).
     Захват делает сервер после успешной оплаты: capture:false + save_payment_method:true. */
  function createSubscriptionPayment(planKey, email) {
    if (!CONFIG.PLANS[planKey]) return Promise.reject(new Error("Неизвестный тариф: " + planKey));
    return request("create", {
      plan: planKey,
      amount: CONFIG.PLANS[planKey],
      email: email || "",
      return_url: CONFIG.RETURN_URL,
      capture: false,
      save_payment_method: true,
      description: "Подписка Картограф — тариф «" + planKey + "»",
      recurring: { days: CONFIG.RECURRING_DAYS },
      receipt: CONFIG.RECEIPT
    });
  }

  /* 2. Автосписание по сохранённому payment_method_id (рекуррент). */
  function createRecurringPayment(planKey, paymentMethodId, email) {
    if (!CONFIG.PLANS[planKey]) return Promise.reject(new Error("Неизвестный тариф: " + planKey));
    if (!paymentMethodId) return Promise.reject(new Error("Нет сохранённого payment_method_id."));
    return request("recurring", {
      plan: planKey,
      amount: CONFIG.PLANS[planKey],
      payment_method_id: paymentMethodId,
      email: email || "",
      capture: true,
      save_payment_method: true,
      description: "Продление подписки Картограф — тариф «" + planKey + "»",
      receipt: CONFIG.RECEIPT
    });
  }

  /* 3. Возврат покупателя после оплаты: подтверждаем статус на сервере. */
  function confirmReturn(paymentId) {
    return request("return", { payment_id: paymentId });
  }

  /* 4. Отмена подписки: больше автосписаний не будет. */
  function cancelSubscription(paymentMethodId) {
    return request("cancel", { payment_method_id: paymentMethodId });
  }

  /* Статус модуля для интерфейса: пока не настроен — честно говорим об этом. */
  function status() {
    return {
      configured: isConfigured(),
      shop_id_set: !!CONFIG.SHOP_ID,
      shop_secret_set: !!CONFIG.SHOP_SECRET,
      endpoint: CONFIG.ENDPOINT,
      plans: CONFIG.PLANS,
      text: isConfigured()
        ? "Онлайн-оплата подключена."
        : "Онлайн-оплата пока не подключена — оставьте заявку, я вышлю ссылку на оплату."
    };
  }

  global.KartografPayment = {
    config: CONFIG,
    isConfigured: isConfigured,
    createSubscriptionPayment: createSubscriptionPayment,
    createRecurringPayment: createRecurringPayment,
    confirmReturn: confirmReturn,
    cancelSubscription: cancelSubscription,
    status: status
  };
})(window);
