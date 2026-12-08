// F07 見どころカード・地図のテスト
import { test, assert } from './harness.js';
import {
  campOfEvent, campLabel, cardOf, mapUrl, unlockedCards, zukanEntries, checkMountain, SUMMIT_CAMP,
} from '../js/features/cards/logic.js';

const M = (id, tier, elevation, extra = {}) => ({
  id, name: id, tier, elevation, lat: 35, lng: 139, verified: true,
  cards: [1, 2, 3, 4, 5].map((camp) => ({ camp, tag: '名所', title: `${id}${camp}`, body: '本文' })),
  ...extra,
});

test('F07: キャンプのcampIndex(0始まり)はカード1〜4、登頂はカード5', () => {
  assert.equal(campOfEvent('mountain:camp', { campIndex: 0 }), 1);
  assert.equal(campOfEvent('mountain:camp', { campIndex: 3 }), 4);
  assert.equal(campOfEvent('mountain:summit', { mountainId: 'fuji' }), SUMMIT_CAMP);
  assert.equal(campOfEvent('mountain:camp', {}), null);
  assert.equal(campLabel(2), 'キャンプ2');
  assert.equal(campLabel(5), '山頂');
});

test('F07: 地図のURLは緯度経度でGoogleマップを開く', () => {
  assert.equal(mapUrl({ lat: 35.3607, lng: 138.7274 }), 'https://www.google.com/maps/search/?api=1&query=35.3607,138.7274');
  assert.equal(mapUrl({}), null);
});

test('F07: 手に入れたカードは週の到達キャンプと登頂記録から決まる', () => {
  const state = {
    weeks: {
      '2026-W49': { mountainId: 'takao', campsReached: 2, summitedAt: null },
      '2026-W50': { mountainId: 'tsukuba', campsReached: 5, summitedAt: '2026-12-10T10:00:00Z' },
    },
    mountains: { climbed: [{ mountainId: 'rokko', weekKey: '2026-W40' }] },
  };
  const un = unlockedCards(state);
  assert.deepEqual([...un.takao].sort(), [1, 2]);
  assert.deepEqual([...un.tsukuba].sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual([...un.rokko].sort(), [1, 2, 3, 4, 5]);
  assert.equal(un.fuji, undefined);
});

test('F07: 図鑑は段階→標高の順に並び、枚数と登頂数を数える', () => {
  const ms = [M('fuji', 4, 3776), M('rokko', 1, 931), M('takao', 1, 599)];
  const state = {
    weeks: { w: { mountainId: 'takao', campsReached: 3 } },
    mountains: { climbed: [{ mountainId: 'rokko' }, { mountainId: 'rokko' }] },
  };
  const s = zukanEntries(state, ms);
  assert.deepEqual(s.entries.map((e) => e.mountain.id), ['takao', 'rokko', 'fuji']);
  assert.equal(s.totalCards, 15);
  assert.equal(s.gotCards, 8);
  assert.equal(s.summited, 1);
  assert.equal(s.entries[1].climbs, 2);
  assert.equal(cardOf(ms[0], 5).title, 'fuji5');
});

test('F07: 山データの点検で不足を見つける', () => {
  assert.deepEqual(checkMountain(M('ok', 1, 100)), []);
  const bad = M('bad', 1, 100, { verified: false, cards: [{ camp: 1, title: 't', body: 'あ'.repeat(80) }] });
  const errs = checkMountain(bad);
  assert.ok(errs.some((e) => e.includes('verified')));
  assert.ok(errs.some((e) => e.includes('枚')));
  assert.ok(errs.some((e) => e.includes('長い')));
});

test('F07: mountains.json の10座がすべて確認済み・カード5枚', async () => {
  const list = await (await fetch(new URL('../data/mountains.json', import.meta.url))).json();
  assert.equal(list.length, 10);
  const errs = list.flatMap(checkMountain);
  assert.deepEqual(errs, []);
});
