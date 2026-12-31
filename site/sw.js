/* Keeps the whole app on the phone. The deploy workflow replaces "dev" with the commit,
   which makes the browser fetch every file again; the new version shows the next time the app opens. */
const PREFIX = 'trip-planner-';
const CACHE = PREFIX + 'dev';
const FILES = ['./', 'style.css', 'core.js', 'map.js', 'app.js', 'manifest.webmanifest', 'fonts/overpass.woff2', 'fonts/overpass-ext.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  /* Other apps on the same github.io address keep their caches */
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || fetch(e.request)));
});
