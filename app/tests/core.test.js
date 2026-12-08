// F00 コアのテスト
import { test, assert } from './harness.js';
import { createStore, createMemoryStorage, defaultState, migrate, STORAGE_KEY } from '../js/core/store.js';
import { createBus } from '../js/core/bus.js';
import * as time from '../js/core/time.js';
import * as config from '../js/core/config.js';

test('store: 初期状態で起動し、更新が保存される', () => {
  const mem = createMemoryStorage();
  const store = createStore(mem);
  assert.equal(store.get().player.level, 1);
  store.update((s) => { s.player.xp = 42; });
  const again = createStore(mem);
  assert.equal(again.get().player.xp, 42);
});

test('store: subscribe と解除', () => {
  const store = createStore(createMemoryStorage());
  let n = 0;
  const off = store.subscribe(() => n++);
  store.update((s) => { s.player.xp = 1; });
  off();
  store.update((s) => { s.player.xp = 2; });
  assert.equal(n, 1);
});

test('store: 壊れたデータでも初期状態で起動する', () => {
  const mem = createMemoryStorage();
  mem.setItem(STORAGE_KEY, '{壊れたJSON');
  const store = createStore(mem);
  assert.equal(store.get().version, defaultState().version);
});

test('store: migrate は足りない項目を補う', () => {
  const s = migrate({ player: { xp: 5 } });
  assert.equal(s.player.xp, 5);
  assert.equal(s.player.hp, 100);
  assert.ok(s.settings.sound);
});

test('bus: on / emit / 解除', () => {
  const bus = createBus();
  let got = null;
  const off = bus.on('task:defeated', (p) => { got = p.xp; });
  bus.emit('task:defeated', { xp: 10 });
  off();
  bus.emit('task:defeated', { xp: 99 });
  assert.equal(got, 10);
});

test('time: dateKey と weekKey', () => {
  const d = new Date(2026, 11, 8, 13, 0); // 2026-12-08（火）
  assert.equal(time.dateKey(d), '2026-12-08');
  assert.equal(time.weekKey(d), '2026-W50');
  assert.equal(time.weekKey(new Date(2027, 0, 1)), '2026-W53'); // 年またぎ
  assert.equal(time.dateKey(time.weekStart(d)), '2026-12-07');
});

test('time: 分と時刻の変換', () => {
  assert.equal(time.minutesOf('07:30'), 450);
  assert.equal(time.hmOfMinutes(1439), '23:59');
  assert.equal(time.hmOfMinutes(1440 + 60), '01:00');
});

test('time: setNow で固定できる', () => {
  time.setNow(new Date(2026, 0, 2, 9, 0));
  assert.equal(time.dateKey(), '2026-01-02');
  time.setNow(null);
});

test('config: 上限・コンボ・ランク', () => {
  assert.equal(config.dailyCap(1), 3);
  assert.equal(config.dailyCap(100), 8);
  assert.equal(config.comboMult(1), 1);
  assert.equal(config.comboMult(99), 2);
  assert.equal(config.rankOf(0.9), 'S');
  assert.equal(config.rankOf(0.1), 'B');
  assert.equal(config.suggestTier(1, 10), 2);
  assert.equal(config.suggestTier(3, 0), 3); // 下がらない
});

test('data: mountains.json の形', async () => {
  const res = await fetch(new URL('../data/mountains.json', import.meta.url));
  const list = await res.json();
  assert.ok(list.length >= 10, '10座以上');
  for (const m of list) {
    assert.ok(m.id && m.name && m.elevation > 0 && m.tier >= 1, `${m.id} の項目不足`);
    assert.ok(typeof m.lat === 'number' && typeof m.lng === 'number', `${m.id} の座標`);
  }
  assert.equal(new Set(list.map((m) => m.id)).size, list.length, 'id が重複');
});
