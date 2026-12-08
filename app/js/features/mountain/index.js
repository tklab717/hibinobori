// F06 週の山
// 仕様: docs/features/F06-mountain.md
// このフォルダは F06 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。

export function init({ store, bus, router, time, config, ui }) {
  // 仮の画面。実装時に置き換える。
  router.register('mountain', {
    title: '山', icon: '▲', order: 30,
    render(el) {
      el.innerHTML = `<div class="placeholder"><b>週の山</b>F06 で実装予定<br><small>docs/features/F06-mountain.md</small></div>`;
    },
  });
  // TODO(F06): 実装
}
