/* Оплата Mini App «Карточка в Telegram».
   Тарифы и оплата — через тот же бэкенд, что у «Картографа» и «НПД»:
   карта Т-Банка + лицензионный ключ, активация вручную.
   Здесь только список тарифов и адрес бэкенда. */
(function () {
  "use strict";

  window.TG_PAY = {
    api: "https://kartograf-pay.spru.run",
    app: "tgmini",
    plans: [
      { id: "miniapp_10", name: "Старт — 299 ₽/мес (10 карточек)", price: 299, cards: 10, days: 30 },
      { id: "miniapp_40", name: "Про — 699 ₽/мес (40 карточек)", price: 699, cards: 40, days: 30 },
      { id: "miniapp_10_year", name: "Старт — 2 990 ₽/год (10 карточек)", price: 2990, cards: 10, days: 365 },
      { id: "miniapp_40_year", name: "Про — 6 990 ₽/год (40 карточек)", price: 6990, cards: 40, days: 365 }
    ]
  };
})();
