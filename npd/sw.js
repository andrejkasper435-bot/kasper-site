/* Service worker «Калькулятора НПД»: офлайн-режим для файлов приложения.
   Область действия ограничена /npd/, остальные страницы сайта не затрагиваются.
   HTML отдаём сначала из сети (иначе пользователь видит устаревшие тарифы),
   статику — из кэша с обновлением в фоне. */
var CACHE = "npd-v5";
var ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./modern.js",
  "./ai.js",
  "./style.css",
  "./manifest.json",
  "./fonts/manrope-cyrillic.woff2",
  "./fonts/manrope-latin.woff2",
  "./fonts/unbounded-cyrillic.woff2",
  "./fonts/unbounded-latin.woff2",
  "./img/icon-192.png",
  "./img/icon-512.png",
  "./img/icon-maskable-512.png",
  "./img/apple-touch-icon.png",
  "./img/illu-hero.webp",
  "./img/illu-tax.webp",
  "./img/illu-limit.webp",
  "./img/illu-check.webp",
  "./img/illu-remind.webp",
  "./ocr/tesseract.min.js",
  "./ocr/worker.min.js",
  "./ocr/tesseract-core-simd-lstm.wasm.js",
  "./ocr/tesseract-core-simd-lstm.wasm",
  "./ocr/tesseract-core-lstm.wasm.js",
  "./ocr/tesseract-core-lstm.wasm",
  "./ocr/rus.traineddata.gz"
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

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var scope = new URL("./", self.location.href).pathname;
  if (url.pathname.indexOf(scope) !== 0) return;

  /* Страница: сеть вперёд, кэш — только офлайн-фолбэк */
  if (isDocument(req)) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match("./index.html");
        });
      })
    );
    return;
  }

  /* Скрипты и стили: сеть вперёд, кэш — офлайн-фолбэк.
     Иначе пользователь месяц получает старую логику расчётов. */
  if (/\.(js|css)(\?|$)/.test(url.pathname)) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req);
      })
    );
    return;
  }

  /* Статика: кэш вперёд, обновление в фоне */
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
