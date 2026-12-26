/* Service worker Картографа: офлайн-режим для файлов приложения.
   Область действия ограничена /kartograf/, остальные страницы сайта не затрагиваются.
   HTML, JS и CSS отдаём сначала из сети (иначе пользователь видит устаревшие
   тарифы или старые скрипты), остальную статику — из кэша с обновлением в фоне. */
var CACHE = "kartograf-v7";
var ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./ai.js",
  "./payment.js",
  "./style.css",
  "./manifest.json",
  "./fonts/manrope-cyrillic.woff2",
  "./fonts/manrope-latin.woff2",
  "./fonts/unbounded-cyrillic.woff2",
  "./fonts/unbounded-latin.woff2",
  "./img/tpl-vygoda.png",
  "./img/tpl-spec.png",
  "./img/tpl-skidka.png",
  "./img/tpl-minimal.png",
  "./img/icon-192.png",
  "./img/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Кэшируем по одному: одна отсутствующая картинка не должна ломать установку */
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isDocument(req) {
  return req.mode === "navigate" ||
    (req.headers.get("accept") || "").indexOf("text/html") !== -1;
}

/* Скрипты и стили: сеть вперёд, кэш — только офлайн-фолбэк */
function isCode(req) {
  return /\.(?:js|css)$/.test(new URL(req.url).pathname);
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var scope = new URL("./", self.location.href).pathname;
  if (url.pathname.indexOf(scope) !== 0) return;

  /* Страница и код: сеть вперёд, кэш — офлайн-фолбэк */
  if (isDocument(req) || isCode(req)) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) return cached;
          if (isDocument(req)) return caches.match("./index.html");
          return Response.error();
        });
      })
    );
    return;
  }

  /* Остальная статика: кэш вперёд, обновление в фоне */
  event.respondWith(
    caches.match(req).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return cached;
      });
      return cached || network;
    })
  );
});
