// F08 ドットのテスト（純粋関数のみ。DOMに触らない）
import { test, assert } from './harness.js';
import {
  reactionFor, pickLine, fill, greeting, baseMoodFromState, createSpeaker, linesEnabled, cooledDown, EVENTS, MOODS,
} from '../js/features/dot/logic.js';
import { LINES } from '../js/features/dot/lines.js';

const NOW = new Date(2026, 11, 8, 9, 0);   // 朝9時
const TODAY = '2026-12-08';
const ctx = { now: NOW, today: TODAY, jabMin: 2, mountainName: (id) => ({ fuji: '富士山' }[id] || '') };

test('F08: イベント→表情の対応', () => {
  const cases = [
    ['task:started', { task: { kind: 'quest' }, targetMinutes: 15 }, 'ready'],
    ['task:overtime', { task: {} }, 'sweat'],
    ['task:defeated', { task: { kind: 'quest' }, combo: 1, inTime: false }, 'joy'],
    ['task:retreated', { task: {} }, 'normal'],
    ['level:up', { level: 3 }, 'joy'],
    ['day:closed', { date: TODAY }, 'sleep'],
    ['mountain:camp', { mountainId: 'fuji', campIndex: 1 }, 'guide'],
    ['mountain:summit', { mountainId: 'fuji' }, 'joy'],
    ['task:started', { task: { kind: 'recovery', recoveryKind: 'sleep' } }, 'sleep'],
    ['hp:changed', { hp: 20, hpMax: 100, delta: -10 }, 'tired'],
  ];
  for (const [type, p, mood] of cases) {
    const r = reactionFor(type, p, ctx);
    assert.ok(r, `${type} に反応がない`);
    assert.equal(r.mood, mood, `${type} の表情`);
  }
});

test('F08: 場面の選び分け（ジャブ・時間内・コンボ）', () => {
  assert.equal(reactionFor('task:started', { task: { kind: 'quest' }, targetMinutes: 2 }, ctx).scene, 'jab');
  assert.equal(reactionFor('task:defeated', { task: {}, combo: 1, inTime: true }, ctx).scene, 'defeatInTime');
  const c = reactionFor('task:defeated', { task: {}, combo: 3, inTime: true }, ctx);
  assert.equal(c.scene, 'combo');
  assert.equal(c.vars.n, 3);
  assert.equal(reactionFor('task:defeated', { task: { kind: 'recovery' } }, ctx).scene, 'recovered');
});

test('F08: 延長戦のあと撃破すると、ふだんの表情に戻る', () => {
  assert.equal(reactionFor('task:overtime', {}, ctx).base, 'sweat');
  assert.equal(reactionFor('task:defeated', { task: {} }, ctx).base, 'normal');
});

test('F08: 話さないイベント（コンボ数・XP・HP回復・週の進み）', () => {
  assert.equal(reactionFor('combo:changed', { count: 2 }, ctx), null);
  assert.equal(reactionFor('xp:gained', { amount: 10, total: 50 }, ctx), null);
  assert.equal(reactionFor('hp:changed', { hp: 80, hpMax: 100, delta: 15 }, ctx), null);
  assert.equal(reactionFor('week:progress', {}, ctx), null);
});

test('F08: dot:say はそのまま話す（不明な表情は normal）', () => {
  const r = reactionFor('dot:say', { text: '19時に30分空いてるよ', mood: 'joy', ms: 3000 }, ctx);
  assert.equal(r.text, '19時に30分空いてるよ');
  assert.equal(r.mood, 'joy');
  assert.equal(r.ms, 3000);
  assert.equal(reactionFor('dot:say', { text: 'x', mood: 'angry' }, ctx).mood, 'normal');
  assert.equal(reactionFor('dot:say', {}, ctx), null);
  assert.equal(reactionFor('dot:say', { text: 'あと少し', mood: 'tense' }, ctx).base, 'tense');
});

test('F08: セリフは同じものを連続で出さない', () => {
  let last = null;
  let seq = 0;
  const rand = () => ((seq++ * 7) % 10) / 10;
  for (let i = 0; i < 60; i++) {
    const t = pickLine('defeat', {}, last, i % 2 ? Math.random : rand);
    assert.ok(t !== last, `連続で同じ: ${t}`);
    last = t;
  }
});

test('F08: 差し込み（{n}・{name}）と、名前がないときの候補', () => {
  assert.equal(fill('×{n}！止まらない！', { n: 3 }), '×3！止まらない！');
  for (let i = 0; i < 20; i++) {
    const t = pickLine('summit', {}, null);
    assert.ok(!t.includes('{') && !t.includes('、制覇') , `名前なしで不自然: ${t}`);
  }
  assert.ok(pickLine('summit', { name: '富士山' }, null, () => 0).includes('富士山'));
});

test('F08: セリフ集は各場面3〜5個・責める言葉なし', () => {
  const ng = ['サボ', 'ダメ', '遅い', '失敗', 'なまけ', 'さぼ', 'できなかった'];
  for (const [scene, list] of Object.entries(LINES)) {
    assert.ok(list.length >= 3 && list.length <= 5, `${scene} は ${list.length} 個`);
    for (const t of list) {
      assert.ok(!ng.some((w) => t.includes(w)), `責める言葉: ${t}`);
      assert.ok(t.length <= 24, `長すぎる（1行に収める）: ${t}`);
    }
  }
});

test('F08: 起動あいさつ（朝・夜・数日ぶり）', () => {
  const st = { tasks: {
    a: { date: TODAY, kind: 'quest', status: 'todo' },
    b: { date: TODAY, kind: 'quest', status: 'done' },
    c: { date: TODAY, kind: 'recovery', status: 'todo' },
  }, player: { lastActiveDate: '2026-12-07' } };
  const g = greeting(st, NOW, TODAY);
  assert.equal(g.scene, 'morning');
  assert.equal(g.vars.n, 1);
  assert.equal(greeting(st, new Date(2026, 11, 8, 23, 0), TODAY).scene, 'night');
  assert.equal(greeting({ tasks: {}, player: {} }, NOW, TODAY).scene, 'morningEmpty');
  assert.equal(greeting({ tasks: {}, player: { lastActiveDate: '2026-12-04' } }, NOW, TODAY).scene, 'welcomeBack');
});

test('F08: リロード直後の表情（戦闘中・延長戦）', () => {
  const st = (startedMinAgo) => ({ tasks: { a: { status: 'active', kind: 'quest', targetMin: 15,
    startedAt: new Date(NOW - startedMinAgo * 60_000).toISOString() } } });
  assert.equal(baseMoodFromState(st(5), NOW), 'ready');
  assert.equal(baseMoodFromState(st(20), NOW), 'sweat');
  assert.equal(baseMoodFromState({ tasks: {} }, NOW), 'normal');
});

test('F08: セリフは重ならない（1つずつ順番に出る）', () => {
  const log = [];
  const timers = [];
  let showing = null;
  const sp = createSpeaker({
    show: (t) => { assert.equal(showing, null, `重なった: ${showing} と ${t}`); showing = t; log.push(t); },
    hide: () => { showing = null; },
    schedule: (fn, ms) => timers.push(fn),
    lineMs: 2000, max: 2,
  });
  sp.say('1体撃破！'); sp.say('Lv2に到達！'); sp.say('キャンプ1に到着！'); sp.say('登頂！');
  assert.equal(sp.pending, 2, '待ち行列は上限2');
  while (timers.length) timers.shift()();
  assert.deepEqual(log, ['1体撃破！', 'キャンプ1に到着！', '登頂！']);
  assert.equal(sp.busy, false);
});

test('F08: 優先のセリフは先に出る・同じセリフは重複しない', () => {
  const log = [];
  const timers = [];
  const sp = createSpeaker({ show: (t) => log.push(t), hide: () => {}, schedule: (fn) => timers.push(fn) });
  sp.say('A'); sp.say('B'); sp.say('B'); sp.say('レベルアップ', { priority: true });
  while (timers.length) timers.shift()();
  assert.deepEqual(log, ['A', 'レベルアップ', 'B']);
});

test('F08: 設定 dotLines と連発防止', () => {
  assert.equal(linesEnabled({ dotLines: false }), false);
  assert.equal(linesEnabled({ dotLines: true }), true);
  assert.equal(linesEnabled(undefined), true);
  const last = { created: 1000 };
  assert.equal(cooledDown('created', last, 1000 + 30_000), false);
  assert.equal(cooledDown('created', last, 1000 + 61_000), true);
  assert.equal(cooledDown('defeat', last, 0), true);
});

test('F08: 購読イベントはイベント表のdot購読先をすべて含む', () => {
  for (const e of ['task:created', 'task:started', 'task:overtime', 'task:defeated', 'task:retreated',
    'combo:changed', 'xp:gained', 'level:up', 'hp:changed', 'day:closed', 'week:progress',
    'mountain:camp', 'mountain:summit', 'dot:say']) assert.ok(EVENTS.includes(e), e);
  assert.ok(MOODS.includes('guide') && MOODS.includes('sleep'));
});
