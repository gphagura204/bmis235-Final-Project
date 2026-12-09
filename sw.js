/* Lift Log offline support.
   Every page and file is saved on the phone the first time the site opens, so it loads and
   saves workouts with no signal. Files are served from the saved copy straight away and
   refreshed in the background, so a new version shows up on the next visit.
   Workouts themselves never pass through here: they live in the browser's localStorage. */
const CACHE = 'liftlog-v1';
const FILES = ['./', 'index.html', 'log.html', 'calendar.html', 'progress.html', 'import.html',
  'site.css', 'exercises.js', 'core.js', 'app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !font) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    // calendar.html?date=… is the same page as calendar.html
    const hit = await cache.match(req, { ignoreSearch: !font });
    const fresh = fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(font ? req : url.pathname === '/' ? req : new Request(url.origin + url.pathname), res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fresh); return hit; }
    const res = await fresh;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('log.html')) || Response.error();
    return Response.error();
  }));
});
