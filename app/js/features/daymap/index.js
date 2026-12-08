// F03 1日マップ
// 仕様: docs/features/F03-daymap.md
// このフォルダは F03 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。

export function init({ store, bus, router, time, config, ui }) {
  // 仮の画面。実装時に置き換える。
  router.register('today', {
    title: '今日', icon: '☀', order: 10,
    render(el) {
      el.innerHTML = `<div class="placeholder"><b>1日マップ</b>F03 で実装予定<br><small>docs/features/F03-daymap.md</small></div>`;
    },
  });
  // TODO(F03): 実装
}
