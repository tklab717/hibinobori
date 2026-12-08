// F03 1日マップ：タイムラインの描画
// F05（夜のリザルト）からは renderTimeline(el, { date, mode: 'compare' }) で使う。
//   mode 'compare' … 予定と実績を2列で並べる（読み取り専用）
//   mode 'plan'    … 予定が主役。右端に細い実績の帯（1日マップのメイン画面）
import {
  DAY_MIN, span, layoutLanes, logIntervals, idleIntervals, ensureDay, minOfDate,
  CONTAINER_TYPES, BLOCK_LABEL, BLOCK_ICON, toHM, adhocTaskLogs, doneMinOf,
} from './logic.js';

export const PX_PER_MIN = 1.4;   // 24時間 ≒ 2016px
const MIN_BLOCK_PX = 18;         // 短い予定でも文字が読める高さ

let ctx = null;
export function setContext(c) { ctx = c; }

const y = (min) => Math.round(min * PX_PER_MIN);

// el の中にタイムラインを描く。戻り値は解除関数（store の購読を止める）
export function renderTimeline(el, { date, mode = 'compare', state } = {}) {
  if (!ctx && !state) throw new Error('daymap: init 前に renderTimeline が呼ばれました');
  const draw = () => {
    const s = state || ctx.store.get();
    el.innerHTML = '';
    el.appendChild(buildTimeline(s, date || ctx.time.dateKey(), { mode, now: ctx ? ctx.time.now() : new Date() }).root);
  };
  draw();
  if (state) return () => {};
  const off = ctx.store.subscribe(draw);
  const timer = setInterval(draw, 60000);
  return () => { off(); clearInterval(timer); };
}

// タイムラインの DOM を作る（描画だけ。操作は呼び出し側が root にイベントを付ける）
// 戻り値：{ root, body, minOfY(clientY) }
export function buildTimeline(state, date, { mode = 'plan', now = new Date(), placing = false, selectedTaskId = null } = {}) {
  const day = state.days?.[date] || (() => { const d = { days: {}, templates: state.templates, tasks: state.tasks }; return ensureDay(d, date); })();
  const tasks = state.tasks || {};
  const isToday = dateOf(now) === date;
  const nowMin = minOfDate(now);

  const root = el('div', `dm-tl mode-${mode}` + (placing ? ' placing' : ''));
  if (mode === 'compare') {
    root.appendChild(el('div', 'dm-tl-head', [el('span', 'dm-h-plan', '予定'), el('span', 'dm-h-act', '実績')]));
  }
  const body = el('div', 'dm-tl-body');
  body.style.height = `${y(DAY_MIN)}px`;
  root.appendChild(body);

  // 時刻の目盛り
  const hours = el('div', 'dm-hours');
  for (let h = 0; h <= 24; h++) {
    const line = el('div', 'dm-hour' + (h % 6 === 0 ? ' major' : ''));
    line.style.top = `${y(h * 60)}px`;
    if (h < 24) line.appendChild(el('span', 'dm-hour-label num', `${h}`));
    hours.appendChild(line);
  }
  body.appendChild(hours);

  // 予定の列
  const plan = el('div', 'dm-col dm-plan');
  body.appendChild(plan);
  for (const b of day.blocks || []) {
    if (!CONTAINER_TYPES.includes(b.type)) continue;
    const [s, e] = span(b);
    const box = el('div', `dm-blk dm-container t-${b.type}`);
    box.dataset.blockId = b.id;
    place(box, s, e);
    box.appendChild(el('span', 'dm-blk-label', `${BLOCK_ICON[b.type] || ''} ${b.label}`));
    plan.appendChild(box);
  }
  // マップに置かずにこなしたクエストも、実際にやった時刻に「撃破の印」として予定の列へ出す（plan のみ）
  const adhoc = mode === 'plan' ? adhocTaskLogs(day, date, now).map((iv) => {
    const s0 = Math.floor(iv.s);
    return {
      id: `log:${iv.entry.taskId}:${s0}`, type: iv.entry.type, taskId: iv.entry.taskId, adhoc: iv,
      start: toHM(s0), end: toHM(Math.min(DAY_MIN, Math.max(Math.ceil(iv.e), s0 + 15))),
    };
  }) : [];
  for (const { block: b, lane, lanes } of layoutLanes([...(day.blocks || []), ...adhoc])) {
    const [s, e] = span(b);
    const t = b.taskId ? tasks[b.taskId] : null;
    const iv = b.adhoc || null;
    // 置かずにこなした分：記録中＝戦闘中／撃破済みのタスク＝撃破／それ以外（中断で区切った分）＝中断
    const status = iv ? (iv.open ? 'active' : t?.status === 'done' ? 'done' : 'paused') : t?.status;
    const st = t ? ` st-${status}` : '';
    const box = el('div', `dm-blk t-${b.type}${b.taskId ? ' is-task' : ''}${iv ? ' is-adhoc' : ''}${st}` + (selectedTaskId && b.taskId === selectedTaskId ? ' sel' : ''));
    box.dataset.blockId = b.id;
    if (b.taskId) box.dataset.taskId = b.taskId;
    if (iv) box.dataset.adhoc = '1';
    place(box, s, e);
    const inset = 6; // 入れ物（仕事）の上に乗るときの左右の余白
    box.style.left = `calc(${(lane / lanes) * 100}% + ${lane ? 2 : 0}px)`;
    box.style.width = `calc(${100 / lanes}% - ${lanes > 1 ? 2 : 0}px)`;
    if (insideContainer(day.blocks, s, e)) { box.style.left = `calc(${(lane / lanes) * 100}% + ${inset}px)`; box.style.width = `calc(${100 / lanes}% - ${inset * 2}px)`; }
    const short = y(e - s) < 34;
    const title = t ? t.title : (b.label || BLOCK_LABEL[b.type] || '');
    const icon = t ? (status === 'done' ? '✓' : status === 'active' ? '⚔' : status === 'paused' ? '⏸' : (b.type === 'task' ? t.weight : BLOCK_ICON[b.type])) : (BLOCK_ICON[b.type] || '');
    // 撃破済み・記録中は「いつやったか」を出す（予定の時刻より実績が大事）
    let when = `${b.start}–${b.end}`;
    let tag = null;
    if (t && status === 'done') {
      const dm = iv ? iv.e : doneMinOf(day, date, now, t.id);
      if (iv) when = `${toHM(iv.s)}–${toHM(iv.e)} 撃破`;
      else if (dm != null) when = `撃破 ${toHM(dm)}`;
      else when = '撃破';
      tag = dm != null ? toHM(dm) : '撃破';
    } else if (t && status === 'paused') {
      when = `${toHM(iv.s)}–${toHM(iv.e)} 中断`;
      tag = '中断';
    } else if (t && status === 'active') {
      when = iv ? `${toHM(iv.s)}– 戦闘中` : '戦闘中';
      tag = '戦闘中';
    }
    box.classList.toggle('short', short);
    box.append(el('span', 'dm-blk-icon', icon), el('span', 'dm-blk-label', title));
    if (!short) box.append(el('span', 'dm-blk-time num', when));
    else if (tag) box.append(el('span', 'dm-blk-tag num', tag));
    box.setAttribute('aria-label', `${title} ${when}`);
    plan.appendChild(box);
  }

  // 実績の列（compare：右半分 / plan：右端の細い帯）
  const act = el('div', 'dm-col dm-act');
  body.appendChild(act);
  for (const [s, e] of idleIntervals(day, date, now)) {
    const g = el('div', 'dm-idle');
    place(g, s, e, 4);
    if (mode === 'compare' && y(e - s) >= 22) g.appendChild(el('span', 'dm-idle-label', 'なんとなく'));
    act.appendChild(g);
  }
  for (const iv of logIntervals(day, date, now)) {
    const t = iv.entry.taskId ? tasks[iv.entry.taskId] : null;
    const bar = el('div', `dm-log t-${iv.entry.type}` + (iv.open ? ' open' : ''));
    place(bar, iv.s, Math.max(iv.e, iv.s + 1), mode === 'compare' ? MIN_BLOCK_PX : 4);
    if (mode === 'compare') {
      bar.append(el('span', 'dm-blk-label', t ? t.title : BLOCK_LABEL[iv.entry.type]));
      if (y(iv.e - iv.s) >= 34) bar.append(el('span', 'dm-blk-time num', `${toHM(iv.s)}–${iv.open ? '記録中' : toHM(iv.e)}`));
    }
    bar.title = `${t ? t.title : BLOCK_LABEL[iv.entry.type]} ${toHM(iv.s)}–${iv.open ? '記録中' : toHM(iv.e)}`;
    act.appendChild(bar);
  }

  // 今の時刻の線
  if (isToday) {
    const line = el('div', 'dm-now');
    line.style.top = `${y(nowMin)}px`;
    line.appendChild(el('span', 'dm-now-label num', toHM(Math.floor(nowMin))));
    body.appendChild(line);
  }

  const minOfY = (clientY) => {
    const r = body.getBoundingClientRect();
    return Math.max(0, Math.min(DAY_MIN, (clientY - r.top) / PX_PER_MIN));
  };
  return { root, body, minOfY, yOf: y };
}

function insideContainer(blocks, s, e) {
  return (blocks || []).some((b) => CONTAINER_TYPES.includes(b.type) && (() => { const [cs, ce] = span(b); return cs <= s && e <= ce; })());
}

function place(node, s, e, minPx = MIN_BLOCK_PX) {
  node.style.top = `${y(s)}px`;
  node.style.height = `${Math.max(minPx, y(e - s) - 1)}px`;
}

function dateOf(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function el(tag, cls, kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (kids != null) [].concat(kids).forEach((k) => { if (k != null) n.append(k instanceof Node ? k : document.createTextNode(String(k))); });
  return n;
}
