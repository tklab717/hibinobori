// F05 夜のリザルト
// 仕様: docs/features/F05-result.md
// このフォルダは F05 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。

export function init({ store, bus, router, time, config, ui }) {
  // 仮の画面。実装時に置き換える。
  router.register('result', {
    title: '記録', icon: '★', order: 40,
    render(el) {
      el.innerHTML = `<div class="placeholder"><b>夜のリザルト</b>F05 で実装予定<br><small>docs/features/F05-result.md</small></div>`;
    },
  });
  // TODO(F05): 実装
}
