// 起動処理。コアを用意し、各機能の init を順番に呼ぶ。
// 機能を追加したら FEATURES に1行足す（このファイルの変更は decisions.md に記録）。
import { createStore } from './core/store.js';
import { createBus } from './core/bus.js';
import { createRouter } from './core/router.js';
import * as time from './core/time.js';
import * as config from './core/config.js';
import * as ui from './core/ui.js';

const FEATURES = [
  ['quest', () => import('./features/quest/index.js')],
  ['battle', () => import('./features/battle/index.js')],
  ['daymap', () => import('./features/daymap/index.js')],
  ['hp', () => import('./features/hp/index.js')],
  ['result', () => import('./features/result/index.js')],
  ['mountain', () => import('./features/mountain/index.js')],
  ['cards', () => import('./features/cards/index.js')],
  ['skills', () => import('./features/skills/index.js')],
  ['dot', () => import('./features/dot/index.js')],
  ['voice', () => import('./features/voice/index.js')],
  ['settings', () => import('./features/settings/index.js')],
];

async function boot() {
  const debug = new URLSearchParams(location.search).has('debug');
  const store = createStore();
  const bus = createBus({ debug });
  const router = createRouter({
    viewEl: document.getElementById('view'),
    navEl: document.getElementById('nav'),
    defaultRoute: 'today',
  });
  ui.bindSettings(() => store.get().settings);
  const ctx = { store, bus, router, time, config, ui };

  // 読み込みは全機能を同時に始める（順番待ちをなくして起動を速くする）。init は従来どおり FEATURES の順
  // 1つの機能が壊れても他は動くようにする
  const loading = FEATURES.map(([name, load]) => load().catch((e) => {
    console.error(`[main] 機能「${name}」の読み込みに失敗`, e);
    return null;
  }));
  for (let i = 0; i < FEATURES.length; i++) {
    const name = FEATURES[i][0];
    try {
      const mod = await loading[i];
      await mod?.init?.(ctx);
    } catch (e) {
      console.error(`[main] 機能「${name}」の初期化に失敗`, e);
    }
  }

  // 開発用：コンソールから触れるようにする
  window.hibinobori = ctx;

  router.start();
  bus.emit('app:ready', {});
  hideSplash();

  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw]', e));
  }
}

// 起動画面（index.html の #splash）。最低限の時間だけ見せてからフェードで消す
const SPLASH_MIN_MS = 250;
const bootAt = performance.now();
function hideSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  const wait = Math.max(0, SPLASH_MIN_MS - (performance.now() - bootAt));
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  }, wait);
}

boot().catch((e) => { console.error('[main] 起動に失敗', e); hideSplash(); });
