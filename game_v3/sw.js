/* D-238: a minimal service worker so the game can be installed as an app.
   No offline cache: every request goes straight to the network. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || e.request.headers.has("range")) return; // media Range requests and non-GET go straight to the browser (D-240)
  e.respondWith(fetch(e.request));
});
