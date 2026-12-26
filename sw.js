/* Money Basics service worker: cache-first, fully offline after first load. */
var CACHE = "money-basics-v4.0.0";
var ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-v3.svg", "./icon-v3-512.png", "./icon-v3-dark-512.png", "./icon-512.png"];

self.addEventListener("install", function (e) {
  /* skip the browser's own cache, or a new version can store the old page */
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf("money-basics-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        if (res.ok && new URL(e.request.url).origin === self.location.origin) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      });
    })
  );
});
