// F04 HPと回復クエストのテスト（計算ロジック）
import { test, assert } from './harness.js';
import { defaultState } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import { dateKey, minutesOf } from '../js/core/time.js';
import {
  hpDayKey, costOf, applyDelta, morningHp, taskHours, sleepHoursFromBlocks,
  onDefeated, recordSleep, morningCheck, sleepingNow, hpLevel, fmtHours,
} from '../js/features/hp/logic.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
const env = (now) => ({ config, now, dateKey, minutesOf });
const quest = (weight = 'M', extra = {}) => ({ id: 't1', title: 'x', kind: 'quest', weight, status: 'done', ...extra });
const rec = (recoveryKind, extra = {}) => ({ id: 'r1', title: '休憩', kind: 'recovery', weight: 'S', recoveryKind, status: 'done', ...extra });

test('F04: 撃破でHPが重さに応じて減る', () => {
  const s = defaultState();
  const r = onDefeated(s, quest('L'), env(at(8, 10)));
  assert.equal(s.player.hp, 100 - config.HP_COST.L);
  assert.equal(r.hpChanged.delta, -config.HP_COST.L);
  assert.equal(r.hpChanged.reason, 'defeat');
  assert.equal(r.recovery, null);
});

test('F04: HPは0より下がらない（0でも計算は壊れない）', () => {
  const s = defaultState();
  s.player.hp = 3;
  const r = onDefeated(s, quest('M'), env(at(8, 10)));
  assert.equal(s.player.hp, 0);
  assert.equal(r.hpChanged.delta, -3);
  onDefeated(s, quest('S'), env(at(8, 11)));
  assert.equal(s.player.hp, 0);
});

test('F04: 休憩クエストで戻り、上限を超えない', () => {
  const s = defaultState();
  s.player.hp = 50;
  const r = onDefeated(s, rec('rest'), env(at(8, 15)));
  assert.equal(s.player.hp, 50 + config.HP_REST);
  assert.deepEqual(r.recovery, { kind: 'rest' });
  s.player.hp = 95;
  onDefeated(s, rec('meal'), env(at(8, 19)));
  assert.equal(s.player.hp, 100);
});

test('F04: 回復クエストの種類なしは休憩扱い、食事は HP_MEAL', () => {
  const s = defaultState();
  s.player.hp = 40;
  const r = onDefeated(s, rec(undefined), env(at(8, 15)));
  assert.equal(r.recovery.kind, 'rest');
  assert.equal(s.player.hp, 40 + config.HP_REST);
  onDefeated(s, rec('meal'), env(at(8, 19)));
  assert.equal(s.player.hp, 40 + config.HP_REST + config.HP_MEAL);
});

test('F04: costOf と applyDelta', () => {
  assert.equal(costOf(quest('S'), config), config.HP_COST.S);
  assert.equal(costOf(rec('rest'), config), 0);
  assert.deepEqual(applyDelta({ hp: 80, hpMax: 90 }, 30), { hp: 90, hpMax: 90, delta: 10 });
});

test('F04: 7時間以上寝た翌朝は満タン、足りなければ上限が下がる（それでも満タン）', () => {
  assert.deepEqual(morningHp(7, config), { hpMax: 100, hp: 100, short: false });
  assert.deepEqual(morningHp(5.5, config), { hpMax: 100 - config.HP_MAX_PENALTY, hp: 90, short: true });
  assert.deepEqual(morningHp(null, config), { hpMax: 100, hp: 100, short: false });
});

test('F04: 「起きた」で7時間半の睡眠→満タン・その日の判定済み', () => {
  const s = defaultState();
  s.player.hp = 20; s.player.hpMax = 90;
  s.player.sleepStartAt = at(8, 23).toISOString();
  const r = recordSleep(s, 7.5, s.player.sleepStartAt, at(9, 6, 30).toISOString(), env(at(9, 6, 30)));
  assert.equal(s.player.hp, 100);
  assert.equal(s.player.hpMax, 100);
  assert.equal(s.player.hpDate, '2026-12-09');
  assert.equal(s.player.sleepStartAt, null);
  assert.equal(s.player.lastSleep.hours, 7.5);
  assert.equal(r.hpChanged.delta, 80);
  // 同じ朝にアプリを開いても判定し直さない
  assert.equal(morningCheck(s, env(at(9, 7))), null);
});

test('F04: 睡眠不足（5時間）は上限90で満タン', () => {
  const s = defaultState();
  const r = recordSleep(s, 5, at(9, 1).toISOString(), at(9, 6).toISOString(), env(at(9, 6)));
  assert.ok(r.short);
  assert.equal(s.player.hpMax, 90);
  assert.equal(s.player.hp, 90);
});

test('F04: 3時間未満は仮眠＝休憩と同じ回復で、朝の判定にしない', () => {
  const s = defaultState();
  s.player.hp = 30; s.player.hpDate = '2026-12-09';
  const r = recordSleep(s, 0.5, at(9, 13).toISOString(), at(9, 13, 30).toISOString(), env(at(9, 13, 30)));
  assert.ok(r.nap);
  assert.equal(s.player.hp, 30 + config.HP_REST);
  assert.equal(s.player.hpMax, 100);
});

test('F04: 睡眠の回復クエストを撃破すると睡眠として記録', () => {
  const s = defaultState();
  s.player.hp = 10;
  const t = rec('sleep', { startedAt: at(8, 23).toISOString(), doneAt: at(9, 7).toISOString() });
  assert.equal(taskHours(t), 8);
  const r = onDefeated(s, t, env(at(9, 7)));
  assert.equal(r.recovery.kind, 'sleep');
  assert.equal(s.player.hp, 100);
  assert.equal(s.player.hpDate, '2026-12-09');
});

test('F04: HPの日付は4時で切り替わる（夜ふかし中は前日扱い）', () => {
  assert.equal(hpDayKey(at(9, 2), { config, dateKey }), '2026-12-08');
  assert.equal(hpDayKey(at(9, 4), { config, dateKey }), '2026-12-09');
});

test('F04: 1日マップの睡眠ブロックから昨夜の睡眠を見積もる', () => {
  const s = defaultState();
  s.days['2026-12-08'] = { date: '2026-12-08', blocks: [
    { id: 'a', type: 'sleep', start: '00:00', end: '06:30' },   // 前の晩の続き（数えない）
    { id: 'b', type: 'sleep', start: '23:00', end: '24:00' },
  ], log: [] };
  s.days['2026-12-09'] = { date: '2026-12-09', blocks: [
    { id: 'c', type: 'sleep', start: '00:00', end: '05:00' },
    { id: 'd', type: 'work', start: '09:00', end: '18:00' },
  ], log: [] };
  assert.equal(sleepHoursFromBlocks(s, '2026-12-09', '2026-12-08', { minutesOf }), 6);
  assert.equal(sleepHoursFromBlocks(s, '2026-12-10', '2026-12-09', { minutesOf }), null);
});

test('F04: 朝の判定はブロックで見積もり、1日1回だけ', () => {
  const s = defaultState();
  s.player.hp = 15;
  s.days['2026-12-08'] = { date: '2026-12-08', blocks: [{ id: 'b', type: 'sleep', start: '23:00', end: '24:00' }], log: [] };
  s.days['2026-12-09'] = { date: '2026-12-09', blocks: [{ id: 'c', type: 'sleep', start: '00:00', end: '06:30' }], log: [] };
  const r = morningCheck(s, env(at(9, 7)));
  assert.equal(r.hours, 7.5);
  assert.equal(s.player.hp, 100);
  assert.equal(s.player.lastSleep.source, 'plan');
  assert.equal(morningCheck(s, env(at(9, 12))), null);
});

test('F04: 睡眠が分からない日は責めずに満タン', () => {
  const s = defaultState();
  s.player.hp = 0;
  const r = morningCheck(s, env(at(9, 8)));
  assert.equal(r.hours, null);
  assert.equal(s.player.hp, 100);
  assert.equal(s.player.hpMax, 100);
});

test('F04: 「寝る」の途中は朝の判定を待つ／16時間以上の放置は捨てる', () => {
  const s = defaultState();
  s.player.sleepStartAt = at(8, 23).toISOString();
  assert.ok(sleepingNow(s.player, at(9, 6)));
  assert.equal(morningCheck(s, env(at(9, 6))), null);
  assert.equal(s.player.hpDate, null);
  const r = morningCheck(s, env(at(9, 16)));
  assert.ok(r);
  assert.equal(s.player.sleepStartAt, null);
});

test('F04: 表示の段階と時間の書式', () => {
  assert.equal(hpLevel(0, 100).tone, 'empty');
  assert.equal(hpLevel(30, 100).tone, 'low');
  assert.equal(hpLevel(50, 100).tone, 'mid');
  assert.equal(hpLevel(90, 100).tone, 'high');
  assert.equal(fmtHours(6.2), '6時間12分');
});
