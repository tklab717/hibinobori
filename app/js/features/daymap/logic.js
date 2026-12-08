// F03 1日マップ：計算・データ操作（DOMを使わない純粋関数）
// store.update の下書き（draft）を受け取って書き換える関数と、読み取り専用の関数がある。
// 時刻は「0時からの分」（0〜1440）で計算し、保存は 'HH:MM'（終わりは '24:00' もあり）。
import { id as makeId } from '../../core/store.js';
import { dateKey, parseDateKey } from '../../core/time.js';

export const DAY_MIN = 1440;
export const SNAP_MIN = 15;          // 配置の刻み（分）
export const MIN_SLOT_MIN = 15;      // これより短いすき間は「空き」と呼ばない
export const CONTAINER_TYPES = ['work']; // 中にタスクを置ける予定（仕事の時間にタスクをこなす）
export const BLOCK_LABEL = {
  sleep: '睡眠', commute: '通勤', meal: '食事', work: '仕事',
  family: '家族', free: '余白', task: 'タスク', rest: '休憩',
};
export const BLOCK_ICON = {
  sleep: '🌙', commute: '🚃', meal: '🍙', work: '💼', family: '🏠', free: '◌', task: '⚔', rest: '☕',
};
// 予定として追加できる種類（タスクはクエストから置く）
export const ADDABLE_TYPES = ['free', 'work', 'family', 'meal', 'rest', 'commute', 'sleep'];
// 「定番の予定」：テンプレートが1つもない人向けのひな形
export const STARTER_TEMPLATES = [
  { title: '睡眠', blockType: 'sleep', start: '23:00', end: '06:30' },
  { title: '朝食', blockType: 'meal', start: '07:00', end: '07:30' },
  { title: '昼食', blockType: 'meal', start: '12:00', end: '13:00' },
  { title: '夕食', blockType: 'meal', start: '19:00', end: '19:45' },
];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const RECOVERY_BLOCK = { rest: 'rest', sleep: 'sleep', meal: 'meal' };

// ---------- 時刻 ----------
const pad = (n) => String(n).padStart(2, '0');
export function toMin(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}
export function toHM(min) {
  const m = Math.max(0, Math.min(DAY_MIN, Math.round(min)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export const snap = (min, step = SNAP_MIN) => Math.round(min / step) * step;
export const ceilTo = (min, step = SNAP_MIN) => Math.ceil(min / step) * step;
export const minOfDate = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

// ブロックの [開始, 終了]（分）
export function span(b) {
  const s = toMin(b.start);
  let e = toMin(b.end);
  if (e <= s) e = DAY_MIN;
  return [s, e];
}
const byStart = (a, b) => toMin(a.start) - toMin(b.start) || toMin(a.end) - toMin(b.end);

export function blockTypeOfTask(task) {
  return task.kind === 'recovery' ? (RECOVERY_BLOCK[task.recoveryKind] || 'rest') : 'task';
}
// 1日マップ上の長さ（見積り）
export function plannedMinutes(task, config) {
  return task.estimateMin || config.DEFAULT_ESTIMATE[task.weight] || 25;
}

// ---------- 決まった予定（テンプレート） ----------
// その日に置く予定を作る。日をまたぐ予定（23:00〜06:30）は、当日の夜と翌朝に分けて置く。
export function templateBlocksFor(templates, date, { idFn = makeId } = {}) {
  const wd = parseDateKey(date).getDay();
  const prevWd = (wd + 6) % 7;
  const out = [];
  for (const tpl of templates || []) {
    if (tpl.type !== 'block' || !tpl.start || !tpl.end) continue;
    const type = tpl.blockType || 'free';
    const days = tpl.days || ALL_DAYS;
    const s = toMin(tpl.start), e = toMin(tpl.end);
    const mk = (a, b) => ({ id: idFn('b'), type, start: toHM(a), end: toHM(b), label: tpl.title || BLOCK_LABEL[type], templateId: tpl.id });
    if (e > s) {
      if (days.includes(wd)) out.push(mk(s, e));
    } else {
      if (days.includes(wd)) out.push(mk(s, DAY_MIN));
      if (days.includes(prevWd) && e > 0) out.push(mk(0, e));
    }
  }
  return out.sort(byStart);
}

// その日の Day を用意する。blocks が未定義なら、テンプレートから予定を生成する
// （他の機能が days[date] を先に作っても、blocks を入れていなければここで生成される）
export function ensureDay(draft, date, opts = {}) {
  draft.days = draft.days || {};
  if (!draft.days[date]) draft.days[date] = { date, log: [], closed: false };
  const day = draft.days[date];
  if (!Array.isArray(day.log)) day.log = [];
  if (!Array.isArray(day.blocks)) day.blocks = templateBlocksFor(draft.templates, date, opts);
  return day;
}

// ---------- タスクのブロック ----------
// タスクの plannedStart を正として、その日の task ブロックを作り直す（何度呼んでも同じ結果）
export function syncTaskBlocks(draft, date, { config, idFn = makeId } = {}) {
  const planned = Object.values(draft.tasks || {})
    .filter((t) => t.date === date && t.plannedStart && t.status !== 'skipped');
  const day0 = draft.days?.[date];
  if (!planned.length && !(day0 && Array.isArray(day0.blocks) && day0.blocks.some((b) => b.taskId))) return;
  const day = ensureDay(draft, date, { idFn });
  const old = new Map(day.blocks.filter((b) => b.taskId).map((b) => [b.taskId, b]));
  const keep = day.blocks.filter((b) => !b.taskId);
  for (const t of planned) {
    const s = toMin(t.plannedStart);
    const e = Math.min(DAY_MIN, s + plannedMinutes(t, config));
    keep.push({ id: old.get(t.id)?.id || idFn('b'), type: blockTypeOfTask(t), start: toHM(s), end: toHM(Math.max(e, s + 1)), taskId: t.id, label: t.title });
  }
  day.blocks = keep.sort(byStart);
}

// タスクに関係する日（予定日と、ブロックが残っている日）をすべて同期する
export function syncTaskEverywhere(draft, taskId, opts = {}) {
  const dates = new Set();
  const t = draft.tasks?.[taskId];
  if (t?.date) dates.add(t.date);
  for (const [date, day] of Object.entries(draft.days || {})) {
    if ((day.blocks || []).some((b) => b.taskId === taskId)) dates.add(date);
  }
  dates.forEach((d) => syncTaskBlocks(draft, d, opts));
}

// ---------- 重なり・空き枠 ----------
// [s, e) と重なる予定を返す（仕事などの「入れ物」と、無視するタスクは除く）
export function findConflict(blocks, s, e, { ignoreTaskId, ignoreBlockId } = {}) {
  return (blocks || []).find((b) => {
    if (CONTAINER_TYPES.includes(b.type)) return false;
    if (ignoreTaskId && b.taskId === ignoreTaskId) return false;
    if (ignoreBlockId && b.id === ignoreBlockId) return false;
    const [bs, be] = span(b);
    return bs < e && s < be;
  }) || null;
}

// 埋まっている時間（重なりはまとめる）
export function occupied(blocks, { ignoreTaskId } = {}) {
  const iv = (blocks || [])
    .filter((b) => !CONTAINER_TYPES.includes(b.type) && !(ignoreTaskId && b.taskId === ignoreTaskId))
    .map(span)
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of iv) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

// 空き枠の一覧 [{ start, end }]（分）
export function freeSlots(blocks, { from = 0, to = DAY_MIN, minLen = MIN_SLOT_MIN, ignoreTaskId } = {}) {
  const out = [];
  let cur = from;
  for (const [s, e] of occupied(blocks, { ignoreTaskId })) {
    if (e <= cur) continue;
    if (s >= to) break;
    if (s - cur >= minLen) out.push({ start: cur, end: Math.min(s, to) });
    cur = Math.max(cur, e);
  }
  if (to - cur >= minLen) out.push({ start: cur, end: to });
  return out.filter((x) => x.end - x.start >= minLen);
}

// 今から先で、次に使える空き枠（開始は刻みに合わせて切り上げる）
export function nextFreeSlot(blocks, nowMin, { minLen = MIN_SLOT_MIN } = {}) {
  const from = ceilTo(nowMin, 5);
  for (const slot of freeSlots(blocks, { from, minLen })) {
    const start = Math.max(slot.start, ceilTo(slot.start, 5));
    if (slot.end - start >= minLen) return { start, end: slot.end, minutes: slot.end - start };
  }
  return null;
}

// at 以降で、長さ len が入る最初の開始時刻（刻みに合わせる）。なければ null
export function fitAfter(blocks, at, len, opts = {}) {
  const from = Math.max(0, snap(at));
  for (const slot of freeSlots(blocks, { from, minLen: Math.min(len, MIN_SLOT_MIN), ...opts })) {
    const s = ceilTo(slot.start);
    if (slot.end - s >= len) return s;
  }
  return null;
}

// 重なった予定を横に並べるための列（lane）を決める。入れ物（仕事）は対象外
// 戻り値：[{ block, lane, lanes }]
export function layoutLanes(blocks) {
  const items = (blocks || []).filter((b) => !CONTAINER_TYPES.includes(b.type))
    .map((b) => { const [s, e] = span(b); return { block: b, s, e, lane: 0, lanes: 1 }; })
    .sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const n = Math.max(1, ...cluster.map((x) => x.lane + 1));
    cluster.forEach((x) => { x.lanes = n; });
    cluster = [];
  };
  for (const it of items) {
    if (it.s >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((x) => x.e > it.s).map((x) => x.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    it.lane = lane;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  if (cluster.length) flush();
  return items.map(({ block, lane, lanes }) => ({ block, lane, lanes }));
}

// ---------- 配置 ----------
// タスクを時間枠に置く。重なったら次に入る空き枠へずらす（入らなければ ok:false）
export function placeTask(draft, taskId, startMin, { config, idFn = makeId, shift = true } = {}) {
  const t = draft.tasks?.[taskId];
  if (!t) throw new Error('タスクが見つかりません');
  if (t.status === 'done' || t.status === 'skipped') throw new Error('撃破済みのタスクは動かせません');
  const len = plannedMinutes(t, config);
  const day = ensureDay(draft, t.date, { idFn });
  let s = Math.max(0, Math.min(DAY_MIN - SNAP_MIN, snap(startMin)));
  let shifted = false;
  const conflict = findConflict(day.blocks, s, Math.min(DAY_MIN, s + len), { ignoreTaskId: taskId });
  if (conflict) {
    if (!shift) return { ok: false, conflict };
    const alt = fitAfter(day.blocks, s, len, { ignoreTaskId: taskId });
    if (alt == null) return { ok: false, conflict };
    s = alt; shifted = true;
  }
  t.plannedStart = toHM(s);
  t.planned = true;
  syncTaskEverywhere(draft, taskId, { config, idFn });
  return { ok: true, task: { ...t }, start: s, shifted, conflict };
}

// 1日マップから外す（戦闘中・撃破済みはそのまま）
export function unplaceTask(draft, taskId, opts = {}) {
  const t = draft.tasks?.[taskId];
  if (!t || t.status !== 'todo') return null;
  delete t.plannedStart;
  t.planned = false;
  syncTaskEverywhere(draft, taskId, opts);
  return { ...t };
}

// まだ置いていない、今日こなせるタスク
export function unplacedTasks(state, date) {
  return Object.values(state.tasks || {})
    .filter((t) => t.date === date && t.status === 'todo' && !t.plannedStart)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

// ---------- 予定（余白・仕事など）の追加・変更・削除 ----------
export function addBlock(draft, date, { type = 'free', start, end, label, repeat = false }, { idFn = makeId } = {}) {
  if (!BLOCK_LABEL[type] || type === 'task') throw new Error('予定の種類が不正です');
  const s = toMin(start);
  let e = toMin(end);
  const overnight = e <= s;
  const day = ensureDay(draft, date, { idFn });
  const block = { id: idFn('b'), type, start: toHM(s), end: toHM(overnight ? DAY_MIN : e), label: (label || '').trim() || BLOCK_LABEL[type] };
  if (repeat) {
    const tpl = { id: idFn('tpl'), type: 'block', title: block.label, blockType: type, start: toHM(s), end: toHM(e % DAY_MIN), days: [...ALL_DAYS] };
    draft.templates = draft.templates || [];
    draft.templates.push(tpl);
    block.templateId = tpl.id;
  }
  day.blocks.push(block);
  day.blocks.sort(byStart);
  return { ...block };
}

export function updateBlock(draft, date, blockId, { start, end, label }) {
  const b = draft.days?.[date]?.blocks?.find((x) => x.id === blockId);
  if (!b || b.taskId) return null;
  const s = start != null ? toMin(start) : toMin(b.start);
  let e = end != null ? toMin(end) : toMin(b.end);
  if (e <= s) e = DAY_MIN;
  b.start = toHM(s); b.end = toHM(e);
  if (label != null && label.trim()) b.label = label.trim();
  draft.days[date].blocks.sort(byStart);
  return { ...b };
}

// 予定を消す。everyDay=true ならテンプレートもやめ、この日以降に作られた分も消す
export function removeBlock(draft, date, blockId, { everyDay = false } = {}) {
  const day = draft.days?.[date];
  const b = day?.blocks?.find((x) => x.id === blockId);
  if (!b || b.taskId) return null;
  day.blocks = day.blocks.filter((x) => x.id !== blockId);
  if (everyDay && b.templateId) {
    draft.templates = (draft.templates || []).filter((x) => x.id !== b.templateId);
    for (const [d, dd] of Object.entries(draft.days || {})) {
      if (d >= date && Array.isArray(dd.blocks)) dd.blocks = dd.blocks.filter((x) => x.templateId !== b.templateId);
    }
  }
  return b;
}

// 定番の予定（睡眠・食事）をテンプレートに入れ、この日にも置く
export function addStarterTemplates(draft, date, { idFn = makeId } = {}) {
  const day = ensureDay(draft, date, { idFn }); // 先に日を用意（テンプレート追加後だと二重に置かれる）
  draft.templates = draft.templates || [];
  const added = STARTER_TEMPLATES.map((x) => ({ id: idFn('tpl'), type: 'block', title: x.title, blockType: x.blockType, start: x.start, end: x.end, days: [...ALL_DAYS] }));
  draft.templates.push(...added);
  day.blocks.push(...templateBlocksFor(added, date, { idFn }));
  day.blocks.sort(byStart);
  return added;
}

export const hasBlockTemplates = (state) => (state.templates || []).some((t) => t.type === 'block');

// ---------- 実績（自動記録） ----------
const logType = blockTypeOfTask;

// START：開始時刻の日に「記録中」（end: null）の実績を置く
export function logStart(draft, task, startISO, opts = {}) {
  const date = dateKey(new Date(startISO));
  const day = ensureDay(draft, date, opts);
  removeOpen(draft, task.id);
  day.log.push({ type: logType(task), start: startISO, end: null, taskId: task.id });
  day.log.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

function removeOpen(draft, taskId) {
  for (const day of Object.values(draft.days || {})) {
    if (Array.isArray(day.log)) day.log = day.log.filter((e) => !(e.taskId === taskId && !e.end));
  }
}

// 撃破：記録中の実績を閉じる。START を取り逃していたら task.startedAt から作る
export function logEnd(draft, task, endISO, opts = {}) {
  for (const day of Object.values(draft.days || {})) {
    const e = (day.log || []).find((x) => x.taskId === task.id && !x.end);
    if (e) { e.end = endISO; return e; }
  }
  const already = Object.values(draft.days || {}).some((d) => (d.log || []).some((x) => x.taskId === task.id && x.end));
  if (already || !task.startedAt) return null;
  const day = ensureDay(draft, dateKey(new Date(task.startedAt)), opts);
  const entry = { type: logType(task), start: task.startedAt, end: endISO, taskId: task.id };
  day.log.push(entry);
  day.log.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  return entry;
}

// 撤退：記録中の実績を取り消す
export function logCancel(draft, taskId) { removeOpen(draft, taskId); }

// その日の実績を分の区間に直す（記録中は now まで。日をまたぐ分は切る）
export function logIntervals(day, date, now) {
  const d0 = parseDateKey(date).getTime();
  const toDayMin = (iso) => (new Date(iso).getTime() - d0) / 60000;
  return (day?.log || []).map((e) => {
    const s = Math.max(0, toDayMin(e.start));
    const e2 = Math.min(DAY_MIN, toDayMin(e.end || now.toISOString()));
    return { entry: e, s, e: Math.max(e2, s), open: !e.end };
  }).filter((x) => x.e > x.s || x.open);
}

// マップに置かずにこなしたクエストの実績（予定の列に「撃破の印」として出す）
// 予定のブロックがあるタスクは、そのブロック自体に撃破済みを表示するので含めない
export function adhocTaskLogs(day, date, now) {
  const placed = new Set((day?.blocks || []).filter((b) => b.taskId).map((b) => b.taskId));
  return logIntervals(day, date, now).filter((iv) => iv.entry.taskId && !placed.has(iv.entry.taskId));
}

// そのタスクの撃破時刻（分）。実績がなければ null
export function doneMinOf(day, date, now, taskId) {
  const iv = logIntervals(day, date, now).filter((x) => x.entry.taskId === taskId && !x.open).pop();
  return iv ? iv.e : null;
}

// 「なんとなく過ぎた時間」：今までのうち、実績にも決まった予定にも入っていない時間
export function idleIntervals(day, date, now, { minLen = 10 } = {}) {
  const today = dateKey(now) === date;
  const isPast = date < dateKey(now);
  const limit = today ? minOfDate(now) : (isPast ? DAY_MIN : 0);
  if (limit <= 0) return [];
  const covered = [
    ...logIntervals(day, date, now).map((x) => [x.s, x.e]),
    ...(day?.blocks || []).filter((b) => !b.taskId).map(span),
  ].sort((a, b) => a[0] - b[0]);
  const out = [];
  let cur = 0;
  for (const [s, e] of covered) {
    if (s > cur && Math.min(s, limit) - cur >= minLen) out.push([cur, Math.min(s, limit)]);
    cur = Math.max(cur, e);
    if (cur >= limit) break;
  }
  if (limit - cur >= minLen) out.push([cur, limit]);
  return out;
}

// ---------- ドットのセリフ ----------
export function slotLine(slot) {
  if (!slot) return null;
  const h = Math.floor(slot.start / 60) % 24, m = slot.start % 60;
  const at = m ? `${h}時${m}分` : `${h}時`;
  const n = Math.min(slot.minutes, 180);
  const len = n >= 180 ? '3時間以上' : n >= 60 ? `${Math.floor(n / 60)}時間${n % 60 ? `${n % 60}分` : ''}` : `${n}分`;
  return `${at}に${len}空いてるよ`;
}
