// F05 夜のリザルトのテスト（計算ロジック）
import { test, assert } from './harness.js';
import { defaultState } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import { weekKey } from '../js/core/time.js';
import {
  intendedTime, planRate, sleepHoursFor, restMinutesOn, recoveryScore, computeResult,
  applyStreak, liveStreak, closeDay, autoClose, unclosedDays, history, resultDayKey,
  subtract, merge, total, daysBetween,
} from '../js/features/result/logic.js';

const opt = { config, weekKeyOf: weekKey };
const D = '2026-12-08';                                     // 火曜（2026-W50）
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const blk = (type, start, end, extra = {}) => ({ id: `b_${type}_${start}`, type, start, end, label: type, ...extra });
let seq = 0;
const task = (extra = {}) => ({
  id: `t${++seq}`, title: 'x', weight: 'M', kind: 'quest', date: D, status: 'todo',
  planned: false, createdAt: at(8, 7), ...extra,
});
function stateWith({ tasks = [], days = {}, player = {} } = {}) {
  const s = defaultState();
  tasks.forEach((t) => { s.tasks[t.id] = t; });
  Object.assign(s.days, days);
  Object.assign(s.player, player);
  return s;
}

// ---------- 区間 ----------
test('F05: 区間の結合と引き算', () => {
  assert.deepEqual(merge([[10, 20], [15, 30], [40, 50]]), [[10, 30], [40, 50]]);
  assert.deepEqual(subtract([[0, 100]], [[10, 20], [50, 60]]), [[0, 10], [20, 50], [60, 100]]);
  assert.equal(total([[0, 10], [5, 20]]), 20);
  assert.deepEqual(daysBetween('2026-12-08', '2026-12-11'), ['2026-12-09', '2026-12-10']);
});

// ---------- 意図した時間 ----------
test('F05: 意図した時間＝起きている時間のうち予定（余白含む）か実績に入っていた割合', () => {
  // 0:00〜7:00 睡眠、7:00〜19:00 仕事、20:00〜21:00 余白、21:00〜22:00 実績、22:00〜23:00 なにもなし、23:00〜24:00 睡眠
  const day = {
    date: D,
    blocks: [blk('sleep', '00:00', '07:00'), blk('work', '07:00', '19:00'), blk('free', '20:00', '21:00'), blk('sleep', '23:00', '24:00')],
    log: [{ type: 'task', start: at(8, 21), end: at(8, 22), taskId: 'x' }],
  };
  const r = intendedTime(day, D, new Date(2026, 11, 9, 1));   // 過去の日として全体を評価
  assert.equal(r.awakeMin, 16 * 60);                           // 7〜23時
  assert.equal(r.idleMin, 120);                                // 19〜20時、22〜23時
  assert.equal(r.intendedMin, 14 * 60);
  assert.equal(Math.round(r.ratio * 1000), 875);
});

test('F05: 今日は今までの時間だけで評価する／置いただけのタスクは意図した時間に入らない', () => {
  const day = {
    date: D,
    blocks: [blk('sleep', '00:00', '07:00'), blk('task', '08:00', '09:00', { taskId: 'q' })],
    log: [],
  };
  const r = intendedTime(day, D, new Date(2026, 11, 8, 9));
  assert.equal(r.awakeMin, 120);
  assert.equal(r.intendedMin, 0);
  assert.equal(r.ratio, 0);
});

test('F05: ランクは S/A/B だけ（C は作らない）', () => {
  assert.equal(config.rankOf(0.9), 'S');
  assert.equal(config.rankOf(0.6), 'A');
  assert.equal(config.rankOf(0), 'B');
});

// ---------- 計画の達成率 ----------
test('F05: 計画の達成率＝置いたタスクのうち撃破した割合（置いていなければ null）', () => {
  const a = task({ plannedStart: '09:00', status: 'done', doneAt: at(8, 9, 20) });
  const b = task({ plannedStart: '10:00' });
  const c = task({ status: 'done', doneAt: at(8, 11) });        // 置かずにこなした分は分母に入らない
  const s = stateWith({ tasks: [a, b, c] });
  const r = planRate(s, D);
  assert.equal(r.placed, 2);
  assert.equal(r.done, 1);
  assert.equal(r.rate, 0.5);
  assert.equal(planRate(stateWith({ tasks: [c] }), D).rate, null);
});

// ---------- 回復スコア ----------
test('F05: 回復スコア＝睡眠と休憩の確保度（睡眠が分からない日は満点扱い）', () => {
  assert.equal(recoveryScore(7, 30, config), 100);
  assert.equal(recoveryScore(3.5, 0, config), Math.round(100 * 0.7 * 0.5));
  assert.equal(recoveryScore(null, 15, config), Math.round(100 * (0.7 + 0.3 * 0.5)));
});

test('F05: 前夜の睡眠は実測（lastSleep）を優先、なければ予定から', () => {
  const days = {
    '2026-12-07': { date: '2026-12-07', blocks: [blk('sleep', '23:00', '24:00')], log: [] },
    [D]: { date: D, blocks: [blk('sleep', '00:00', '06:00')], log: [] },
  };
  const now = new Date(2026, 11, 8, 21);
  assert.equal(sleepHoursFor(stateWith({ days }), D, now), 7);
  const s = stateWith({ days, player: { lastSleep: { start: at(7, 23), end: at(8, 5), hours: 6, source: 'record' } } });
  assert.equal(sleepHoursFor(s, D, now), 6);
  assert.equal(sleepHoursFor(stateWith(), D, now), null);
});

test('F05: 休憩は回復クエストの実績＋休憩の予定（過ぎた分だけ）', () => {
  const days = {
    [D]: {
      date: D,
      blocks: [blk('rest', '15:00', '15:15'), blk('rest', '22:00', '22:30')],
      log: [{ type: 'rest', start: at(8, 10), end: at(8, 10, 10), taskId: 'r' }],
    },
  };
  assert.equal(restMinutesOn(stateWith({ days }), D, new Date(2026, 11, 8, 21)), 25);
});

test('F05: リザルトに撃破数・ポイント・3指標・ランクが入る', () => {
  const a = task({ weight: 'L', planned: true, plannedStart: '09:00', status: 'done', doneAt: at(8, 10), inTime: true });
  const r1 = task({ kind: 'recovery', recoveryKind: 'rest', weight: 'S', status: 'done', doneAt: at(8, 15) });
  const old = task({ status: 'done', doneAt: at(7, 10), date: '2026-12-07' });
  const s = stateWith({ tasks: [a, r1, old], days: { [D]: { date: D, blocks: [], log: [] } } });
  const r = computeResult(s, D, { config, now: new Date(2026, 11, 8, 21) });
  assert.equal(r.defeated, 2);
  assert.equal(r.quests, 1);
  assert.equal(r.recovered, 1);
  assert.equal(r.points, config.POINTS.L + config.PLAN_BONUS + config.POINTS.S);
  assert.equal(r.planRate, 1);
  assert.equal(r.inTime, 1);
  assert.ok(['S', 'A', 'B'].includes(r.rank));
  assert.equal(typeof r.recoveryScore, 'number');
});

// ---------- 連続記録と休息チケット ----------
test('F05: 毎日撃破すれば連続記録が伸びる', () => {
  const p = defaultState().player;
  applyStreak(p, '2026-12-07', opt);
  applyStreak(p, '2026-12-08', opt);
  const r = applyStreak(p, '2026-12-09', opt);
  assert.equal(r.streak, 3);
  assert.equal(p.lastActiveDate, '2026-12-09');
});

test('F05: 1日休んでもチケットがあれば連続記録が続く（自動で使う）', () => {
  const p = defaultState().player;
  applyStreak(p, '2026-12-07', opt);
  const r = applyStreak(p, '2026-12-09', opt);          // 12/8 を休んだ
  assert.equal(r.streak, 2);
  assert.deepEqual(r.ticketDays, ['2026-12-08']);
  assert.equal(p.restTickets, 0);
  assert.equal(p.restTicketWeek, '2026-W50');
});

test('F05: 同じ週に2日休むとチケットが足りず 1 からやり直し（チケットは残る）', () => {
  const p = defaultState().player;
  applyStreak(p, '2026-12-07', opt);
  const r = applyStreak(p, '2026-12-10', opt);          // 12/8・12/9 を休んだ
  assert.equal(r.streak, 1);
  assert.equal(r.restarted, true);
  assert.equal(p.restTickets, 1);
});

test('F05: チケットは週ごとに補充される（週をまたいだ2日の休みはつながる）', () => {
  const p = defaultState().player;
  applyStreak(p, '2026-12-12', opt);                    // 土（W50）
  const r = applyStreak(p, '2026-12-15', opt);          // 日（W50）と月（W51）を休んで火
  assert.equal(r.streak, 2);
  assert.deepEqual(r.ticketDays, ['2026-12-13', '2026-12-14']);
});

test('F05: 今の連続記録（今日まだ撃破していなくても、昨日までつながっていれば続いて見える）', () => {
  const s = stateWith({ player: { streak: 5, lastActiveDate: '2026-12-07' } });
  assert.equal(liveStreak(s, '2026-12-08', opt).streak, 5);
  assert.equal(liveStreak(s, '2026-12-09', opt).streak, 5);  // 12/8 はチケットで埋まる見込み
  assert.equal(liveStreak(s, '2026-12-10', opt).streak, 0);  // 2日空くと切れる
  const a = task({ status: 'done', doneAt: at(8, 10) });
  s.tasks[a.id] = a;
  assert.equal(liveStreak(s, D, opt).streak, 6);
});

// ---------- 締める ----------
test('F05: 今日を締めると closed になり、連続記録は1日1回だけ数える', () => {
  const a = task({ status: 'done', doneAt: at(8, 10) });
  const s = stateWith({ tasks: [a], player: { streak: 2, lastActiveDate: '2026-12-07' } });
  const now = new Date(2026, 11, 8, 22);
  const r1 = closeDay(s, D, { ...opt, now });
  assert.equal(r1.firstClose, true);
  assert.equal(s.days[D].closed, true);
  assert.equal(s.days[D].blocks, undefined);           // blocks は F03 に任せる
  assert.equal(s.player.streak, 3);
  const b = task({ status: 'done', doneAt: at(8, 22, 30) }); // 締めた後にもう1体
  s.tasks[b.id] = b;
  const r2 = closeDay(s, D, { ...opt, now: new Date(2026, 11, 8, 23) });
  assert.equal(r2.firstClose, false);
  assert.equal(s.days[D].result.defeated, 2);
  assert.equal(s.player.streak, 3);
});

test('F05: 締め忘れた日は翌日の起動時に自動で締める（古い順・チケットも適用）', () => {
  const a = task({ status: 'done', doneAt: at(6, 10), date: '2026-12-06' });
  const b = task({ status: 'done', doneAt: at(8, 10) });
  const s = stateWith({
    tasks: [a, b],
    days: { '2026-12-07': { date: '2026-12-07', blocks: [], log: [], closed: false } },
    player: { streak: 0, lastActiveDate: null },
  });
  const today = '2026-12-09';
  assert.deepEqual(unclosedDays(s, today), ['2026-12-06', '2026-12-07', D]);
  const closed = autoClose(s, today, { ...opt, now: new Date(2026, 11, 9, 8) });
  assert.equal(closed.length, 3);
  assert.equal(s.days[D].closed, true);
  assert.equal(s.player.streak, 2);                    // 12/7 はチケットでつながる
  assert.equal(s.days['2026-12-07'].restTicket, true);
  assert.equal(unclosedDays(s, today).length, 0);
  assert.equal(history(s)[0].date, D);
});

test('F05: 夜ふかし中（切り替え時刻前）は前日を締める', () => {
  assert.equal(resultDayKey(new Date(2026, 11, 9, 1, 30), config), D);
  assert.equal(resultDayKey(new Date(2026, 11, 9, 5), config), '2026-12-09');
});
