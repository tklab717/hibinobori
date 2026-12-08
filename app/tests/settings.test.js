// F09 設定・データの書き出し／読み込み のテスト
import { test, assert } from './harness.js';
import { defaultState, SCHEMA_VERSION } from '../js/core/store.js';
import { buildExport, parseImport, exportFileName, toggleValue, summarize } from '../js/features/settings/logic.js';

function sample() {
  const s = defaultState();
  s.player.xp = 120; s.player.level = 3;
  s.tasks = { t_a: { id: 't_a', title: 'メール', status: 'done' }, t_b: { id: 't_b', title: '資料', status: 'todo' } };
  s.days = { '2026-12-08': { date: '2026-12-08' } };
  s.mountains.climbed = [{ id: 'takao' }];
  return s;
}

test('settings: 書き出し→読み込みで同じ状態に戻る', () => {
  const s = sample();
  const text = JSON.stringify(buildExport(s, new Date('2026-12-08T12:00:00Z')));
  const r = parseImport(text);
  assert.ok(r.ok);
  assert.deepEqual(r.state, s);
  assert.equal(r.exportedAt, '2026-12-08T12:00:00.000Z');
});

test('settings: 書き出しに app と schema が入る', () => {
  const e = buildExport(sample());
  assert.equal(e.app, 'hibinobori');
  assert.equal(e.schema, SCHEMA_VERSION);
});

test('settings: 包んでいない生の状態も読み込める', () => {
  const r = parseImport(JSON.stringify(sample()));
  assert.ok(r.ok);
  assert.equal(r.summary.defeated, 1);
});

test('settings: 足りない項目は初期値で補う', () => {
  const r = parseImport(JSON.stringify({ player: { xp: 5 }, tasks: {} }));
  assert.ok(r.ok);
  assert.equal(r.state.player.level, 1);
  assert.equal(r.state.settings.sound, true);
  assert.equal(r.state.player.xp, 5);
});

test('settings: 壊れたJSON・別アプリ・新しすぎる版は断る', () => {
  assert.equal(parseImport('{壊れた').ok, false);
  assert.equal(parseImport(JSON.stringify({ app: 'other', data: sample() })).ok, false);
  assert.equal(parseImport(JSON.stringify({ foo: 1 })).ok, false);
  const future = sample(); future.version = SCHEMA_VERSION + 1;
  assert.equal(parseImport(JSON.stringify(future)).ok, false);
});

test('settings: 集計', () => {
  assert.deepEqual(summarize(sample()), { level: 3, xp: 120, tasks: 2, defeated: 1, days: 1, climbed: 1 });
});

test('settings: ファイル名と既定値', () => {
  assert.equal(exportFileName(new Date(2026, 11, 8, 9, 5)), 'hibinobori-20261208-0905.json');
  assert.equal(toggleValue({}, 'sound'), true);
  assert.equal(toggleValue({}, 'stackKeepAwake'), false);
  assert.equal(toggleValue({ dotLines: false }, 'dotLines'), false);
});
