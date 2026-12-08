// Service Worker（オフライン対応）。
// ファイルを足したら ASSETS に追加し、CACHE_VERSION を上げる（F09 で最終確認）。
const CACHE_VERSION = 'hibinobori-v5';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/tokens.css', './css/base.css',
  './assets/icon.svg', './assets/apple-touch-icon-v2.png', './assets/icon-v2-192.png', './assets/icon-v2-512.png',
  './data/mountains.json',
  './js/main.js',
  './js/core/store.js', './js/core/bus.js', './js/core/time.js', './js/core/router.js',
  './js/core/config.js', './js/core/ui.js',
  './js/features/quest/index.js', './js/features/battle/index.js', './js/features/battle/wakelock.js', './js/features/daymap/index.js',
  './js/features/hp/index.js', './js/features/result/index.js', './js/features/mountain/index.js',
  './js/features/cards/index.js', './js/features/dot/index.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ネット優先、つながらないときだけキャッシュ（更新がすぐ届くように）。
// 取れたものはキャッシュに入れて、オフライン時に使う。
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
