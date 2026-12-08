// F03 1日マップ：「今日」画面
// ・上：未配置のクエスト（トレイ）。タップして選ぶ → タイムラインの時刻をタップで配置。長押しでドラッグも可
// ・中：24時間タイムライン（起動時は今の時刻へスクロール）
// ・「クエスト」タブ：F01 の mountQuestPanel を埋め込む
import { mountQuestPanel } from '../quest/index.js';
import { buildTimeline, PX_PER_MIN } from './timeline.js';
import {
  ensureDay, syncTaskBlocks, placeTask, unplaceTask, unplacedTasks, addBlock, updateBlock, removeBlock,
  addStarterTemplates, hasBlockTemplates, nextFreeSlot, slotLine, minOfDate, toHM, toMin, span, snap,
  plannedMinutes, ADDABLE_TYPES, BLOCK_LABEL, BLOCK_ICON, DAY_MIN, freeSlots,
} from './logic.js';

const LONG_PRESS_MS = 280;
const DOT_SAY_GAP_MS = 15 * 60 * 1000;
const LENGTHS = [15, 30, 60, 90];
const WD = ['日', '月', '火', '水', '木', '金', '土'];
let lastDotSay = 0;
let pane = 'map'; // 画面を出入りしても、最後に見ていたタブを保つ

export function renderToday(el, ctx) {
  const { store, bus, time, config, ui } = ctx;
  const { h } = ui;
  const date = time.dateKey();

  // 開いたときに今日の予定を用意する（テンプレートの予定・置いたタスク）
  store.update((d) => { ensureDay(d, date); syncTaskBlocks(d, date, { config }); });

  const ux = { selected: null, dragging: false, scrolled: false };
  const root = h('section', { class: 'dm' });
  const head = h('div', { class: 'dm-head' });
  const seg = h('div', { class: 'dm-seg', role: 'tablist' });
  const mapPane = h('div', { class: 'dm-pane dm-map' });
  const questPane = h('div', { class: 'dm-pane dm-quest' });
  root.append(head, seg, mapPane, questPane);
  el.appendChild(root);

  const tray = h('div', { class: 'dm-tray' });
  const notice = h('div', { class: 'dm-notice' });
  const tlBox = h('div', { class: 'dm-tlbox' });
  mapPane.append(tray, notice, tlBox);
  let tl = null;
  let questOff = null;

  // ---------- 見出し ----------
  function renderHead(s) {
    const d = time.now();
    const all = Object.values(s.tasks).filter((t) => t.date === date && t.status !== 'skipped');
    const done = all.filter((t) => t.status === 'done').length;
    const placed = all.filter((t) => t.plannedStart).length;
    const slot = nextFreeSlot(s.days[date]?.blocks || [], minOfDate(d));
    head.innerHTML = '';
    head.append(
      h('div', { class: 'dm-date' }, h('b', { class: 'num' }, `${d.getMonth() + 1}/${d.getDate()}`), h('span', {}, `（${WD[d.getDay()]}）`)),
      h('div', { class: 'dm-stats' },
        stat('撃破', `${done}`, `/${all.length}`),
        stat('配置', `${placed}`, ''),
        stat('次の空き', slot ? toHM(slot.start) : '—', slot ? `${Math.min(slot.minutes, 999)}分` : '')),
    );
  }
  const stat = (label, big, small) => h('div', { class: 'dm-stat' }, h('span', { class: 'dm-stat-l' }, label), h('span', { class: 'dm-stat-v num' }, big, h('small', {}, small)));

  // ---------- タブ（マップ / クエスト） ----------
  function renderSeg(s) {
    const open = Object.values(s.tasks).filter((t) => t.date === date && (t.status === 'todo' || t.status === 'active')).length;
    seg.innerHTML = '';
    seg.append(
      h('button', { type: 'button', role: 'tab', class: 'dm-tab' + (pane === 'map' ? ' on' : ''), 'aria-selected': String(pane === 'map'), onclick: () => setPane('map') }, '🗺 1日マップ'),
      h('button', { type: 'button', role: 'tab', class: 'dm-tab' + (pane === 'quest' ? ' on' : ''), 'aria-selected': String(pane === 'quest'), onclick: () => setPane('quest') }, '✦ クエスト', open ? h('span', { class: 'dm-badge num' }, open) : null),
    );
  }
  function setPane(p) {
    pane = p;
    mapPane.hidden = p !== 'map';
    questPane.hidden = p !== 'quest';
    if (p === 'quest' && !questOff) questOff = mountQuestPanel(questPane, { date });
    if (p !== 'quest' && questOff) { questOff(); questOff = null; questPane.innerHTML = ''; }
    if (p === 'map') { ux.scrolled = false; drawMap(); } else window.scrollTo(0, 0);
    renderSeg(store.get());
  }

  // ---------- トレイ（未配置のクエスト） ----------
  function renderTray(s) {
    const list = unplacedTasks(s, date);
    tray.innerHTML = '';
    tray.classList.toggle('placing', !!ux.selected);
    if (ux.selected) {
      const t = s.tasks[ux.selected];
      tray.append(h('div', { class: 'dm-placing' },
        h('div', { class: 'dm-placing-txt' }, h('b', {}, t ? t.title : ''), h('span', {}, '置きたい時刻をタップ')),
        h('button', { type: 'button', class: 'dm-chip ghost', onclick: () => placeNext(ux.selected) }, '次の空きへ'),
        h('button', { type: 'button', class: 'dm-x', 'aria-label': 'やめる', onclick: () => select(null) }, '×')));
      return;
    }
    const row = h('div', { class: 'dm-chips' });
    if (!list.length) row.append(h('span', { class: 'dm-tray-empty' }, Object.values(s.tasks).some((t) => t.date === date && t.status === 'todo') ? '全部置けた！ 時間になったら出撃' : 'クエストを登録して時間に置こう'));
    list.forEach((t) => {
      const chip = h('button', { type: 'button', class: `dm-chip w-${t.weight}` + (t.kind === 'recovery' ? ' rec' : ''), 'data-task-id': t.id },
        h('span', { class: 'dm-chip-w' }, t.kind === 'recovery' ? '🔋' : t.weight), h('span', { class: 'dm-chip-t' }, t.title), h('small', { class: 'num' }, `${plannedMinutes(t, config)}分`));
      chip.addEventListener('click', () => { if (!ux.dragging && !ux.justDragged) select(t.id); });
      enableDrag(chip, t.id);
      row.append(chip);
    });
    row.append(h('button', { type: 'button', class: 'dm-chip add', onclick: () => setPane('quest') }, '＋ 登録'));
    tray.append(row);
  }

  function select(taskId) {
    ux.selected = taskId;
    if (taskId) ui.vibrate(10);
    renderTray(store.get());
    drawMap();
  }

  // ---------- お知らせ（決まった予定がまだない人へ） ----------
  function renderNotice(s) {
    notice.innerHTML = '';
    if (hasBlockTemplates(s)) return;
    notice.append(h('div', { class: 'dm-starter' },
      h('div', {}, h('b', {}, '決まった予定を入れよう'), h('span', { class: 'muted' }, '睡眠や食事を置くと、空き時間がひと目でわかる。毎日自動で入ります')),
      h('button', { type: 'button', class: 'btn btn-primary dm-starter-btn', onclick: () => {
        store.update((d) => { addStarterTemplates(d, date); });
        ui.toast('睡眠と食事を毎日の予定に入れました');
      } }, '定番を入れる')));
  }

  // ---------- タイムライン ----------
  function drawMap() {
    if (pane !== 'map' || ux.dragging) return;
    const s = store.get();
    renderTray(s);
    renderNotice(s);
    tl = buildTimeline(s, date, { mode: 'plan', now: time.now(), placing: !!ux.selected, selectedTaskId: ux.selected });
    tlBox.innerHTML = '';
    tlBox.appendChild(tl.root);
    tl.body.addEventListener('click', onTimelineTap);
    tl.body.querySelectorAll('.dm-blk.is-task.st-todo').forEach((n) => enableDrag(n, n.dataset.taskId));
    if (!ux.scrolled) {
      ux.scrolled = true;
      requestAnimationFrame(() => scrollToMin(minOfDate(time.now()) - 90));
    }
  }

  function scrollToMin(min) {
    if (!tl) return;
    const top = tl.body.getBoundingClientRect().top + window.scrollY + Math.max(0, min) * PX_PER_MIN;
    const offset = (document.querySelector('.app-header')?.offsetHeight || 52) + (tray.offsetHeight || 0) + 8;
    window.scrollTo({ top: Math.max(0, top - offset), behavior: 'auto' });
  }

  function onTimelineTap(e) {
    if (ux.dragging || ux.justDragged) return;
    const min = tl.minOfY(e.clientY);
    const blk = e.target.closest('.dm-blk');
    if (ux.selected) { doPlace(ux.selected, snap(min)); return; }
    if (blk?.dataset.adhoc) { openAdhocSheet(blk.dataset.taskId); return; }
    if (blk && !blk.classList.contains('dm-container')) { openBlockSheet(blk.dataset.blockId); return; }
    openEmptySheet(Math.floor(min / 15) * 15, blk?.dataset.blockId);
  }

  // ---------- 配置 ----------
  function doPlace(taskId, min, { quiet = false } = {}) {
    let res;
    try { store.update((d) => { res = placeTask(d, taskId, min, { config }); }); }
    catch (err) { ui.toast(err.message); return; }
    if (!res.ok) { ui.toast(`「${res.conflict.label}」と重なっていて、後ろにも入る空きがありません`); return; }
    ux.selected = null;
    ui.vibrate(15);
    if (!quiet) ui.toast(res.shifted ? `重なるので ${toHM(res.start)} に置きました` : `${toHM(res.start)} に配置`);
    bus.emit('task:updated', { task: res.task });
    drawMap();
  }

  function placeNext(taskId) {
    const s = store.get();
    const t = s.tasks[taskId];
    if (!t) return;
    const len = plannedMinutes(t, config);
    const from = Math.max(0, minOfDate(time.now()));
    const slot = freeSlots(s.days[date]?.blocks || [], { from: Math.ceil(from / 15) * 15, minLen: len, ignoreTaskId: taskId })[0];
    if (!slot) { ui.toast('今日はもう入る空きがありません'); return; }
    doPlace(taskId, Math.ceil(slot.start / 15) * 15);
  }

  // ---------- 長押しドラッグ（トレイのチップ・置いたタスク） ----------
  function enableDrag(node, taskId) {
    let timer = null, start = null, ghost = null, pointerId = null;
    const cancelTimer = () => { clearTimeout(timer); timer = null; };
    const preventScroll = (e) => { if (ux.dragging) e.preventDefault(); };

    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      pointerId = e.pointerId;
      cancelTimer();
      timer = setTimeout(() => begin(e), e.pointerType === 'mouse' ? 150 : LONG_PRESS_MS);
    });
    node.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!ux.dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
        if (e.pointerType === 'mouse' && timer) { cancelTimer(); begin(e); } else { cancelTimer(); start = null; }
      }
      if (ux.dragging) move(e);
    });
    const end = (e, cancelled) => {
      cancelTimer();
      if (!ux.dragging) { start = null; return; }
      e.preventDefault();
      ux.justDragged = true;
      setTimeout(() => { ux.justDragged = false; }, 60);
      node.classList.remove('dm-dragsrc');
      document.removeEventListener('touchmove', preventScroll);
      ghost?.remove(); ghost = null;
      const min = tl ? tl.minOfY(e.clientY) : null;
      const r = tl?.body.getBoundingClientRect();
      const inside = r && e.clientY >= r.top && e.clientY <= r.bottom;
      // click が続けて発火するので、少し待ってから解除
      setTimeout(() => { ux.dragging = false; if (cancelled || !inside) drawMap(); }, 0);
      start = null;
      if (!cancelled && inside) { ux.dragging = false; doPlace(taskId, snap(min)); }
    };
    node.addEventListener('pointerup', (e) => end(e, false));
    node.addEventListener('pointercancel', (e) => end(e, true));

    function begin(e) {
      if (!tl || pane !== 'map') return;
      const t = store.get().tasks[taskId];
      if (!t || t.status !== 'todo') return;
      ux.dragging = true;
      try { node.setPointerCapture(pointerId); } catch {}
      document.addEventListener('touchmove', preventScroll, { passive: false });
      ui.vibrate(20);
      const len = plannedMinutes(t, config);
      ghost = h('div', { class: 'dm-ghost' }, h('b', {}, t.title), h('span', { class: 'num dm-ghost-time' }, ''));
      ghost.style.height = `${Math.max(24, len * PX_PER_MIN)}px`;
      document.getElementById('overlay')?.appendChild(ghost);
      node.classList.add('dm-dragsrc');
      move(e);
    }
    function move(e) {
      if (!ghost || !tl) return;
      const min = snap(tl.minOfY(e.clientY));
      const r = tl.body.getBoundingClientRect();
      ghost.style.top = `${r.top + min * PX_PER_MIN}px`;
      ghost.style.left = `${r.left + 44}px`;
      ghost.style.width = `${r.width - 44 - 20}px`;
      ghost.querySelector('.dm-ghost-time').textContent = toHM(min);
      // 画面の端に来たら少しスクロール
      const vh = window.innerHeight;
      if (e.clientY < 140) window.scrollBy(0, -12);
      else if (e.clientY > vh - 110) window.scrollBy(0, 12);
    }
  }

  // ---------- シート（下から出る小さな画面） ----------
  let sheetEl = null;
  function openSheet(title, content) {
    closeSheet();
    const overlay = document.getElementById('overlay');
    sheetEl = h('div', { class: 'dm-sheet-wrap', onclick: (e) => { if (e.target === sheetEl) closeSheet(); } },
      h('div', { class: 'dm-sheet', role: 'dialog', 'aria-label': title },
        h('div', { class: 'dm-sheet-head' }, h('b', {}, title), h('button', { type: 'button', class: 'dm-x', 'aria-label': '閉じる', onclick: closeSheet }, '×')),
        content));
    overlay?.appendChild(sheetEl);
    requestAnimationFrame(() => sheetEl?.classList.add('in'));
  }
  function closeSheet() { sheetEl?.remove(); sheetEl = null; }

  // 空いているところをタップ：クエストを置く／予定を足す
  function openEmptySheet(min, containerId) {
    const s = store.get();
    const list = unplacedTasks(s, date);
    const form = { type: 'free', len: 30, repeat: false };
    const body = h('div', { class: 'dm-sheet-body' });
    const draw = () => {
      body.innerHTML = '';
      if (list.length) {
        body.append(h('div', { class: 'dm-sheet-sec' }, 'クエストを置く'),
          h('div', { class: 'dm-sheet-list' }, list.map((t) => h('button', { type: 'button', class: 'dm-pick', onclick: () => { closeSheet(); doPlace(t.id, min); } },
            h('span', { class: `dm-chip-w w-${t.weight}` }, t.kind === 'recovery' ? '🔋' : t.weight), h('span', { class: 'dm-pick-t' }, t.title), h('small', { class: 'num muted' }, `${plannedMinutes(t, config)}分`)))));
      }
      body.append(h('div', { class: 'dm-sheet-sec' }, '予定を足す'),
        h('div', { class: 'dm-types' }, ADDABLE_TYPES.map((tp) => h('button', { type: 'button', class: `dm-type t-${tp}` + (form.type === tp ? ' on' : ''), onclick: () => { form.type = tp; draw(); } }, `${BLOCK_ICON[tp]} ${BLOCK_LABEL[tp]}`))),
        h('div', { class: 'dm-lens' }, LENGTHS.map((n) => h('button', { type: 'button', class: 'dm-len num' + (form.len === n ? ' on' : ''), onclick: () => { form.len = n; draw(); } }, n >= 60 ? `${n / 60}時間`.replace('1.5時間', '1時間半') : `${n}分`))),
        h('label', { class: 'dm-repeat' }, h('input', { type: 'checkbox', checked: form.repeat || null, onchange: (e) => { form.repeat = e.target.checked; } }), '毎日くり返す'),
        h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: () => {
          const end = Math.min(DAY_MIN, min + form.len);
          store.update((d) => { addBlock(d, date, { type: form.type, start: toHM(min), end: toHM(end), repeat: form.repeat }); });
          closeSheet();
          ui.toast(form.type === 'free' ? '余白を置きました。何もしない時間も、計画どおり' : `${BLOCK_LABEL[form.type]}を置きました`);
        } }, `${toHM(min)} から置く`));
      if (containerId) body.append(h('button', { type: 'button', class: 'btn dm-wide', onclick: () => { closeSheet(); openBlockSheet(containerId); } }, 'この「仕事」の予定を編集'));
    };
    draw();
    openSheet(`${toHM(min)} の空き`, body);
  }

  // 予定・タスクのブロックをタップ
  function openBlockSheet(blockId) {
    const s = store.get();
    const b = s.days[date]?.blocks?.find((x) => x.id === blockId);
    if (!b) return;
    const body = h('div', { class: 'dm-sheet-body' });
    if (b.taskId) {
      const t = s.tasks[b.taskId];
      if (!t) return;
      const actual = (s.days[date]?.log || []).find((x) => x.taskId === t.id);
      body.append(h('p', { class: 'dm-sheet-meta num' }, `${b.start}–${b.end}`, h('span', { class: 'muted' }, ` ・ ${plannedMinutes(t, config)}分`)));
      if (t.status === 'done') {
        body.append(h('p', { class: 'dm-done' }, '✓ 撃破済み', actual?.end ? h('span', { class: 'muted num' }, `  実績 ${hmOf(actual.start)}–${hmOf(actual.end)}`) : null));
      } else if (t.status === 'active') {
        body.append(h('a', { class: 'btn btn-primary btn-big', href: '#/battle', onclick: closeSheet }, '⚔ 戦闘中の画面へ'));
      } else {
        body.append(
          h('a', { class: 'btn btn-primary btn-big', href: `#/battle?task=${encodeURIComponent(t.id)}`, onclick: closeSheet }, '⚔ 出撃'),
          h('div', { class: 'dm-row2' },
            h('button', { type: 'button', class: 'btn', onclick: () => { closeSheet(); select(t.id); } }, '時刻を変える'),
            h('button', { type: 'button', class: 'btn', onclick: () => {
              let task; store.update((d) => { task = unplaceTask(d, t.id, { config }); });
              closeSheet(); if (task) { ui.toast('マップから外しました'); bus.emit('task:updated', { task }); }
            } }, 'マップから外す')),
          h('p', { class: 'dm-hint muted' }, 'ヒント：長押ししてドラッグでも動かせます'));
      }
      openSheet(t.title, body);
      return;
    }
    const [s0, e0] = span(b);
    const st = h('input', { type: 'time', step: '300', value: b.start, class: 'dm-time num', 'aria-label': '開始' });
    const en = h('input', { type: 'time', step: '300', value: b.end === '24:00' ? '00:00' : b.end, class: 'dm-time num', 'aria-label': '終了' });
    const label = h('input', { type: 'text', value: b.label, maxlength: '20', class: 'dm-label-in', 'aria-label': '名前' });
    body.append(
      h('div', { class: 'dm-times' }, st, h('span', {}, '〜'), en, h('span', { class: 'muted num' }, `${Math.round(e0 - s0)}分`)),
      label,
      b.type === 'free' ? h('p', { class: 'dm-hint muted' }, '余白は「何もしないと決めた時間」。意図した時間として数えます') : null,
      h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: () => {
        if (!st.value || !en.value) return;
        store.update((d) => { updateBlock(d, date, b.id, { start: st.value, end: en.value === '00:00' ? '24:00' : en.value, label: label.value }); });
        closeSheet(); ui.toast('予定を変えました（今日だけ）');
      } }, '保存（今日だけ）'),
      h('div', { class: 'dm-row2' },
        h('button', { type: 'button', class: 'btn', onclick: () => { store.update((d) => { removeBlock(d, date, b.id); }); closeSheet(); ui.toast('今日の予定から消しました'); } }, '今日だけ消す'),
        b.templateId ? h('button', { type: 'button', class: 'btn', onclick: () => { store.update((d) => { removeBlock(d, date, b.id, { everyDay: true }); }); closeSheet(); ui.toast('毎日の予定からも外しました'); } }, '毎日の予定から外す') : null),
    );
    openSheet(`${BLOCK_ICON[b.type] || ''} ${b.label}`, body);
  }
  // マップに置かずにこなしたクエスト（撃破の印）をタップ
  function openAdhocSheet(taskId) {
    const s = store.get();
    const t = s.tasks[taskId];
    if (!t) return;
    const logs = (s.days[date]?.log || []).filter((x) => x.taskId === taskId);
    const body = h('div', { class: 'dm-sheet-body' });
    body.append(h('p', { class: 'dm-sheet-meta num' }, logs.map((x) => `${hmOf(x.start)}–${x.end ? hmOf(x.end) : '記録中'}`).join(' / ')));
    if (t.status === 'done') body.append(h('p', { class: 'dm-done' }, '✓ 撃破済み', h('span', { class: 'muted' }, '  マップに置かずにこなした分')));
    else if (t.status === 'active') body.append(h('a', { class: 'btn btn-primary btn-big', href: '#/battle', onclick: closeSheet }, '⚔ 戦闘中の画面へ'));
    else body.append(h('p', { class: 'dm-hint muted' }, '途中まで進めた記録です。続きは「クエスト」タブから再開できます'));
    openSheet(t.title, body);
  }
  const hmOf = (iso) => { const d = new Date(iso); return toHM(d.getHours() * 60 + d.getMinutes()); };

  // ---------- ドット：次の空き時間を教える ----------
  function dotHint() {
    if (Date.now() - lastDotSay < DOT_SAY_GAP_MS) return;
    const s = store.get();
    const slot = nextFreeSlot(s.days[date]?.blocks || [], minOfDate(time.now()), { minLen: 15 });
    if (!slot || slot.start >= DAY_MIN - 15) return;
    lastDotSay = Date.now();
    setTimeout(() => bus.emit('dot:say', { text: slotLine(slot), mood: 'normal' }), 1200);
  }

  // ---------- 描画と購読 ----------
  function renderAll(s = store.get()) {
    renderHead(s);
    renderSeg(s);
    if (pane === 'map') drawMap();
  }
  setPane(pane);
  renderAll();
  dotHint();
  const off = store.subscribe(() => { if (!ux.dragging) renderAll(); });
  const timer = setInterval(() => { if (!ux.dragging && !sheetEl) renderAll(); }, 60000);
  return () => {
    off(); clearInterval(timer); closeSheet();
    if (questOff) { questOff(); questOff = null; }
  };
}
