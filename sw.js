// Network first, so a new release shows at once; the cache only opens the app without network.
// no-cache: ask the server every time (cheap, it answers "unchanged"), so a stale browser cache never serves old files.
// Covers are the exception: saved copy first, so tab switches show them at once.
// Bump VERSION on each release to drop the old cache (and so a replaced cover shows).
const VERSION = "v61";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.hostname.endsWith("supabase.co") || url.hostname.endsWith("openstreetmap.org")) return; // data and map tiles: always live
  if (url.hostname.endsWith("googleusercontent.com")) return; // profile photos: the browser's own cache keeps them (Google sets how long)
  const net = () => fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); }
    return r;
  });
  if (url.pathname.includes("/covers/")) return e.respondWith(caches.match(e.request).then(r => r || net()));
  e.respondWith(net().catch(() => caches.match(e.request).then(r => r || Response.error())));
});
