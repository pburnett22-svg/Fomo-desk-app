// Service worker so Chrome can install the app (Add to Home screen, display standalone).
// Plan B: Telegram is the only push channel; no API caching (network-only fetch).
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => { e.respondWith(fetch(e.request)); });
self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {title: "Grok Bot", body: ""};
  e.waitUntil(self.registration.showNotification(d.title || "Grok Bot", {body: d.body || "", icon: "icons/icon-192.png"}));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(clients.openWindow(self.registration.scope)); });
