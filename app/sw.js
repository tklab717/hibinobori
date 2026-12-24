// Service Worker（オフライン対応）。
// ファイルを足したら ASSETS に追加し、CACHE_VERSION を上げる。
// 一覧は tests/sw.test.js が実ファイルと照らし合わせて確認する（docs/release.md の手順も参照）。
const CACHE_VERSION = 'hibinobori-v14';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/base.css', './css/tokens.css',
  './assets/apple-touch-icon-v2.png', './assets/icon-v2-192.png', './assets/icon-v2-512.png', './assets/icon.svg', './assets/logo-splash.svg',
  './data/mountains.json',
  './js/main.js',
  './js/core/bus.js', './js/core/config.js', './js/core/router.js', './js/core/store.js', './js/core/time.js', './js/core/ui.js',
  './js/features/battle/battle.css', './js/features/battle/index.js', './js/features/battle/logic.js', './js/features/battle/ui.js', './js/features/battle/wakelock.js',
  './js/features/cards/cards.css', './js/features/cards/index.js', './js/features/cards/logic.js', './js/features/cards/ui.js',
  './js/features/daymap/daymap.css', './js/features/daymap/index.js', './js/features/daymap/logic.js', './js/features/daymap/timeline.js', './js/features/daymap/ui.js',
  './js/features/dot/dot.css', './js/features/dot/index.js', './js/features/dot/lines.js', './js/features/dot/logic.js', './js/features/dot/ui.js',
  './js/features/hp/gauge.js', './js/features/hp/hp.css', './js/features/hp/index.js', './js/features/hp/logic.js',
  './js/features/mountain/index.js', './js/features/mountain/logic.js', './js/features/mountain/mountain.css', './js/features/mountain/ui.js',
  './js/features/quest/index.js', './js/features/quest/logic.js', './js/features/quest/quest.css', './js/features/quest/ui.js',
  './js/features/result/index.js', './js/features/result/logic.js', './js/features/result/result.css', './js/features/result/ui.js',
  './js/features/skills/grow.js', './js/features/skills/index.js', './js/features/skills/logic.js', './js/features/skills/skills.css', './js/features/skills/ui.js',
  './js/features/settings/index.js', './js/features/settings/logic.js', './js/features/settings/settings.css',
  './js/features/voice/index.js', './js/features/voice/lines.js', './js/features/voice/logic.js', './js/features/voice/voice.css',
];

self.addEventListener('install', (e) => {
  // ブラウザのHTTPキャッシュ（GitHub Pages は10分）を通さずに取り直す。古いファイルと新しいファイルが混ざらないように
  e.waitUntil(caches.open(CACHE_VERSION)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// キャッシュ優先で即表示し、裏でネットから取り直してキャッシュを更新する（stale-while-revalidate）。
// 起動のたびにネットを待たないので速い。更新は「次に開いたとき」に反映される。
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE_VERSION).then((c) => c.match(e.request, { ignoreSearch: true }).then((cached) => {
      const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
        if (res.ok) c.put(e.request, res.clone());
        return res;
      }).catch(() => cached);
      if (cached) {
        e.waitUntil(fresh.catch(() => {}));
        return cached;
      }
      return fresh;
    }))
  );
});
