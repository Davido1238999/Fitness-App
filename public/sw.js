// The web app has been retired; FITFLOW lives on iPhone now.
// Browsers that installed the old PWA still fetch this file: it clears the old
// caches, unregisters itself and reloads open tabs onto the current site.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
  })());
});
