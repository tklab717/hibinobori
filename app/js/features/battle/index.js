// F02 バトル
// 仕様: docs/features/F02-battle.md
// このフォルダは F02 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。

export function init({ store, bus, router, time, config, ui }) {
  // 仮の画面。実装時に置き換える。
  router.register('battle', {
    title: 'バトル', icon: '⚔', order: 20,
    render(el) {
      el.innerHTML = `<div class="placeholder"><b>バトル</b>F02 で実装予定<br><small>docs/features/F02-battle.md</small></div>`;
    },
  });
  // TODO(F02): 実装
}
