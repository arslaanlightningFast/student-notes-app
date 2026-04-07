const CACHE_NAME = "notes-app-cache-v1";

const urlsToCache = [
  "/",
  "/index.html",
  "/login.html",
  "/register.html",
  "/courses.html",
  "/profile.html",
  "/upload.html",
  "/css/style.css"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(urlsToCache);
    })
  );
});

self.addEventListener("fetch", event => {
  event.respondWith(
    caches.match(event.request).then(response => {
      return response || fetch(event.request);
    })
  );
});