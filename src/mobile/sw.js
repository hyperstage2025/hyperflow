// HYPER FACTORY 서비스 워커 — 앱 껍데기 보관 + 푸시 알림
const CACHE = "hs-teamtalk-v1";
const SHELL = ["/m/", "/m/m.css", "/m/m.js", "/m/chars.js", "/m/avatars.js", "/m/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.pathname.startsWith("/m/")) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)).catch(() => {}); return r; }).catch(() => caches.match(e.request)));
});
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: "HYPER FACTORY", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    if (list.some((c) => c.visibilityState === "visible")) return;
    return self.registration.showNotification(d.title || "HYPER FACTORY", { body: d.body || "", tag: d.tag || "hs", icon: "/m/icon-192.png", badge: "/m/icon-192.png", data: { url: d.url || "/m/" }, vibrate: d.tag && d.tag.startsWith("knock") ? [120, 80, 120, 300, 120, 80, 120] : [80] });
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => { for (const c of list) { if ("focus" in c) return c.focus(); } return self.clients.openWindow((e.notification.data && e.notification.data.url) || "/m/"); }));
});
