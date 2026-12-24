// F12 修行の項目（スキルアップ時間の見える化）のテスト
import { test, assert } from './harness.js';
import { defaultState, migrate } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  makeSkill, addSkill, updateSkill, moveSkill, archiveSkill, deleteSkill, skillList,
  stackRecords, weekSummary, skillStats, rankOf, findResumable, makeSkillTask, fmtMin, relDay, heatLevel, growthSeries, weeklySeries,
} from '../js/features/skills/logic.js';
import { makeTask, capCount, matchSkill } from '../js/features/quest/logic.js';
import { startBattle, defeat } from '../js/features/battle/logic.js';

let seq = 0;
const idFn = (p) => `${p}_k${++seq}`;
const NOW = new Date(2026, 11, 18, 13, 0); // 2026-12-18（金）
const opt = (state) => ({ state, now: NOW, config, idFn });
function done(skillId, date, min, extra = {}) {
  return { id: idFn('t'), title: 'x', kind: 'quest', mode: 'stack', status: 'done', date, stackedMin: min, inTime: false, doneAt: `${date}T10:00:00.000Z`, skillId, ...extra };
}
function withSkills(...names) {
  const s = defaultState();
  const ids = names.map((n) => addSkill(s, makeSkill({ name: n }, opt(s))).id);
  return { s, ids };
}

test('skills: 既定状態に skills があり、migrate で古いデータにも補われる', () => {
  assert.deepEqual(defaultState().skills, {});
  const old = defaultState(); delete old.skills;
  assert.deepEqual(migrate(old).skills, {});
  const kept = migrate({ ...defaultState(), skills: { a: { id: 'a', name: '英語' } } });
  assert.equal(kept.skills.a.name, '英語');
});

test('skills: 追加・編集・並べ替え・アーカイブ', () => {
  const { s, ids: [a, b, c] } = withSkills('統計', '英語', '筋トレ');
  assert.equal(s.skills[a].defaultMin, config.SKILL_DEFAULT_MIN);
  assert.ok(s.skills[a].color !== s.skills[b].color, '色が順に変わる');
  assert.throws(() => makeSkill({ name: '  ' }, opt(s)));
  updateSkill(s, a, { name: '統計検定', weeklyGoalMin: 180, defaultMin: 60 });
  assert.equal(s.skills[a].name, '統計検定');
  assert.equal(s.skills[a].weeklyGoalMin, 180);
  updateSkill(s, a, { weeklyGoalMin: 0 });
  assert.ok(!('weeklyGoalMin' in s.skills[a]));
  moveSkill(s, c, -1);
  assert.deepEqual(skillList(s).map((k) => k.id), [a, c, b]);
  archiveSkill(s, b, true);
  assert.deepEqual(skillList(s).map((k) => k.id), [a, c]);
  assert.deepEqual(skillList(s, { archived: true }).map((k) => k.id), [b]);
  archiveSkill(s, b, false);
  assert.equal(skillList(s).at(-1).id, b, '戻すと最後に並ぶ');
});

test('skills: 記録がある項目は削除できない', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  const t = done(a, '2026-12-18', 30); s.tasks[t.id] = t;
  assert.throws(() => deleteSkill(s, a));
  deleteSkill(s, b);
  assert.ok(!s.skills[b]);
});

test('skills: 記録は撃破済みの修行だけ（撤退・中断中・討伐は数えない）', () => {
  const { s, ids: [a] } = withSkills('統計');
  [done(a, '2026-12-18', 40),
    { ...done(a, '2026-12-18', 99), status: 'todo', pausedSec: 600, stackedMin: undefined },
    { ...done(a, '2026-12-18', 50), mode: undefined }].forEach((t) => { s.tasks[t.id] = t; });
  const r = stackRecords(s);
  assert.equal(r.length, 1);
  assert.equal(r[0].min, 40);
});

test('skills: 今週・先週・累計・期間・週平均・日別', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  [done(a, '2026-12-14', 30), done(a, '2026-12-18', 60, { inTime: true }), done(a, '2026-12-18', 15),
    done(a, '2026-12-10', 45), done(a, '2026-11-19', 20),
    done(b, '2026-12-17', 25), done(null, '2026-12-16', 10)].forEach((t) => { s.tasks[t.id] = t; });
  const st = skillStats(s, a, { now: NOW, config });
  assert.equal(st.weekMin, 105, '12/14(月)〜12/18 の分');
  assert.equal(st.lastWeekMin, 45);
  assert.equal(st.totalMin, 170);
  assert.equal(st.firstDate, '2026-11-19');
  assert.equal(st.sinceDays, 30);
  assert.equal(st.activeDays, 4);
  assert.equal(st.weeklyAvgMin, Math.round(170 / (30 / 7)));
  assert.equal(st.daily['2026-12-18'], 75);
  assert.equal(st.weekly.length, config.SKILL_CHART_WEEKS);
  assert.equal(st.weekly.at(-1).min, 105);
  assert.equal(st.weekly.at(-2).min, 45);
  assert.equal(st.gridStart <= '2026-11-19', true);
  assert.equal(st.recent.length, 5);
  const ws = weekSummary(s, NOW);
  assert.equal(ws.totalMin, 140);
  assert.equal(ws.otherMin, 10);
  assert.deepEqual(ws.bySkill.find((x) => x.skillId === b).min, 25);
});

test('skills: 段位は累計時間で決まる', () => {
  assert.equal(rankOf(0, config).label, '見習い');
  assert.equal(rankOf(599, config).label, '見習い');
  const r = rankOf(600, config);
  assert.equal(r.label, '修行者');
  assert.equal(r.next, '一人前');
  assert.equal(r.toNextMin, 1200);
  assert.equal(rankOf(1000 * 60, config).next, null);
});

test('skills: ワンタップのタスクは修行型・既定の目標・skillId つき、撃破で集計に入る', () => {
  const { s, ids: [a] } = withSkills('統計');
  updateSkill(s, a, { defaultMin: 60 });
  const t = makeSkillTask(s.skills[a], { now: NOW, config, idFn });
  assert.equal(t.mode, 'stack'); assert.equal(t.targetMin, 60); assert.equal(t.skillId, a);
  assert.equal(t.date, '2026-12-18'); assert.equal(t.title, '統計');
  s.tasks[t.id] = t;
  startBattle(s, t.id, { now: NOW, config });
  assert.equal(s.tasks[t.id].targetMin, 60, '目標選択なしでも項目の既定で始まる');
  defeat(s, t.id, { now: new Date(NOW.getTime() + 62 * 60000), config });
  assert.equal(skillStats(s, a, { now: NOW, config }).totalMin, 62);
});

test('skills: 中断中の同じ項目があれば再開対象になる', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  const fresh = makeSkillTask(s.skills[a], { now: NOW, config, idFn });
  const paused = { ...makeSkillTask(s.skills[a], { now: NOW, config, idFn }), pausedSec: 300 };
  const yesterday = { ...makeSkillTask(s.skills[a], { now: NOW, config, idFn }), date: '2026-12-17', pausedSec: 900 };
  [fresh, paused, yesterday].forEach((t) => { s.tasks[t.id] = t; });
  assert.equal(findResumable(s, a, '2026-12-18').id, paused.id);
  assert.equal(findResumable(s, b, '2026-12-18'), null);
});

test('skills: ワンタップ修行は1日の上限に数えない', () => {
  const { s, ids: [a] } = withSkills('統計');
  const t = makeSkillTask(s.skills[a], { now: NOW, config, idFn });
  const q = makeTask({ title: 'メール', date: '2026-12-18' }, { now: NOW, config, idFn });
  s.tasks[t.id] = t; s.tasks[q.id] = q;
  assert.equal(capCount(s, '2026-12-18'), 1);
});

test('skills: タイトルの項目名から自動で選ぶ（長い名前優先・アーカイブ除外）', () => {
  const { s, ids: [a, b, c] } = withSkills('統計', '統計検定', '英語');
  archiveSkill(s, c, true);
  assert.equal(matchSkill('統計検定 過去問 1時間', s.skills).id, b);
  assert.equal(matchSkill('統計の復習', s.skills).id, a);
  assert.equal(matchSkill('英語 30分', s.skills), null);
  assert.equal(matchSkill('', s.skills), null);
  const t = makeTask({ title: '統計', mode: 'stack', estimateMin: 30, skillId: a }, { now: NOW, config, idFn });
  assert.equal(t.skillId, a);
  const sprint = makeTask({ title: '統計', skillId: a }, { now: NOW, config, idFn });
  assert.ok(!sprint.skillId, '討伐には付けない');
});

test('skills: 表示用の書式', () => {
  assert.equal(fmtMin(0), '0分');
  assert.equal(fmtMin(45), '45分');
  assert.equal(fmtMin(60), '1時間');
  assert.equal(fmtMin(135), '2時間15分');
  assert.equal(relDay('2026-12-18', '2026-12-18'), '今日');
  assert.equal(relDay('2026-12-17', '2026-12-18'), '昨日');
  assert.equal(relDay('2026-12-15', '2026-12-18'), '3日前');
  assert.equal(relDay(null, '2026-12-18'), 'まだ');
  assert.deepEqual([0, 10, 20, 45, 90].map(heatLevel), [0, 1, 2, 3, 4]);
});

// ---------- F13 積み上がり ----------
test('F13: 前の日までの分に、その日の分が積み上がる（休んだ日は横ばい）', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  [done(a, '2026-12-14', 30), done(a, '2026-12-16', 20), done(b, '2026-12-16', 10), done(a, '2026-12-18', 60), done(null, '2026-12-17', 5),
    { ...done(a, '2026-12-18', 99), status: 'todo' }].forEach((t) => { s.tasks[t.id] = t; });
  const g = growthSeries(s, { days: 30, now: NOW, order: [b, a] });
  assert.equal(g.points.length, 7, '始めたばかりは7日分の幅');
  assert.deepEqual(g.ids, [b, a, null], '並びは order、その他は最後');
  assert.deepEqual(g.points.map((p) => p.total), [0, 0, 30, 30, 60, 65, 125]);
  assert.deepEqual(g.points.map((p) => p.add), [0, 0, 30, 0, 30, 5, 60]);
  assert.deepEqual(g.points.at(-1).parts, [{ id: b, cum: 10, add: 0 }, { id: a, cum: 110, add: 60 }, { id: null, cum: 5, add: 0 }]);
  const one = growthSeries(s, { skillId: a, now: NOW });
  assert.equal(one.points.at(-1).total, skillStats(s, a, { now: NOW, config }).totalMin, '全期間は累計と一致');
});

test('F13: 期間で区切ると期間の始まりから積む・長い期間はまとめる・記録なしは空', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  [done(a, '2026-08-01', 40), done(a, '2026-12-05', 25), done(a, '2026-12-04', 99), done(a, '2026-12-18', 15)].forEach((t) => { s.tasks[t.id] = t; });
  const two = growthSeries(s, { days: 14, now: NOW });
  assert.equal(two.points.length, 14);
  assert.equal(two.points[0].date, '2026-12-05');
  assert.equal(two.points.at(-1).total, 40);
  const all = growthSeries(s, { days: 0, now: NOW });
  assert.ok(all.bucketDays > 1 && all.points.length <= 45);
  assert.equal(all.points[0].start, '2026-08-01');
  assert.equal(all.points.at(-1).date, '2026-12-18');
  assert.equal(all.points.at(-1).total, 179);
  assert.equal(growthSeries(s, { skillId: b, now: NOW }).points.length, 0);
});

test('F13: 週ごと（月〜日）に、その週の時間とその週までの積算が出る', () => {
  const { s, ids: [a, b] } = withSkills('統計', '英語');
  [done(a, '2026-11-15', 40), done(a, '2026-11-16', 20), done(b, '2026-12-13', 30), done(a, '2026-12-14', 15), done(a, '2026-12-18', 60)].forEach((t) => { s.tasks[t.id] = t; });
  const w = weeklySeries(s, { now: NOW, order: [a, b] });
  assert.equal(w.points[0].start, '2026-11-09', '最初の記録（日曜）の週の月曜から');
  assert.equal(w.points.at(-1).start, '2026-12-14');
  assert.equal(w.points.at(-1).date, '2026-12-20');
  assert.deepEqual(w.points.map((p) => p.add), [40, 20, 0, 0, 30, 75]);
  assert.deepEqual(w.points.map((p) => p.total), [40, 60, 60, 60, 90, 165]);
  assert.equal(w.points.at(-1).add, weekSummary(s, NOW).totalMin, '今週の合計と一致');
  const one = weeklySeries(s, { skillId: b, now: NOW });
  assert.equal(one.points.length, 4, '始めたばかりは4週分の幅');
  assert.equal(one.points.at(-1).total, 30);
  assert.equal(weeklySeries(defaultState(), { now: NOW }).points.length, 0);
});
