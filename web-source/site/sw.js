// Bocal's offline copy. scripts/build-site.mjs fills in the two constants.
//
// Every file of a release is stored together under one versioned cache and
// served from there first, so a page never mixes two releases. A new release
// installs in the background and takes over once every Bocal tab is closed.
const VERSION = "__BOCAL_VERSION__";
const FILES = ["__BOCAL_FILES__"];
const CACHE = `bocal-site-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("bocal-site-") && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const wanted = request.mode === "navigate" ? "./" : request;
      const stored = await cache.match(wanted, { ignoreSearch: request.mode === "navigate" });
      return stored || fetch(request);
    }),
  );
});
