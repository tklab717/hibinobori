// F10 修行クエスト（時間を積み上げる型）のテスト
import { test, assert } from './harness.js';
import { defaultState, createStore, createMemoryStorage } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  makeTask, addTask, updateTask, suggestStack, nearestStackChoice, setRepeat, generateFromTemplates, isStack,
} from '../js/features/quest/logic.js';
import {
  startBattle, defeat, pauseBattle, stackClock, stackOutcome, countedStackMin, suggestStackTargets, elapsedSecOf,
} from '../js/features/battle/logic.js';
import { reactionFor } from '../js/features/dot/logic.js';
import { LINES } from '../js/features/dot/lines.js';

const DATE = '2026-12-08';
const at = (h, m = 0, s = 0) => new Date(2026, 11, 8, h, m, s);
let seq = 0;
const idFn = (p) => `${p}_s${++seq}`;
const opt = { now: at(8), config, idFn };
function stateWith(...tasks) {
  const s = defaultState();
  tasks.forEach((t) => { s.tasks[t.id] = t; });
  return s;
}
const stackTask = (goal = 60, extra = {}) => ({ ...makeTask({ title: '統計 勉強', mode: 'stack', estimateMin: goal, date: DATE }, opt), ...extra });

// ---------- 型の判定・提案 ----------
test('F10: 「統計 1時間」で修行型・目標60分が提案される', () => {
  assert.deepEqual(suggestStack('統計 1時間', config), { targetMin: 60, reason: 'time' });
});

test('F10: 時間表記（90分・1.5h・1時間半・全角）から近い目標を提案', () => {
  assert.equal(suggestStack('英語90分', config).targetMin, 90);
  assert.equal(suggestStack('1.5h 読書', config).targetMin, 90);
  assert.equal(suggestStack('統計 1時間半', config).targetMin, 90);
  assert.equal(suggestStack('１時間 ピアノ', config).targetMin, 60);
  assert.equal(suggestStack('資格 3時間', config).targetMin, 120);
  assert.equal(suggestStack('英語 45分', config).targetMin, 60); // 同じ近さなら長い方
});

test('F10: 言葉（勉強・練習・読書など）だけなら既定の目標で提案', () => {
  assert.deepEqual(suggestStack('英語の勉強', config), { targetMin: config.STACK_KEYWORD_DEFAULT_MIN, reason: 'keyword' });
  assert.ok(suggestStack('ピアノ練習', config));
});

test('F10: ふつうのタスク・短い時間は提案しない（討伐のまま）', () => {
  assert.equal(suggestStack('週報を書く', config), null);
  assert.equal(suggestStack('メール 10分', config), null);
  assert.equal(suggestStack('', config), null);
});

test('F10: nearestStackChoice', () => {
  assert.equal(nearestStackChoice(5, config), 10);
  assert.equal(nearestStackChoice(10, config), 10);
  assert.equal(nearestStackChoice(20, config), 15);
  assert.equal(nearestStackChoice(75, config), 90);
  assert.equal(nearestStackChoice(500, config), 120);
});

// ---------- 登録 ----------
test('F10: 修行で登録すると estimateMin が目標にそろい、重さは目標から', () => {
  const t = makeTask({ title: '統計', mode: 'stack', estimateMin: 60, weight: 'S' }, opt);
  assert.equal(t.mode, 'stack');
  assert.equal(t.estimateMin, 60);
  assert.equal(t.targetMin, 60);
  assert.equal(t.weight, 'L');
  assert.ok(isStack(t));
  assert.equal(makeTask({ title: 'a', mode: 'stack', estimateMin: 30 }, opt).weight, 'M');
});

test('F10: 回復クエストは修行型にしない／未指定は今までどおり', () => {
  const r = makeTask({ title: '休憩', kind: 'recovery', mode: 'stack' }, opt);
  assert.equal(r.mode, undefined);
  const q = makeTask({ title: '週報', weight: 'M' }, opt);
  assert.equal(q.mode, undefined);
  assert.equal(q.targetMin, undefined);
  assert.equal(q.estimateMin, config.DEFAULT_ESTIMATE.M);
});

test('F10: 編集で討伐⇔修行を切り替えられる', () => {
  const s = stateWith(makeTask({ title: '週報', weight: 'S', estimateMin: 15 }, opt));
  const id = Object.keys(s.tasks)[0];
  updateTask(s, id, { mode: 'stack' }, config);
  assert.equal(s.tasks[id].mode, 'stack');
  assert.equal(s.tasks[id].estimateMin, 15); // 見積り15分はそのまま15分の修行に
  assert.equal(s.tasks[id].targetMin, 15);
  updateTask(s, id, { estimateMin: 90 }, config);
  assert.equal(s.tasks[id].weight, 'L');
  assert.equal(s.tasks[id].targetMin, 90);
  updateTask(s, id, { mode: 'sprint' }, config);
  assert.equal(s.tasks[id].mode, undefined);
  assert.equal(s.tasks[id].targetMin, undefined);
});

test('F10: くり返しにしても修行型のまま生成される', () => {
  const s = stateWith(stackTask(90));
  const id = Object.keys(s.tasks)[0];
  const tpl = setRepeat(s, id, [3], { idFn });
  assert.equal(tpl.mode, 'stack');
  assert.equal(tpl.estimateMin, 90);
  const created = generateFromTemplates(s, '2026-12-09', { now: at(8), config, idFn });
  assert.equal(created.length, 1);
  assert.equal(created[0].mode, 'stack');
  assert.equal(created[0].estimateMin, 90);
});

// ---------- 実績からの重さ・XP・ポイント ----------
test('F10: 実績からの重さ（〜20分 S・〜50分 M・それ以上 L）', () => {
  assert.equal(config.stackWeight(5), 'S');
  assert.equal(config.stackWeight(20), 'S');
  assert.equal(config.stackWeight(21), 'M');
  assert.equal(config.stackWeight(50), 'M');
  assert.equal(config.stackWeight(51), 'L');
});

test('F10: 60分積んで完了すると達成・L・XP×2', () => {
  const t = stackTask(60);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  assert.equal(s.tasks[t.id].targetMin, 60);
  const r = defeat(s, t.id, { now: at(10), config });
  assert.equal(r.mode, 'stack');
  assert.equal(r.stackedMin, 60);
  assert.equal(r.inTime, true);
  assert.equal(r.task.weight, 'L');
  assert.equal(r.task.weightPlanned, 'L');
  assert.equal(r.xp, config.XP.L * config.IN_TIME_MULT);
  assert.equal(r.points, config.POINTS.L);
  assert.equal(s.tasks[t.id].stackedMin, 60);
});

test('F10: 5分で完了しても L の満点にはならない（S・減点なし）', () => {
  const t = stackTask(60);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  const r = defeat(s, t.id, { now: at(9, 5), config });
  assert.equal(r.inTime, false);
  assert.equal(r.task.weight, 'S');
  assert.equal(r.xp, config.XP.S);
  assert.equal(r.points, config.POINTS.S);
  assert.ok(r.xp > 0);
});

test('F10: 目標前（40分）に完了しても積んだぶんのXP・ポイント', () => {
  const t = stackTask(60);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  const r = defeat(s, t.id, { now: at(9, 40), config });
  assert.equal(r.inTime, false);
  assert.equal(r.task.weight, 'M');
  assert.equal(r.xp, config.XP.M);
  assert.equal(r.points, config.POINTS.M);
});

test('F10: おかわりは目標の +50% まで（30分目標で90分積んでも45分ぶん＝M）', () => {
  assert.equal(countedStackMin(90, 30, config), 45);
  assert.equal(countedStackMin(40, 30, config), 40);
  const t = stackTask(30);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  const r = defeat(s, t.id, { now: at(10, 30), config });
  assert.equal(r.stackedMin, 90);
  assert.equal(r.inTime, true);
  assert.equal(r.task.weight, 'M');
  assert.equal(r.xp, config.XP.M * config.IN_TIME_MULT);
});

test('F10: 計画ボーナスは修行でも入る', () => {
  const t = stackTask(60, { plannedStart: '09:00' });
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  const r = defeat(s, t.id, { now: at(10), config });
  assert.equal(r.points, config.POINTS.L + config.PLAN_BONUS);
});

// ---------- 中断・再開・リロード ----------
test('F10: 中断→再開で積み上げが続き、リロードしても正しい', () => {
  const mem = createMemoryStorage();
  const store = createStore(mem);
  const t = stackTask(60);
  store.update((d) => { addTask(d, t); startBattle(d, t.id, { now: at(7), config }); });
  store.update((d) => { pauseBattle(d, t.id, { now: at(7, 30) }); });
  const again = createStore(mem); // リロード
  assert.equal(again.get().tasks[t.id].pausedSec, 30 * 60);
  assert.equal(again.get().tasks[t.id].targetMin, 60);
  again.update((d) => { startBattle(d, t.id, { now: at(20), config }); });
  const third = createStore(mem); // 再開中にもう一度リロード
  assert.equal(Math.round(elapsedSecOf(third.get().tasks[t.id], at(20, 10)) / 60), 40);
  let r;
  third.update((d) => { r = defeat(d, t.id, { now: at(20, 30), config }); });
  assert.equal(r.stackedMin, 60);
  assert.equal(r.inTime, true);
});

// ---------- 時計 ----------
test('F10: 修行の時計（積んだ時間・節目・達成・おかわり）', () => {
  const t = stackTask(60);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config });
  const a = stackClock(s.tasks[t.id], at(9, 37, 12), config);
  assert.equal(a.elapsedSec, 37 * 60 + 12);
  assert.equal(a.milestone, 2);
  assert.equal(a.reached, false);
  assert.equal(a.weight, 'M');
  const b = stackClock(s.tasks[t.id], at(10, 15), config);
  assert.equal(b.reached, true);
  assert.equal(b.ratio, 1);
  assert.equal(b.overflowRatio, 0.5);
  assert.equal(b.weight, 'L');
  assert.deepEqual(stackOutcome(10, 60, config), { weight: 'S', reached: false, countedMin: 10 });
});

test('F10: START の目標は登録時の目標（estimateMin）から', () => {
  const t = stackTask(90);
  assert.equal(suggestStackTargets(t, config).recommended, 90);
  assert.deepEqual(suggestStackTargets(t, config).choices, config.STACK_CHOICES);
  const s = stateWith({ ...t, targetMin: undefined });
  startBattle(s, t.id, { now: at(9), config });
  assert.equal(s.tasks[t.id].targetMin, 90);
});

// ---------- 既存の討伐は変わらない ----------
test('F10: 討伐クエストは今までどおり（mode:sprint・stackedMin なし・重さはそのまま）', () => {
  const t = makeTask({ title: '週報', weight: 'L', date: DATE }, opt);
  const s = stateWith(t);
  startBattle(s, t.id, { now: at(9), config, targetMin: 25 });
  const r = defeat(s, t.id, { now: at(9, 5), config });
  assert.equal(r.mode, 'sprint');
  assert.ok(!('stackedMin' in r));
  assert.equal(r.inTime, true);
  assert.equal(r.task.weight, 'L');
  assert.equal(r.task.weightPlanned, undefined);
  assert.equal(r.xp, config.XP.L * config.IN_TIME_MULT);
});

// ---------- ドット ----------
test('F10: ドットは修行の開始・完了で修行用のセリフ', () => {
  const ctx = { state: defaultState() };
  assert.equal(reactionFor('task:started', { task: { mode: 'stack' }, targetMinutes: 60 }, ctx).scene, 'stackStart');
  assert.equal(reactionFor('task:defeated', { task: {}, combo: 1, inTime: true, mode: 'stack' }, ctx).scene, 'stackGoal');
  assert.equal(reactionFor('task:defeated', { task: {}, combo: 1, inTime: false, mode: 'stack' }, ctx).scene, 'stackDone');
  ['stackStart', 'stackGoal', 'stackDone'].forEach((k) => assert.ok(LINES[k]?.length >= 3, k));
});
