// F06 週の山のテスト（計算ロジック）
import { test, assert } from './harness.js';
import { defaultState } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import { weekKey } from '../js/core/time.js';
import {
  taskPoints, weekTally, altitudeOf, progressRatio, campsReachedOf, nextGoal,
  suggestWeekTier, defaultMountain, chooseMountain, ensureWeek, syncWeek, daysLeftInWeek,
  mountainShape, pointAt, polyUntil, campName,
  advanceMountain, nextMountainOf, nextTierOf,
} from '../js/features/mountain/logic.js';

const MOUNTAINS = [
  { id: 'takao', name: '高尾山', tier: 1, elevation: 599 },
  { id: 'tsukuba', name: '筑波山', tier: 1, elevation: 877 },
  { id: 'daisen', name: '大山', tier: 2, elevation: 1729 },
  { id: 'tanigawa', name: '谷川岳', tier: 2, elevation: 1977 },
  { id: 'fuji', name: '富士山', tier: 4, elevation: 3776 },
];
const opts = { mountains: MOUNTAINS, config };
const sync = { config, weekKeyOf: weekKey };
// 2026-12-07(月)〜12-13(日) が 2026-W50
const W50 = '2026-W50';
const W49 = '2026-W49';
const at = (d, h = 10) => new Date(2026, 11, d, h).toISOString();
let seq = 0;
const done = (extra = {}) => ({
  id: `t${++seq}`, title: 'x', weight: 'M', kind: 'quest', date: '2026-12-08', status: 'done',
  planned: false, doneAt: at(8), createdAt: at(8, 8), ...extra,
});
function stateWith(...tasks) {
  const s = defaultState();
  tasks.forEach((t) => { s.tasks[t.id] = t; });
  return s;
}

test('F06: 週の判定（月曜始まり）', () => {
  assert.equal(weekKey(new Date(2026, 11, 7)), W50);
  assert.equal(weekKey(new Date(2026, 11, 13, 23)), W50);
  assert.equal(weekKey(new Date(2026, 11, 6, 23)), W49);
});

test('F06: ポイントは重さ＋計画ボーナス', () => {
  assert.equal(taskPoints({ weight: 'L', planned: true }, config), config.POINTS.L + config.PLAN_BONUS);
  assert.equal(taskPoints({ weight: 'S' }, config), config.POINTS.S);
});

test('F06: 週ポイントはその週に撃破した分だけ（未撃破・別の週は入らない）', () => {
  const s = stateWith(
    done({ weight: 'M' }),
    done({ weight: 'S', planned: true }),
    done({ weight: 'L', doneAt: at(6) }),            // 先週
    done({ weight: 'L', status: 'todo', doneAt: undefined }),
  );
  const t = weekTally(s, W50, sync);
  assert.equal(t.points, config.POINTS.M + config.POINTS.S + config.PLAN_BONUS);
  assert.equal(t.defeated, 2);
  assert.equal(t.planBonus, config.PLAN_BONUS);
});

test('F06: 回復クエストは週の上限まで', () => {
  const recs = Array.from({ length: 6 }, () => done({ kind: 'recovery', recoveryKind: 'rest', weight: 'S' }));
  const s = stateWith(done({ weight: 'L' }), ...recs);
  const t = weekTally(s, W50, sync);
  assert.equal(t.recoveryRaw, 6 * config.POINTS.S);
  assert.equal(t.recoveryPoints, config.RECOVERY_POINT_CAP);
  assert.equal(t.points, config.POINTS.L + config.RECOVERY_POINT_CAP);
  assert.equal(t.defeated, 1);
});

test('F06: 標高 = 山の標高 × min(1, pt/目標)', () => {
  assert.equal(altitudeOf(599, 0, 10), 0);
  assert.equal(altitudeOf(599, 5, 10), 300);
  assert.equal(altitudeOf(3776, 10, 10), 3776);
  assert.equal(altitudeOf(3776, 30, 10), 3776);   // 目標超えでも山頂まで
  assert.equal(progressRatio(3, 0), 0);
});

test('F06: キャンプ判定（20/40/60/80/100%）', () => {
  const c = config.CAMPS;
  assert.equal(campsReachedOf(1, 10, c), 0);
  assert.equal(campsReachedOf(2, 10, c), 1);
  assert.equal(campsReachedOf(6, 10, c), 3);      // 0.6 の小数誤差でも届く
  assert.equal(campsReachedOf(9, 10, c), 4);
  assert.equal(campsReachedOf(10, 10, c), 5);
  assert.equal(campsReachedOf(4, 15, c), 1);      // 15×0.4=6 にはまだ
  assert.equal(campsReachedOf(6, 15, c), 2);
  assert.equal(campName(1), 'キャンプ2');
  assert.equal(campName(4), '山頂');
});

test('F06: 次の目標（あと何ptでどこ）', () => {
  const g = nextGoal(5, 10, config.CAMPS);
  assert.equal(g.name, 'キャンプ3');
  assert.equal(g.remain, 1);
  assert.equal(nextGoal(10, 10, config.CAMPS), null);
});

test('F06: 撃破で標高が上がり、キャンプ到達を知らせる（山頂は summit で）', () => {
  const s = stateWith(done({ weight: 'M' }));
  chooseMountain(s, W50, 'takao', opts);
  let r = syncWeek(s, W50, sync);
  assert.equal(s.weeks[W50].points, 2);
  assert.deepEqual(r.newCamps, [0]);
  assert.equal(r.changed, true);
  // 一気に3つ進む
  s.tasks.a = done({ id: 'a', weight: 'L', planned: true });
  r = syncWeek(s, W50, sync);
  assert.equal(s.weeks[W50].points, 7);
  assert.deepEqual(r.newCamps, [1, 2]);
  assert.equal(r.summited, false);
  // 同じ状態で呼んでも二重に知らせない
  r = syncWeek(s, W50, sync);
  assert.deepEqual(r.newCamps, []);
  assert.equal(r.changed, false);
});

test('F06: 登頂で summitedAt と登頂記録（1週1回）', () => {
  const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));
  chooseMountain(s, W50, 'takao', opts);
  const now = new Date(2026, 11, 9, 21);
  const r = syncWeek(s, W50, { ...sync, now });
  assert.equal(r.summited, true);
  assert.deepEqual(r.newCamps, [0, 1, 2, 3]);    // 山頂（4）は含めない
  assert.equal(s.weeks[W50].campsReached, 5);
  assert.equal(s.weeks[W50].summitedAt, now.toISOString());
  assert.equal(s.mountains.climbed.length, 1);
  assert.equal(s.mountains.climbed[0].mountainId, 'takao');
  s.tasks.z = done({ id: 'z', weight: 'L' });
  const r2 = syncWeek(s, W50, sync);
  assert.equal(r2.summited, false);
  assert.equal(s.mountains.climbed.length, 1);
  assert.throws(() => chooseMountain(s, W50, 'tsukuba', opts));   // 登頂後は変えられない
});

test('F06: 段階の提案 — 初回は低山', () => {
  const s = defaultState();
  const sug = suggestWeekTier(s, W50, opts);
  assert.equal(sug.tier, 1);
  assert.equal(sug.reason, 'first');
  assert.equal(defaultMountain(s, W50, opts).id, 'takao');
});

test('F06: 段階の提案 — 登頂した翌週は一段上', () => {
  const s = defaultState();
  s.weeks[W49] = { weekKey: W49, mountainId: 'takao', targetPoints: 10, points: 12, campsReached: 5, summitedAt: at(5), recoveryPoints: 0 };
  s.mountains.climbed = [{ mountainId: 'takao', weekKey: W49, summitedAt: at(5) }];
  const sug = suggestWeekTier(s, W50, opts);
  assert.equal(sug.tier, 2);
  assert.equal(sug.reason, 'up');
});

test('F06: 段階の提案 — 未達でも段階は下がらず同じ山に再挑戦', () => {
  const s = defaultState();
  s.weeks[W49] = { weekKey: W49, mountainId: 'tanigawa', targetPoints: 15, points: 3, campsReached: 1, summitedAt: null, recoveryPoints: 0 };
  const sug = suggestWeekTier(s, W50, opts);
  assert.equal(sug.tier, 2);
  assert.equal(sug.reason, 'again');
  assert.equal(defaultMountain(s, W50, opts).id, 'tanigawa');
});

test('F06: 段階の提案 — 収録のない段階は、いちばん上の段階にそろえる', () => {
  const s = defaultState();
  s.weeks[W49] = { weekKey: W49, mountainId: 'fuji', targetPoints: 25, points: 30, campsReached: 5, summitedAt: at(5), recoveryPoints: 0 };
  assert.equal(suggestWeekTier(s, W50, opts).tier, 4);
});

test('F06: 週の切り替え — 新しい週は0ptから、先週の記録は残る', () => {
  const s = stateWith(done({ weight: 'L', doneAt: at(4) }), done({ weight: 'L', doneAt: at(5) }), done({ weight: 'L', doneAt: at(6) }));
  chooseMountain(s, W49, 'takao', opts);
  syncWeek(s, W49, sync);
  assert.equal(s.weeks[W49].points, 12);
  const w = ensureWeek(s, W50, opts);
  assert.equal(w.mountainId, 'daisen');              // 登頂したので一段上・まだ登っていない山
  assert.equal(w.targetPoints, config.mountainTarget(2, 1));
  syncWeek(s, W50, sync);
  assert.equal(s.weeks[W50].points, 0);
  assert.equal(s.weeks[W49].points, 12);
  assert.equal(s.mountains.currentId, 'daisen');
});

test('F06: 山を選べるのはその週の段階だけ。途中で同じ段階の山に変えてもptは残る', () => {
  const s = stateWith(done({ weight: 'M' }));
  assert.throws(() => chooseMountain(s, W50, 'daisen', opts));
  chooseMountain(s, W50, 'takao', opts);
  syncWeek(s, W50, sync);
  chooseMountain(s, W50, 'tsukuba', opts);
  syncWeek(s, W50, sync);
  assert.equal(s.weeks[W50].mountainId, 'tsukuba');
  assert.equal(s.weeks[W50].points, 2);
  assert.equal(s.weeks[W50].targetPoints, config.mountainTarget(1, 1));
});

test('F06: 週の残り日数', () => {
  assert.equal(daysLeftInWeek(new Date(2026, 11, 7)), 7);   // 月
  assert.equal(daysLeftInWeek(new Date(2026, 11, 13)), 1);  // 日
});

test('F06: 山の絵 — 同じ山は同じ形、登山道はふもとから山頂へ', () => {
  const a = mountainShape('takao'), b = mountainShape('takao');
  assert.deepEqual(a, b);
  assert.deepEqual(a.trail[a.trail.length - 1][0], a.peak[0]);
  assert.ok(a.trail[0][1] > a.trail[a.trail.length - 1][1]);
  const p0 = pointAt(a.trail, 0), p1 = pointAt(a.trail, 1);
  assert.deepEqual(p0, a.trail[0]);
  assert.deepEqual(p1, a.trail[a.trail.length - 1]);
  const half = polyUntil(a.trail, 0.5);
  assert.deepEqual(half[half.length - 1], pointAt(a.trail, 0.5));
});

test('F06: 登頂したら同じ週のうちに次の山へ（段階が一つ上・超過分は持ち越し）', () => {
  const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));   // 12pt
  chooseMountain(s, W50, 'takao', opts);
  syncWeek(s, W50, sync);
  assert.throws(() => advanceMountain(defaultState(), W50, null, opts));          // 週の記録なし
  assert.equal(nextTierOf(s.weeks[W50], MOUNTAINS), 2);
  assert.equal(nextMountainOf(s, s.weeks[W50], MOUNTAINS).id, 'daisen');
  assert.throws(() => advanceMountain(s, W50, 'takao', opts));                    // いま登頂した山は選べない
  advanceMountain(s, W50, null, opts);
  const r = syncWeek(s, W50, sync);
  const w = s.weeks[W50];
  assert.equal(w.mountainId, 'daisen');
  assert.equal(w.leg, 2);
  assert.equal(w.targetPoints, config.mountainTarget(2, 1));
  assert.equal(w.basePoints, 10);
  assert.equal(w.points, 2);              // 12 - 10 を持ち越し
  assert.equal(w.weekPoints, 12);
  assert.equal(w.summitedAt, null);
  assert.equal(r.summited, false);
  assert.equal(s.mountains.currentId, 'daisen');
  assert.equal(s.mountains.climbed.length, 1);
});

test('F06: 2座目も登頂でき、登頂記録が2座ぶん残る', () => {
  const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));
  chooseMountain(s, W50, 'takao', opts);
  syncWeek(s, W50, sync);
  advanceMountain(s, W50, 'tanigawa', opts);
  syncWeek(s, W50, sync);
  // 2 + 4×6 = 26pt ≥ 必要pt（Lv1の段階2）
  for (let i = 0; i < 6; i++) { const t = done({ weight: 'L' }); s.tasks[t.id] = t; }
  const r = syncWeek(s, W50, sync);
  assert.equal(r.summited, true);
  assert.deepEqual(s.mountains.climbed.map((c) => c.mountainId), ['takao', 'tanigawa']);
  assert.deepEqual(s.mountains.climbed.map((c) => c.leg), [1, 2]);
  // 翌週は最後の山（段階2）を登頂したので段階3以上（収録のある段階にそろう）
  const sug = suggestWeekTier(s, '2026-W51', opts);
  assert.equal(sug.reason, 'up');
});

test('F06: 次の山で未登頂のまま週が終わったら、翌週は同じ山に再挑戦', () => {
  const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));
  chooseMountain(s, W50, 'takao', opts);
  syncWeek(s, W50, sync);
  advanceMountain(s, W50, 'daisen', opts);
  syncWeek(s, W50, sync);
  const sug = suggestWeekTier(s, '2026-W51', opts);
  assert.equal(sug.tier, 2);
  assert.equal(sug.reason, 'again');
  assert.equal(defaultMountain(s, '2026-W51', opts).id, 'daisen');
});

test('F06: 次の山はどの段階からも選べる（目標はその山の段階のもの）', () => {
  const mk = () => {
    const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));
    chooseMountain(s, W50, 'takao', opts);
    syncWeek(s, W50, sync);
    return s;
  };
  const a = mk();
  advanceMountain(a, W50, 'tsukuba', opts);          // 同じ段階
  syncWeek(a, W50, sync);
  assert.equal(a.weeks[W50].targetPoints, config.mountainTarget(1, 1));
  assert.equal(a.weeks[W50].points, 2);
  const b = mk();
  advanceMountain(b, W50, 'fuji', opts);             // 一気に上の段階
  assert.equal(b.weeks[W50].targetPoints, config.mountainTarget(4, 1));
});

test('F06: 山の必要pt — レベルが低いと高い山は多く、レベルが上がると少なく', () => {
  assert.equal(config.mountainTarget(1, 1), 10);            // ちょうどいい段階は基準どおり
  assert.ok(config.mountainTarget(4, 1) > config.WEEK_TARGET[4] * 2);   // Lv1で3000m級は2倍以上
  assert.ok(config.mountainTarget(4, 10) === config.WEEK_TARGET[4]);    // Lv10なら基準どおり
  assert.ok(config.mountainTarget(1, 10) < config.WEEK_TARGET[1]);      // 低山はさらに楽に
  for (const t of [1, 2, 3, 4]) {                                       // レベルが上がるほど必要ptは減る（増えない）
    for (let lv = 1; lv < 30; lv++) assert.ok(config.mountainTarget(t, lv + 1) <= config.mountainTarget(t, lv), `段階${t} Lv${lv}`);
  }
  assert.ok(config.mountainTarget(1, 99) >= config.TARGET_MIN);
  assert.equal(config.difficultyOf(1, 1).key, 'fit');
  assert.equal(config.difficultyOf(4, 1).key, 'steep');
  assert.equal(config.difficultyOf(1, 10).key, 'easy');
});

test('F06: 山を選んだときのレベルで必要ptが決まり、途中でレベルが上がっても変わらない', () => {
  const s = stateWith();
  s.player.level = 10;
  chooseMountain(s, W50, 'takao', opts);
  assert.equal(s.weeks[W50].targetPoints, config.mountainTarget(1, 10));
  s.player.level = 20;
  syncWeek(s, W50, sync);
  assert.equal(s.weeks[W50].targetPoints, config.mountainTarget(1, 10));
});

test('F06: 次の山の必要ptもレベルで決まる', () => {
  const s = stateWith(...Array.from({ length: 3 }, () => done({ weight: 'L' })));
  chooseMountain(s, W50, 'takao', opts);
  syncWeek(s, W50, sync);
  s.player.level = 1;
  advanceMountain(s, W50, 'fuji', opts);
  assert.equal(s.weeks[W50].targetPoints, config.mountainTarget(4, 1));
});
