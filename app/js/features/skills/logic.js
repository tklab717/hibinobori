// F12 修行の項目：計算・データ操作（DOMを使わない純粋関数）
// 集計は保存せず、毎回タスク（mode:'stack' で撃破済み）から計算する。
import { id as makeId } from '../../core/store.js';
import { dateKey, parseDateKey, addDays, weekKey, weekStart } from '../../core/time.js';

const DAY = 86400000;

// ---------- 項目 ----------
export function skillList(state, { archived = false } = {}) {
  return Object.values(state.skills || {})
    .filter((s) => (archived ? !!s.archived : !s.archived))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

function nextOrder(state) {
  return Object.values(state.skills || {}).reduce((m, s) => Math.max(m, (s.order ?? 0) + 1), 0);
}

export function makeSkill(input, { state, now = new Date(), config, idFn = makeId } = {}) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('項目名が空です');
  const colors = config.SKILL_COLORS;
  const usedN = Object.keys(state?.skills || {}).length;
  const color = colors.includes(input.color) ? input.color : colors[usedN % colors.length];
  const def = Number(input.defaultMin);
  const goal = Number(input.weeklyGoalMin);
  const skill = {
    id: idFn('sk'),
    name: name.slice(0, 30),
    color,
    defaultMin: def > 0 ? Math.round(def) : config.SKILL_DEFAULT_MIN,
    order: state ? nextOrder(state) : 0,
    createdAt: now.toISOString(),
  };
  if (goal > 0) skill.weeklyGoalMin = Math.round(goal);
  return skill;
}

export function addSkill(draft, skill) {
  if (!draft.skills) draft.skills = {};
  draft.skills[skill.id] = skill;
  return skill;
}

const EDITABLE = ['name', 'color', 'defaultMin', 'weeklyGoalMin'];
export function updateSkill(draft, skillId, patch) {
  const s = draft.skills?.[skillId];
  if (!s) throw new Error('項目が見つかりません');
  for (const k of EDITABLE) {
    if (!(k in patch)) continue;
    if (k === 'name') {
      const n = String(patch.name || '').trim();
      if (!n) throw new Error('項目名が空です');
      s.name = n.slice(0, 30);
    } else if (k === 'weeklyGoalMin') {
      const g = Number(patch.weeklyGoalMin);
      if (g > 0) s.weeklyGoalMin = Math.round(g); else delete s.weeklyGoalMin;
    } else if (k === 'defaultMin') {
      const d = Number(patch.defaultMin);
      if (d > 0) s.defaultMin = Math.round(d);
    } else s[k] = patch[k];
  }
  return { ...s };
}

// 並べ替え：dir = -1（上へ）/ +1（下へ）。表示中（アーカイブ以外）の並びで入れ替える
export function moveSkill(draft, skillId, dir) {
  const list = skillList(draft);
  const i = list.findIndex((s) => s.id === skillId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((s, k) => { draft.skills[s.id].order = k; });
  return true;
}

export function archiveSkill(draft, skillId, archived = true) {
  const s = draft.skills?.[skillId];
  if (!s) return;
  if (archived) s.archived = true;
  else { delete s.archived; s.order = nextOrder(draft); }
}

// 削除は記録ゼロのときだけ（記録があるならアーカイブ）
export function deleteSkill(draft, skillId) {
  if (stackRecords(draft).some((r) => r.skillId === skillId)) throw new Error('記録がある項目は削除できません（アーカイブしてください）');
  delete draft.skills?.[skillId];
}

// ---------- 記録（撃破済みの修行タスク） ----------
export function stackRecords(state) {
  return Object.values(state.tasks || {})
    .filter((t) => t.mode === 'stack' && t.status === 'done' && t.stackedMin != null)
    .map((t) => ({ taskId: t.id, skillId: t.skillId || null, date: t.date, min: Math.max(0, t.stackedMin || 0), reached: !!t.inTime, doneAt: t.doneAt }))
    .sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)));
}

const sum = (rs) => rs.reduce((m, r) => m + r.min, 0);
const inWeek = (wk) => (r) => weekKey(parseDateKey(r.date)) === wk;

// 段位：累計（分）から
export function rankOf(totalMin, config) {
  const ranks = config.SKILL_RANKS;
  let index = 0;
  ranks.forEach((r, i) => { if (totalMin >= r.hours * 60) index = i; });
  const next = ranks[index + 1] || null;
  return {
    index, label: ranks[index].label,
    next: next ? next.label : null,
    toNextMin: next ? Math.max(0, next.hours * 60 - totalMin) : 0,
    ratio: next ? (totalMin - ranks[index].hours * 60) / ((next.hours - ranks[index].hours) * 60) : 1,
  };
}

// 今週のまとめ（全項目＋その他）
export function weekSummary(state, now = new Date()) {
  const recs = stackRecords(state);
  const wk = weekKey(now);
  const lastWk = weekKey(addDays(now, -7));
  const thisWeek = recs.filter(inWeek(wk));
  const by = new Map();
  thisWeek.forEach((r) => by.set(r.skillId, (by.get(r.skillId) || 0) + r.min));
  const known = new Set(Object.keys(state.skills || {}));
  const bySkill = [...by.entries()].filter(([id]) => id && known.has(id)).map(([skillId, min]) => ({ skillId, min }));
  const otherMin = [...by.entries()].filter(([id]) => !id || !known.has(id)).reduce((m, [, v]) => m + v, 0);
  return { totalMin: sum(thisWeek), lastWeekMin: sum(recs.filter(inWeek(lastWk))), bySkill, otherMin };
}

// 項目ごとの集計
export function skillStats(state, skillId, { now = new Date(), config } = {}) {
  const recs = stackRecords(state).filter((r) => r.skillId === skillId);
  const today = dateKey(now);
  const totalMin = sum(recs);
  const wk = weekKey(now);
  const weekMin = sum(recs.filter(inWeek(wk)));
  const lastWeekMin = sum(recs.filter(inWeek(weekKey(addDays(now, -7)))));
  const days = [...new Set(recs.map((r) => r.date))].sort();
  const firstDate = days[0] || null;
  const lastDate = days[days.length - 1] || null;
  const sinceDays = firstDate ? Math.round((parseDateKey(today) - parseDateKey(firstDate)) / DAY) + 1 : 0;
  const weeksSpan = Math.max(1, sinceDays / 7);
  const nW = config.SKILL_CHART_WEEKS;
  // 週ごと（古い→新しい）
  const ws = weekStart(now);
  const weekly = [];
  for (let i = nW - 1; i >= 0; i--) {
    const d = addDays(ws, -7 * i);
    const k = weekKey(d);
    weekly.push({ weekKey: k, start: dateKey(d), label: `${d.getMonth() + 1}/${d.getDate()}`, min: sum(recs.filter(inWeek(k))) });
  }
  // 日ごと（マス目）：直近 nW 週の月曜〜今週の日曜
  const daily = {};
  recs.forEach((r) => { daily[r.date] = (daily[r.date] || 0) + r.min; });
  const gridStart = dateKey(addDays(ws, -7 * (nW - 1)));
  return {
    totalMin, weekMin, lastWeekMin,
    firstDate, lastDate, sinceDays, activeDays: days.length,
    weeklyAvgMin: firstDate ? Math.round(totalMin / weeksSpan) : 0,
    count: recs.length,
    rank: rankOf(totalMin, config),
    weekly, daily, gridStart,
    recent: recs.slice(-config.SKILL_RECENT).reverse(),
  };
}

// ---------- 積み上がり（F13） ----------
const GROW_MIN_DAYS = 7;   // 始めたばかりでも最低この日数の幅で見せる
const GROW_MAX_COLS = 45;  // 柱がこれより多くなるときは数日ずつまとめる

const GROW_MIN_WEEKS = 4;  // 週ごとも、始めたばかりなら最低この週数の幅で見せる

// 積み上がりに使う記録（今日まで・0分は除く）。消えた項目・項目なしは id=null（その他）
function growRecords(state, skillId, today) {
  const known = state.skills || {};
  const recs = stackRecords(state)
    .filter((r) => r.date <= today && r.min > 0)
    .map((r) => ({ ...r, id: r.skillId && known[r.skillId] ? r.skillId : null }));
  return skillId ? recs.filter((r) => r.id === skillId) : recs;
}

// 期間の並び spans [{ start, date }]（古い→新しい）に沿って積み上げる
function accumulate(recs, spans, order) {
  const present = new Set(recs.map((r) => r.id));
  const ids = [...order.filter((i) => present.has(i)), ...[...present].filter((i) => i && !order.includes(i)), ...(present.has(null) ? [null] : [])];
  const cum = new Map(ids.map((i) => [i, 0]));
  const points = spans.map(({ start, date }) => {
    const mine = recs.filter((r) => r.date >= start && r.date <= date);
    const parts = ids.map((i) => {
      const add = sum(mine.filter((r) => r.id === i));
      cum.set(i, cum.get(i) + add);
      return { id: i, cum: cum.get(i), add };
    });
    return { start, date, add: sum(mine), total: parts.reduce((m, p) => m + p.cum, 0), parts };
  });
  return { points, ids };
}

// 日ごとの積み上がり。days=0 は全期間。期間の始まりを0として積む（全期間なら累計と一致）
// 戻り値 points: [{ start, date, total, add, parts: [{ id, cum, add }] }]（古い→今日。id=null は「その他」）
export function growthSeries(state, { skillId, days = 0, now = new Date(), order = [] } = {}) {
  const today = dateKey(now);
  let recs = growRecords(state, skillId, today);
  if (!recs.length) return { points: [], ids: [], bucketDays: 1 };

  const minStart = dateKey(addDays(now, -(GROW_MIN_DAYS - 1)));
  if (days) { const from = dateKey(addDays(now, -(days - 1))); recs = recs.filter((r) => r.date >= from); }
  const first = recs.reduce((m, r) => (r.date < m ? r.date : m), minStart);
  const nDays = Math.round((parseDateKey(today) - parseDateKey(first)) / DAY) + 1;
  const bucketDays = nDays > GROW_MAX_COLS ? Math.ceil(nDays / GROW_MAX_COLS) : 1;
  const nCols = Math.ceil(nDays / bucketDays);
  const spans = [];
  for (let c = 0; c < nCols; c++) { // 最後の柱が必ず今日で終わるようにそろえる
    const start = dateKey(addDays(now, -bucketDays * (nCols - c) + 1));
    spans.push({ start: start < first ? first : start, date: dateKey(addDays(now, -bucketDays * (nCols - 1 - c))) });
  }
  return { ...accumulate(recs, spans, order), bucketDays };
}

// 1週間（月〜日）ごとの積み上がり。add＝その週の時間、total＝その週までの累計（始めてから）
export function weeklySeries(state, { skillId, now = new Date(), order = [] } = {}) {
  const recs = growRecords(state, skillId, dateKey(now));
  if (!recs.length) return { points: [], ids: [], bucketDays: 7 };
  const thisWeek = weekStart(now);
  const firstWeek = weekStart(parseDateKey(recs.reduce((m, r) => (r.date < m ? r.date : m), recs[0].date)));
  const nWeeks = Math.max(GROW_MIN_WEEKS, Math.round((thisWeek - firstWeek) / (7 * DAY)) + 1);
  const spans = [];
  for (let i = nWeeks - 1; i >= 0; i--) {
    const d = addDays(thisWeek, -7 * i);
    spans.push({ start: dateKey(d), date: dateKey(addDays(d, 6)) });
  }
  return { ...accumulate(recs, spans, order), bucketDays: 7 };
}

// ---------- ワンタップ修行 ----------
// 今日の、その項目の未完了タスク（中断中を優先）。なければ null
export function findResumable(state, skillId, today) {
  const ts = Object.values(state.tasks || {})
    .filter((t) => t.skillId === skillId && t.date === today && t.status === 'todo' && t.mode === 'stack');
  return ts.find((t) => (t.pausedSec || 0) > 0) || ts[0] || null;
}

// 項目から今日の修行タスクを作る（F01 の makeTask と同じ形 ＋ skillId）
export function makeSkillTask(skill, { now = new Date(), config, idFn = makeId, date } = {}) {
  const est = skill.defaultMin > 0 ? skill.defaultMin : config.SKILL_DEFAULT_MIN;
  return {
    id: idFn('t'),
    title: skill.name,
    weight: config.stackWeight(est),
    kind: 'quest',
    date: date || dateKey(now),
    status: 'todo',
    planned: false,
    estimateMin: est,
    createdAt: now.toISOString(),
    mode: 'stack',
    targetMin: est,
    skillId: skill.id,
  };
}

// ---------- 表示 ----------
export function fmtMin(min) {
  const m = Math.max(0, Math.round(min || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}分`;
  return r ? `${h}時間${r}分` : `${h}時間`;
}

export function fmtHours(min) { // 累計の大きな数字（例 42.5）
  const h = (min || 0) / 60;
  return h >= 100 ? String(Math.round(h)) : (Math.round(h * 10) / 10).toFixed(1);
}

export function relDay(date, today) {
  if (!date) return 'まだ';
  const n = Math.round((parseDateKey(today) - parseDateKey(date)) / DAY);
  if (n <= 0) return '今日';
  if (n === 1) return '昨日';
  return `${n}日前`;
}

// マス目の濃さ（0〜4）
export function heatLevel(min) {
  if (!min) return 0;
  if (min < 15) return 1;
  if (min < 30) return 2;
  if (min < 60) return 3;
  return 4;
}
