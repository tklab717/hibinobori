// F03 1日マップ
// 仕様: docs/features/F03-daymap.md
// このフォルダは F03 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// F05 などからは  import { renderTimeline } from '../daymap/timeline.js'
//   renderTimeline(el, { date, mode: 'compare' })  … 予定と実績の2列（解除関数を返す）
import { ensureDay, syncTaskBlocks, syncTaskEverywhere, logStart, logEnd, logCancel } from './logic.js';
import { setContext as setTimelineContext } from './timeline.js';
import { renderToday } from './ui.js';

function loadCss() {
  if (document.querySelector('link[data-feature="daymap"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./daymap.css', import.meta.url).href;
  link.dataset.feature = 'daymap';
  document.head.appendChild(link);
}

export function init(ctx) {
  const { store, bus, router, time, config } = ctx;
  setTimelineContext(ctx);
  loadCss();

  // ---------- 予定ブロックの同期（クエストの追加・変更・削除） ----------
  const syncTask = (taskId) => store.update((d) => { syncTaskEverywhere(d, taskId, { config }); });
  bus.on('task:created', ({ task }) => { if (task?.plannedStart) syncTask(task.id); });
  bus.on('task:updated', ({ task }) => { if (task) syncTask(task.id); });
  bus.on('task:deleted', ({ taskId }) => { if (taskId) syncTask(taskId); });

  // ---------- 実績の自動記録 ----------
  bus.on('task:started', ({ task }) => {
    if (!task) return;
    store.update((d) => { logStart(d, task, task.startedAt || time.now().toISOString()); });
  });
  bus.on('task:defeated', ({ task }) => {
    if (!task) return;
    store.update((d) => { logEnd(d, task, task.doneAt || time.now().toISOString()); });
  });
  // 中断：そこまでの実績は残して区切る（再開すると task:started で新しい区間が始まる）
  bus.on('task:paused', ({ task, pausedAt }) => {
    if (!task) return;
    store.update((d) => { logEnd(d, task, pausedAt || time.now().toISOString()); });
  });
  bus.on('task:retreated', ({ task }) => {
    if (!task) return;
    store.update((d) => { logCancel(d, task.id); });
  });
  // F04：回復クエストの完了（撃破イベントを取り逃していても実績に残す）
  bus.on('recovery:done', ({ task }) => {
    if (!task || !task.startedAt) return;
    store.update((d) => { logEnd(d, task, task.doneAt || time.now().toISOString()); });
  });

  // 起動時・日付が変わって戻ってきたとき：今日の予定を用意
  const prepareToday = () => {
    const date = time.dateKey();
    store.update((d) => { ensureDay(d, date); syncTaskBlocks(d, date, { config }); });
  };
  bus.on('app:ready', prepareToday);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') prepareToday(); });

  router.register('today', {
    title: '今日', icon: '☀', order: 10,
    render: (el) => renderToday(el, ctx),
  });
}
