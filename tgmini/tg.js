/* Вход в Telegram Mini App.
   1) Если приложение открыто внутри Telegram — читаем window.Telegram.WebApp.initData
      и проверяем подпись на сервере (POST /tg/verify). Сервер сверяет HMAC с секретом,
      который владелец задаёт переменной окружения TG_BOT_TOKEN (или TG_WEBAPP_SECRET).
      Пока секрета нет, сервер отвечает 503 tg_not_configured — приложение не падает.
   2) Если Mini App открыт в обычном браузере или проверка не настроена —
      работает обычный вход по email (ключ выдаётся после оплаты).
   Секретный ключ НЕ хранится в коде: поле CONFIG.secret оставлено пустым,
   значение подставляется только на сервере. */
(function () {
  "use strict";

  var API = "https://kartograf-pay.spru.run";
  /* Сервер бота: проверка подписи initData и список карточек. */
  var BOT_API = "https://kasper-card-studio.spru.run";

  var CONFIG = {
    // Сюда НЕ вписывается токен бота. Проверка подписи идёт на сервере.
    secret: "",
    // Username бота без @ — заполняется владельцем после создания бота через @BotFather.
    botUsername: "kasper_card_studio_bot",
    api: API,
    botApi: BOT_API
  };

  function tg() {
    return (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
  }

  function setText(text, ok) {
    var t = document.getElementById("auth-text");
    var d = document.getElementById("auth-dot");
    if (t) t.textContent = text;
    if (d) d.classList.toggle("is-on", !!ok);
  }

  function fallback(reason) {
    window.TG_AUTH = window.TG_AUTH || {};
    window.TG_AUTH.mode = "email";
    setText("Вход через Telegram не подключён — войдите по почте." + (reason ? " (" + reason + ")" : ""), false);
  }

  function start() {
    var app = tg();
    if (!app) { fallback("не внутри Telegram"); return; }
    try { app.ready(); app.expand(); } catch (e) { }
    var initData = (app.initData || "");
    window.TG_AUTH = window.TG_AUTH || {};
    if (CONFIG.botUsername) {
      window.TG_AUTH.botUsername = CONFIG.botUsername;
      var openBtn = document.getElementById("tg-open");
      if (openBtn) {
        openBtn.hidden = false;
        openBtn.addEventListener("click", function () {
          window.open("https://t.me/" + CONFIG.botUsername + "?startapp", "_blank", "noopener");
        });
      }
    }
    try {
      window.TG_AUTH.theme = app.themeParams || {};
    } catch (e) { }

    if (!initData) {
      /* Браузер: initData пуст — показываем демо-пользователя, если он есть в initDataUnsafe */
      var u = app.initDataUnsafe && app.initDataUnsafe.user;
      if (u) {
        window.TG_AUTH.user = u;
        window.TG_AUTH.mode = "telegram-unsigned";
        setText("Telegram-режим без подписи initData: " + (u.username ? "@" + u.username : (u.first_name || "гость")) + ".", true);
      } else {
        fallback("нет initData");
      }
      return;
    }

    fetch(CONFIG.botApi + "/tg/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ init_data: initData })
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        if (res.status === 200 && res.data && res.data.ok) {
          window.TG_AUTH.mode = "telegram";
          window.TG_AUTH.user = res.data.user || {};
          window.TG_AUTH.session = res.data.session || "";
          window.TG_AUTH.initData = initData;
          setText("Вы вошли как " + (res.data.user.username ? "@" + res.data.user.username
            : (res.data.user.first_name || "пользователь Telegram")) + ".", true);
        } else if (res.status === 503) {
          fallback("ключ проверки ещё не задан владельцем");
        } else {
          fallback("подпись initData не прошла проверку");
        }
      }).catch(function () { fallback("сервер проверки недоступен"); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
