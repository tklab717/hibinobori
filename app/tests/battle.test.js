// F02 バトルのテスト（計算ロジック）
import { test, assert } from './harness.js';
import { defaultState } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  activeTask, startBattle, defeat, retreat, extendTarget, calcXp, calcPoints,
  applyLevelUps, levelProgress, battleClock, suggestTargets, prevActualMin,
  currentCombo, nextEnemy, enemiesOf, fmtClock, isJab,
} from '../js/features/battle/logic.js';

const DATE = '2026-12-08';
const at = (h, m = 0, s = 0) => new Date(2026, 11, 8, h, m, s);
const mkTask = (id, extra = {}) => ({
  id, title: id, weight: 'M', kind: 'quest', date: DATE, status: 'todo', planned: false,
  estimateMin: 25, createdAt: at(8).toISOString(), ...extra,
});
function stateWith(...tasks) {
  const s = defaultState();
  tasks.forEach((t) => { s.tasks[t.id] = t; });
  return s;
}

test('F02: 目標タイム内の撃破でXPが2倍', () => {
  assert.equal(calcXp('M', true, 1, config), config.XP.M * config.IN_TIME_MULT);
  assert.equal(calcXp('M', false, 1, config), config.XP.M);
});

test('F02: 時間超過でも通常XPがもらえる（減点なし）', () => {
  const s = stateWith(mkTask('a', { weight: 'L' }));
  startBattle(s, 'a', { now: at(9), config, targetMin: 15 });
  const r = defeat(s, 'a', { now: at(10), config });
  assert.equal(r.inTime, false);
  assert.equal(r.xp, config.XP.L);
  assert.ok(r.xp > 0);
  assert.equal(s.player.xp, config.XP.L);
});

test('F02: ポイントは重さ＋計画ボーナス', () => {
  assert.equal(calcPoints('S', false, config), config.POINTS.S);
  assert.equal(calcPoints('L', true, config), config.POINTS.L + config.PLAN_BONUS);
});

test('F02: 1日マップに置いたタスク（plannedStart）は計画ボーナス', () => {
  const s = stateWith(mkTask('a', { plannedStart: '09:00' }));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  const r = defeat(s, 'a', { now: at(9, 20), config });
  assert.equal(r.planned, true);
  assert.equal(r.points, config.POINTS.M + config.PLAN_BONUS);
});

test('F02: task:defeated の中身が契約どおり', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  const r = defeat(s, 'a', { now: at(9, 10), config });
  for (const k of ['task', 'xp', 'points', 'combo', 'inTime', 'planned']) assert.ok(k in r, `${k} がない`);
  assert.equal(r.task.status, 'done');
  assert.equal(r.task.inTime, true);
  assert.equal(r.task.doneAt, at(9, 10).toISOString());
});

test('F02: コンボがつながる（窓の中で次をSTART）', () => {
  const s = stateWith(mkTask('a'), mkTask('b'), mkTask('c'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  assert.equal(defeat(s, 'a', { now: at(9, 10), config }).combo, 1);
  startBattle(s, 'b', { now: at(9, 10 + config.COMBO_WINDOW_MIN), config, targetMin: 25 });
  const r = defeat(s, 'b', { now: at(9, 50), config });
  assert.equal(r.combo, 2);
  assert.equal(r.xp, calcXp('M', true, 2, config));
});

test('F02: コンボが切れる（窓を過ぎてからSTART）', () => {
  const s = stateWith(mkTask('a'), mkTask('b'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  defeat(s, 'a', { now: at(9, 10), config });
  assert.equal(currentCombo(s, at(9, 20), config), 1);
  assert.equal(currentCombo(s, at(9, 11 + config.COMBO_WINDOW_MIN), config), 0);
  const st = startBattle(s, 'b', { now: at(9, 11 + config.COMBO_WINDOW_MIN), config, targetMin: 25 });
  assert.equal(st.comboBefore, 1);
  assert.equal(st.comboAfter, 0);
  assert.equal(defeat(s, 'b', { now: at(10), config }).combo, 1);
});

test('F02: レベルアップ（累計XPが必要量を超えたら）', () => {
  const p = { xp: config.xpForLevel(1) - 1, level: 1 };
  assert.deepEqual(applyLevelUps(p, config), []);
  p.xp = config.xpForLevel(2); // 一気に2つ上がる
  assert.deepEqual(applyLevelUps(p, config), [2, 3]);
  assert.equal(p.level, 3);
  const lp = levelProgress({ xp: config.xpForLevel(1), level: 2 }, config);
  assert.equal(lp.ratio, 0);
});

test('F02: 撃破でレベルが上がると levelUps に入る', () => {
  const s = stateWith(mkTask('a', { weight: 'L' }));
  s.player.xp = config.xpForLevel(1) - 10;
  startBattle(s, 'a', { now: at(9), config, targetMin: 60 });
  const r = defeat(s, 'a', { now: at(9, 30), config });
  assert.deepEqual(r.levelUps, [2]);
  assert.equal(s.player.level, 2);
});

test('F02: リロードしても残り時間は startedAt から正しく続く', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 15 });
  const restored = JSON.parse(JSON.stringify(s)); // 保存→読み込み相当
  const t = activeTask(restored);
  assert.equal(t.id, 'a');
  const c = battleClock(t, at(9, 10), config);
  assert.equal(c.remainSec, 5 * 60);
  assert.equal(c.tension, false);
  assert.equal(battleClock(t, at(9, 13), config).tension, true);
  const o = battleClock(t, at(9, 16), config);
  assert.equal(o.overtime, true);
  assert.equal(o.hpRatio, 0);
});

test('F02: 同時に戦えるのは1体だけ／撃破済みはSTARTできない', () => {
  const s = stateWith(mkTask('a'), mkTask('b'), mkTask('c', { status: 'done' }));
  startBattle(s, 'a', { now: at(9), config, targetMin: 15 });
  assert.throws(() => startBattle(s, 'b', { now: at(9), config, targetMin: 15 }));
  assert.throws(() => startBattle(s, 'c', { now: at(9), config, targetMin: 15 }));
  assert.throws(() => defeat(s, 'b', { now: at(9), config }), '未着手は撃破できない');
});

test('F02: 撤退すると未着手に戻る（減点なし）', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 15 });
  const t = retreat(s, 'a');
  assert.equal(t.status, 'todo');
  assert.equal(t.startedAt, undefined);
  assert.equal(s.player.xp, 0);
  assert.equal(activeTask(s), null);
});

test('F02: ジャブ（2分）から目標を延ばせる', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: config.JAB_MIN });
  assert.ok(isJab(s.tasks.a, config));
  extendTarget(s, 'a', { now: at(9, 2, 30), add: 15 });
  assert.equal(s.tasks.a.targetMin, 3 + 15);
  assert.equal(isJab(s.tasks.a, config), false);
});

test('F02: 目標タイムの提案（前回の実績→見積り）', () => {
  const t = mkTask('a', { title: '週報', estimateMin: 30 });
  let s = stateWith(t);
  let sg = suggestTargets(s, t, config);
  assert.equal(sg.recommended, 30);
  assert.ok(sg.choices.includes(30) && sg.choices.includes(5));
  const old = mkTask('old', { title: '週報', status: 'done', startedAt: at(7).toISOString(), doneAt: at(7, 21, 10).toISOString() });
  s = stateWith(t, old);
  assert.equal(prevActualMin(s, t), 22);
  sg = suggestTargets(s, t, config);
  assert.equal(sg.recommended, 22);
  assert.ok(sg.choices.includes(22));
});

test('F02: 次の敵は予定時刻順・回復は後ろ', () => {
  const s = stateWith(
    mkTask('rest', { kind: 'recovery', weight: 'S' }),
    mkTask('free'),
    mkTask('p10', { plannedStart: '10:00' }),
    mkTask('done', { status: 'done' }),
  );
  assert.deepEqual(enemiesOf(s, DATE).map((t) => t.id), ['p10', 'free', 'rest']);
  assert.equal(nextEnemy(s, DATE, 'p10').id, 'free');
});

test('F02: 時計の表示', () => {
  assert.equal(fmtClock(65), '1:05');
  assert.equal(fmtClock(-30), '0:30');
  assert.equal(fmtClock(3725), '1:02:05');
});

// ---------- 中断・再開 ----------
import { pauseBattle, resetPaused, isPaused, elapsedSecOf } from '../js/features/battle/logic.js';

test('F02: 中断すると経過時間を残して未着手に戻る（戦闘中ではなくなる）', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  const t = pauseBattle(s, 'a', { now: at(9, 10) });
  assert.equal(t.status, 'todo');
  assert.equal(t.pausedSec, 600);
  assert.equal(t.targetMin, 25);
  assert.ok(isPaused(s.tasks.a));
  assert.equal(activeTask(s), null);
});

test('F02: 再開すると前の目標タイムのまま続きから時計が進む', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  pauseBattle(s, 'a', { now: at(9, 10) });
  const res = startBattle(s, 'a', { now: at(13), config });
  assert.ok(res.resumed);
  assert.equal(s.tasks.a.targetMin, 25);
  const c = battleClock(s.tasks.a, at(13, 5), config);
  assert.equal(c.elapsedSec, 900);
  assert.equal(c.remainSec, 600);
});

test('F02: 中断をはさんでも、戦った時間の合計で時間内を判定する', () => {
  const s = stateWith(mkTask('a'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  pauseBattle(s, 'a', { now: at(9, 10) });
  startBattle(s, 'a', { now: at(15), config });
  const r = defeat(s, 'a', { now: at(15, 10), config });
  assert.ok(r.inTime);
  assert.equal(Math.round(r.elapsedMin), 20);
  assert.equal(Math.round(elapsedSecOf(s.tasks.a)), 1200);
  assert.equal(prevActualMin(s, mkTask('b', { title: 'a' })), 20);
});

test('F02: 中断中に別の敵（回復など）に出撃できる', () => {
  const s = stateWith(mkTask('a'), mkTask('r', { kind: 'recovery', recoveryKind: 'rest' }));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  pauseBattle(s, 'a', { now: at(9, 5) });
  startBattle(s, 'r', { now: at(9, 6), config, targetMin: 15 });
  assert.equal(activeTask(s).id, 'r');
});

test('F02: 中断中のクエストは出撃リストの先頭', () => {
  const s = stateWith(mkTask('a', { plannedStart: '08:00' }), mkTask('b'));
  startBattle(s, 'b', { now: at(9), config, targetMin: 25 });
  pauseBattle(s, 'b', { now: at(9, 5) });
  assert.equal(enemiesOf(s, DATE)[0].id, 'b');
});

test('F02: 最初からやり直す・撤退で中断の経過は消える', () => {
  const s = stateWith(mkTask('a'), mkTask('b'));
  startBattle(s, 'a', { now: at(9), config, targetMin: 25 });
  pauseBattle(s, 'a', { now: at(9, 5) });
  resetPaused(s, 'a');
  assert.ok(!isPaused(s.tasks.a));
  startBattle(s, 'b', { now: at(10), config, targetMin: 25 });
  pauseBattle(s, 'b', { now: at(10, 5) });
  startBattle(s, 'b', { now: at(11), config });
  retreat(s, 'b');
  assert.equal(s.tasks.b.pausedSec, undefined);
});
