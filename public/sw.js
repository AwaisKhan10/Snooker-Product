/* Peshawar Snooker Lounge — offline shell + page cache */
const CACHE = "psl-shell-v3";
const PRECACHE = [
  "/",
  "/login",
  "/tables",
  "/payments",
  "/pending",
  "/qarza",
  "/products",
  "/customers",
  "/memberships",
  "/memberships/scan",
  "/psl-logo.png",
  "/icon.png",
  "/apple-icon.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function shouldCache(url) {
  if (url.pathname.startsWith("/api/")) return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!shouldCache(url)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;

        // Next soft-nav / RSC: try bare pathname
        if (url.search.includes("_rsc") || req.headers.get("RSC") === "1") {
          const page = await caches.match(url.pathname);
          if (page) return page;
        }

        if (req.mode === "navigate") {
          const exact = await caches.match(url.pathname);
          if (exact) return exact;
          const home = await caches.match("/");
          if (home) return home;
          const login = await caches.match("/login");
          if (login) return login;
        }
        return Response.error();
      }),
  );
});
