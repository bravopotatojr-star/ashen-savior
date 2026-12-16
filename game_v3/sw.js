/* D-238: a minimal service worker so the game can be installed as an app.
   No offline cache: every request goes straight to the network.
   D-260: same-origin GETs are fetched with cache "no-cache" (revalidated every time), so one reload after an update uses the
   new files without a query string. Navigations need a plain URL (new Request(navigationRequest, init) throws).
   Range requests (media) and non-GET still go straight to the browser (D-240); other origins are left alone. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  if (new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") e.respondWith(fetch(req.url, { cache: "no-cache", credentials: "same-origin" }));
  else e.respondWith(fetch(req, { cache: "no-cache" }));
});
