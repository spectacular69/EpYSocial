/* Network-first for pages so an installed £pY Social PWA picks up a new deploy
   without being uninstalled. Static files are still fetched from the network.
   auth-callback: Google and X return here as a top-level GET. The browser must
   handle that response itself so the session cookie survives the redirect. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode !== "navigate") return;
  if (url.pathname.startsWith("/api/auth") || url.pathname.startsWith("/auth/")) return;
  event.respondWith(fetch(request).catch(() => caches.match("/")));
});

self.addEventListener("push", (event) => {
  let payload = { title: "£pY Social", body: "Something new in your grove", url: "/" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    /* A push without JSON still shows the default notice. */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/brand/icon-192.png",
      badge: "/brand/icon-192.png",
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
