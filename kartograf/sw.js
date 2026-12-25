/* Service worker Картографа: офлайн-режим для файлов приложения.
   Область действия ограничена /kartograf/, остальные страницы сайта не затрагиваются. */
var CACHE = "kartograf-v1";
var ASSETS = [
  "/kartograf/",
  "/kartograf/index.html",
  "/kartograf/app.js",
  "/kartograf/style.css",
  "/kartograf/manifest.json",
  "/kartograf/img/tpl-vygoda.png",
  "/kartograf/img/tpl-spec.png",
  "/kartograf/img/tpl-skidka.png",
  "/kartograf/img/tpl-minimal.png",
  "/kartograf/img/icon-192.png",
  "/kartograf/img/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ASSETS).catch(function () { /* часть файлов могла не загрузиться */ });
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

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/kartograf/") !== 0 && url.pathname !== "/kartograf") return;

  event.respondWith(
    caches.match(req).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return cached || caches.match("/kartograf/index.html");
      });
      return cached || network;
    })
  );
});
