// F01 クエスト登録
// 仕様: docs/features/F01-quest.md
// このフォルダは F01 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
import { generateFromTemplates } from './logic.js';
import { setContext, mountQuestPanel } from './ui.js';

export { mountQuestPanel };

function loadCss() {
  if (document.querySelector('link[data-feature="quest"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./quest.css', import.meta.url).href;
  link.dataset.feature = 'quest';
  document.head.appendChild(link);
}

export function init(ctx) {
  const { store, bus, router, time, config, ui } = ctx;
  setContext(ctx);
  loadCss();

  // 仮画面（F03 の「今日」画面に組み込まれたら削除する）
  router.register('quests', {
    title: 'クエスト', icon: '✦', order: 15,
    render: (el) => mountQuestPanel(el),
  });

  // 定期タスクの生成：起動時と、日付が変わってから戻ってきたとき
  let lastDate = null;
  function ensureToday() {
    const date = time.dateKey();
    if (date === lastDate) return;
    lastDate = date;
    let created = [];
    store.update((d) => { created = generateFromTemplates(d, date, { now: time.now(), config }); });
    created.forEach((task) => bus.emit('task:created', { task }));
  }
  bus.on('app:ready', ensureToday);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ensureToday(); });

  // レベルアップで上限が広がったら知らせる（画面は store の変化で描き直される）
  bus.on('level:up', ({ level }) => {
    if (config.dailyCap(level) > config.dailyCap(level - 1)) ui.toast(`1日の上限が ${config.dailyCap(level)} 件に広がった！`);
  });
}
