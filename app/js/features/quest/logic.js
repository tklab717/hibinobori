// F01 クエスト登録：計算・データ操作（DOMを使わない純粋関数）
// store.update の下書き（draft）を受け取って書き換える関数と、読み取り専用の関数がある。
import { id as makeId } from '../../core/store.js';
import { dateKey, parseDateKey, addDays } from '../../core/time.js';

export const RECOVERY_KINDS = ['rest', 'sleep', 'meal'];
export const RECOVERY_LABEL = { rest: '休憩', sleep: '睡眠', meal: '食事' };
export const WEEKDAY_LABEL = ['日', '月', '火', '水', '木', '金', '土'];

const STATUS_ORDER = { active: 0, todo: 1, done: 2, skipped: 3 };

// 新しいタスクを作る（保存はしない）
export function makeTask(input, { now = new Date(), config, idFn = makeId } = {}) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('タイトルが空です');
  const weight = config.WEIGHTS.includes(input.weight) ? input.weight : 'M';
  const kind = input.kind === 'recovery' ? 'recovery' : 'quest';
  const stack = kind === 'quest' && input.mode === 'stack';
  let est = Number(input.estimateMin);
  if (stack && !(est > 0)) est = config.STACK_DEFAULT_MIN;
  const task = {
    id: idFn('t'),
    title,
    weight: stack ? config.stackWeight(est) : weight,
    kind,
    date: input.date || dateKey(now),
    status: 'todo',
    planned: false,
    estimateMin: est > 0 ? Math.round(est) : config.DEFAULT_ESTIMATE[weight],
    createdAt: now.toISOString(),
  };
  if (kind === 'recovery') task.recoveryKind = RECOVERY_KINDS.includes(input.recoveryKind) ? input.recoveryKind : 'rest';
  if (stack) { task.mode = 'stack'; task.targetMin = task.estimateMin; }
  if (stack && input.skillId) task.skillId = String(input.skillId); // F12 修行の項目
  if (input.templateId) task.templateId = input.templateId;
  return task;
}

// F10：修行型（時間を積み上げる）か
export const isStack = (task) => task?.mode === 'stack';

// F10：タイトルから修行型を提案する。{ targetMin, reason: 'time' | 'keyword' } か null
// 30分以上の時間表記（1時間・90分・1.5h・1時間半・1時間30分）→ いちばん近い目標。言葉（勉強・練習など）→ 既定の目標
export function suggestStack(title, config) {
  const s = String(title || '').normalize('NFKC').toLowerCase();
  if (!s.trim()) return null;
  const num = '(\\d+(?:\\.\\d+)?)';
  let min = null;
  let m;
  if ((m = s.match(new RegExp(`${num}\\s*時間\\s*(\\d+)\\s*分`)))) min = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = s.match(new RegExp(`${num}\\s*時間\\s*半`)))) min = Number(m[1]) * 60 + 30;
  else if ((m = s.match(new RegExp(`${num}\\s*(?:時間|hours?|hrs?|h)(?![a-z])`)))) min = Number(m[1]) * 60;
  else if ((m = s.match(new RegExp(`${num}\\s*(?:分|minutes?|mins?|m)(?![a-z])`)))) min = Number(m[1]);
  if (min != null) {
    if (min < config.STACK_SUGGEST_MIN) return null; // 短い時間は討伐の目標タイムに任せる
    return { targetMin: nearestStackChoice(min, config), reason: 'time' };
  }
  if (config.STACK_KEYWORDS.some((k) => s.includes(k.toLowerCase()))) {
    return { targetMin: config.STACK_KEYWORD_DEFAULT_MIN, reason: 'keyword' };
  }
  return null;
}

// いちばん近い目標の候補（同じ近さなら長い方）
export function nearestStackChoice(min, config) {
  let best = config.STACK_CHOICES[0];
  for (const c of config.STACK_CHOICES) {
    if (Math.abs(c - min) <= Math.abs(best - min)) best = c;
  }
  return best;
}

// その日のタスク（skipped は除く）を表示順に並べる
export function tasksOfDate(state, date) {
  return Object.values(state.tasks || {})
    .filter((t) => t.date === date && t.status !== 'skipped')
    .sort((a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
      || (a.plannedStart || '99:99').localeCompare(b.plannedStart || '99:99')
      || String(a.createdAt).localeCompare(String(b.createdAt)));
}

// 上限に数える件数：その日のクエスト（回復クエストと、F12 修行の項目からのワンタップ修行は数えない）
export function capCount(state, date) {
  return tasksOfDate(state, date).filter((t) => t.kind !== 'recovery' && !t.skillId).length;
}

// F12：タイトルに含まれる修行の項目（アーカイブ以外・名前が長いものを優先）。なければ null
export function matchSkill(title, skills) {
  const s = String(title || '').normalize('NFKC').toLowerCase();
  if (!s.trim()) return null;
  const list = Object.values(skills || {}).filter((k) => !k.archived && k.name)
    .sort((a, b) => b.name.length - a.name.length);
  return list.find((k) => s.includes(String(k.name).normalize('NFKC').toLowerCase())) || null;
}

export function capInfo(state, date, config) {
  const cap = config.dailyCap(state.player?.level || 1);
  const count = capCount(state, date);
  return { cap, count, full: count >= cap };
}

// 次の1件を追加すると上限を超えるか（回復クエストは対象外）
export function needsCapConfirm(state, date, kind, config) {
  return kind !== 'recovery' && capInfo(state, date, config).full;
}

export function addTask(draft, task) {
  draft.tasks[task.id] = task;
  return task;
}

// 編集してよい項目だけ反映する
const EDITABLE = ['title', 'weight', 'estimateMin', 'kind', 'recoveryKind', 'mode'];
export function updateTask(draft, taskId, patch, config) {
  const t = draft.tasks[taskId];
  if (!t) return null;
  for (const k of EDITABLE) {
    if (!(k in patch)) continue;
    if (k === 'title') { const v = String(patch.title).trim(); if (v) t.title = v; }
    else if (k === 'weight') { if (config.WEIGHTS.includes(patch.weight)) t.weight = patch.weight; }
    else if (k === 'estimateMin') { const v = Number(patch.estimateMin); t.estimateMin = v > 0 ? Math.round(v) : config.DEFAULT_ESTIMATE[t.weight]; }
    else if (k === 'kind') { t.kind = patch.kind === 'recovery' ? 'recovery' : 'quest'; }
    else if (k === 'recoveryKind') { if (RECOVERY_KINDS.includes(patch.recoveryKind)) t.recoveryKind = patch.recoveryKind; }
    else if (k === 'mode') {
      if (patch.mode === 'stack') {
        if (t.mode !== 'stack' && !('estimateMin' in patch)) t.estimateMin = nearestStackChoice(t.estimateMin || 0, config);
        t.mode = 'stack';
      } else delete t.mode;
    }
  }
  if (t.kind === 'recovery' && !t.recoveryKind) t.recoveryKind = 'rest';
  if (t.kind === 'quest') delete t.recoveryKind;
  if (t.kind === 'recovery') delete t.mode;   // 回復クエストは修行型にしない
  if (t.mode === 'stack' && t.status !== 'done') {
    // 修行の重さは目標から（撃破時に積んだ時間で決め直す）。未着手なら START 時の目標もそろえる
    t.weight = config.stackWeight(t.estimateMin);
    if (t.status === 'todo' && !t.pausedSec) t.targetMin = t.estimateMin;
  } else if (!t.mode && t.status === 'todo' && !t.pausedSec && 'mode' in patch) delete t.targetMin;
  return t;
}

// 削除。定期タスクから生まれたものは消さずに skipped にする（同じ日に再生成させないため）
export function deleteTask(draft, taskId) {
  const t = draft.tasks[taskId];
  if (!t) return { removed: false };
  if (t.templateId) { t.status = 'skipped'; return { removed: true, skipped: t }; }
  delete draft.tasks[taskId];
  return { removed: true };
}

// 翌日へ回す。定期タスクの分は元を skipped にし、翌日に通常タスクとして複製する
export function postponeTask(draft, taskId, { now = new Date(), idFn = makeId } = {}) {
  const t = draft.tasks[taskId];
  if (!t || t.status === 'done') return null;
  const next = dateKey(addDays(parseDateKey(t.date), 1));
  const reset = { status: 'todo', planned: false };
  if (t.templateId) {
    t.status = 'skipped';
    const copy = { ...t, ...reset, id: idFn('t'), date: next, createdAt: now.toISOString() };
    delete copy.templateId; delete copy.plannedStart; delete copy.startedAt; delete copy.targetMin;
    draft.tasks[copy.id] = copy;
    return { moved: copy, skipped: t };
  }
  Object.assign(t, reset, { date: next });
  delete t.plannedStart; delete t.startedAt; delete t.targetMin;
  return { moved: t };
}

// 定期タスクのテンプレートから、その日の分を生成する（何回呼んでも重複しない）
export function generateFromTemplates(draft, date, { now = new Date(), config, idFn = makeId } = {}) {
  const wd = parseDateKey(date).getDay();
  const created = [];
  for (const tpl of draft.templates || []) {
    if (tpl.type !== 'task' || !Array.isArray(tpl.days) || !tpl.days.includes(wd)) continue;
    const exists = Object.values(draft.tasks).some((t) => t.templateId === tpl.id && t.date === date);
    if (exists) continue;
    const task = makeTask({
      title: tpl.title, weight: tpl.weight || 'S', date, templateId: tpl.id,
      estimateMin: tpl.estimateMin, kind: tpl.kind, recoveryKind: tpl.recoveryKind, mode: tpl.mode,
    }, { now, config, idFn });
    draft.tasks[task.id] = task;
    created.push(task);
  }
  return created;
}

// タスクをくり返し（曜日指定）にする／やめる。days が空ならテンプレートを外す
export function setRepeat(draft, taskId, days, { idFn = makeId } = {}) {
  const t = draft.tasks[taskId];
  if (!t) return null;
  const clean = [...new Set((days || []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  const tpl = t.templateId && draft.templates.find((x) => x.id === t.templateId);
  if (!clean.length) {
    if (tpl) draft.templates = draft.templates.filter((x) => x.id !== tpl.id);
    // 同じテンプレートを参照していた他の日のタスクは、普通のタスクとして残す
    Object.values(draft.tasks).forEach((x) => { if (x.templateId === t.templateId) delete x.templateId; });
    return null;
  }
  const fields = { title: t.title, weight: t.weight, estimateMin: t.estimateMin, days: clean };
  if (t.kind === 'recovery') Object.assign(fields, { kind: 'recovery', recoveryKind: t.recoveryKind });
  if (t.mode === 'stack') fields.mode = 'stack';
  if (tpl) { Object.assign(tpl, fields); if (t.mode !== 'stack') delete tpl.mode; return tpl; }
  const created = { id: idFn('tpl'), type: 'task', ...fields };
  draft.templates.push(created);
  t.templateId = created.id;
  return created;
}

export function deleteTemplate(draft, tplId) {
  draft.templates = draft.templates.filter((x) => x.id !== tplId);
  // 未着手の未来分は残し、参照だけ外す（今日以降に再生成されない）
  Object.values(draft.tasks).forEach((x) => { if (x.templateId === tplId) delete x.templateId; });
}

export function repeatLabel(days) {
  const d = [...(days || [])].sort().join(',');
  if (d === '0,1,2,3,4,5,6') return '毎日';
  if (d === '1,2,3,4,5') return '平日';
  if (d === '0,6') return '週末';
  return (days || []).slice().sort().map((x) => WEEKDAY_LABEL[x]).join('・');
}
