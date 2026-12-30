/* Lift Log offline support.
   Every page and file is saved on the device the first time the site opens, so it loads and
   saves workouts with no signal. Files are served from the saved copy straight away and
   refreshed in the background, so a new version shows up on the next visit.
   Workouts themselves never pass through here: they live in the browser's localStorage, and
   account requests (/api/) go straight to the network.

   Cloudflare serves pages without ".html" (log.html redirects to /log). Browsers refuse to
   show a saved page that came from a redirect, so every page is saved under one name
   ("/log") as a plain copy, whichever address was used. */
const CACHE = 'liftlog-v36';
const PAGES = ['index', 'log', 'calendar', 'progress', 'import'];
const FILES = ['site.css', 'exercises.js', 'core.js', 'app.js', 'manifest.webmanifest',
  'sync.js', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/manrope-latin.woff2', 'fonts/manrope-latin-ext.woff2', 'fonts/space-grotesk-latin.woff2',
  'fonts/space-grotesk-latin-ext.woff2', 'fonts/jetbrains-mono-latin.woff2', 'fonts/jetbrains-mono-latin-ext.woff2'];
const BASE = new URL('./', self.location).pathname; // "/" on Cloudflare, "/repo/" on GitHub Pages

// "/log.html", "/log", "/log/" -> "/log"; "/", "/index.html", "/index" -> "/"
function keyFor(url) {
  const u = new URL(url, self.location);
  let p = u.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (p === BASE + 'index' || p + '/' === BASE) p = BASE;
  return u.origin + p;
}
// a plain copy without the "came from a redirect" mark
async function plain(res) {
  if (!res || !res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const all = PAGES.map(p => p + '.html').concat(FILES);
    await Promise.all(all.map(async f => {
      try {
        const res = await plain(await fetch(new Request(f, { cache: 'reload' })));
        if (res && res.ok) await cache.put(keyFor(f), res);
      } catch (err) { /* offline during install: that file is saved on the next visit */ }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // everything the site uses is on the site itself
  if (url.pathname.startsWith(BASE + 'api/')) return;   // the account service: always live, never saved
  const key = keyFor(req.url);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    const fresh = fetch(req).then(async res => {
      if (res && (res.ok || res.type === 'opaque')) await cache.put(key, await plain(res.clone()));
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fresh); return hit; }
    const res = await fresh;
    if (res) {
      // let the browser follow the redirect itself instead of handing it a redirected page
      if (res.redirected && req.mode === 'navigate') return Response.redirect(res.url, 302);
      return plain(res);
    }
    if (req.mode === 'navigate') return (await cache.match(keyFor('log.html'))) || Response.error();
    return Response.error();
  })());
});
