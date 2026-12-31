const CACHE_NAME = "kutubxona-tartibi-v5";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
];

async function cacheShell(cache) {
  const res = await fetch("/index.html", { cache: "no-store" });
  if (res && res.ok) {
    const html = await res.text();
    const cleanHeaders = {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache"
    };
    await cache.put("/index.html", new Response(html, { status: 200, headers: cleanHeaders }));
    await cache.put("/", new Response(html, { status: 200, headers: cleanHeaders }));
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await cacheShell(cache);
        await cache.addAll(STATIC_ASSETS);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ includeUncontrolled: true }))
      .then((clients) => {
        clients.forEach((client) => client.postMessage({ type: "OFFLINE_READY" }));
      })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: instant clean non-redirected cached HTML for iOS standalone offline stability
  if (event.request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match("/index.html", { ignoreSearch: true }) || await cache.match("/", { ignoreSearch: true });
        const bgUpdate = fetch("/index.html", { cache: "no-store" })
          .then(async (res) => {
            if (res && res.ok) {
              const html = await res.text();
              const cleanHeaders = {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-cache"
              };
              await cache.put("/index.html", new Response(html, { status: 200, headers: cleanHeaders }));
              await cache.put("/", new Response(html, { status: 200, headers: cleanHeaders }));
              return new Response(html, { status: 200, headers: cleanHeaders });
            }
            return cached;
          })
          .catch(() => cached);

        if (cached) {
          event.waitUntil(bgUpdate.catch(() => {}));
          return cached;
        }
        return bgUpdate;
      })
    );
    return;
  }

  // Static assets: cache-first with silent background refresh
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        event.waitUntil(
          fetch(event.request)
            .then((res) => {
              if (res && res.ok && !res.redirected) {
                return caches.open(CACHE_NAME).then((cache) => cache.put(event.request, res.clone()));
              }
            })
            .catch(() => {})
        );
        return cached;
      }
      return fetch(event.request)
        .then((res) => {
          if (res && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match("/index.html", { ignoreSearch: true }));
    })
  );
});
