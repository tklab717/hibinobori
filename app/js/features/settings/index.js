// F09 設定（音・振動・ドットのセリフ・データの書き出し／読み込み・アプリの更新）
// 仕様: docs/features/F09-release.md
// 画面：#/settings（下のタブには出さず、ヘッダー右の ⚙ から開く）
import { APP_VERSION, TOGGLES, toggleValue, buildExport, exportFileName, parseImport } from './logic.js';

function loadCss() {
  if (document.querySelector('link[data-feature="settings"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./settings.css', import.meta.url).href;
  link.dataset.feature = 'settings';
  document.head.appendChild(link);
}

export function init({ store, bus, router, ui }) {
  const { h } = ui;
  loadCss();

  // ヘッダー右端に歯車
  const slot = document.getElementById('header-slot');
  if (slot) slot.appendChild(h('a', { href: '#/settings', class: 'st-gear', 'aria-label': '設定' }, '⚙'));

  async function exportData() {
    const now = new Date();
    const json = JSON.stringify(buildExport(store.get(), now), null, 2);
    const name = exportFileName(now);
    const blob = new Blob([json], { type: 'application/json' });
    // iPhone は共有シート（「ファイルに保存」）が確実。使えなければダウンロード
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'ヒビノボリのデータ' });
        ui.toast('データを書き出しました');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;   // 共有をやめた
    }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    ui.toast('データを書き出しました');
  }

  async function updateApp() {
    ui.toast('最新版を確認しています…');
    // 新しい版のダウンロード（install）が終わってから開き直す。途中で開き直すと新旧のファイルが混ざる
    let waited = Promise.resolve();
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      const sw = reg?.installing || reg?.waiting;
      if (sw) {
        waited = new Promise((ok) => {
          if (sw.state === 'activated') return ok();
          sw.addEventListener('statechange', () => { if (sw.state === 'activated' || sw.state === 'redundant') ok(); });
        });
      }
    } catch {}
    await Promise.race([waited, new Promise((ok) => setTimeout(ok, 15000))]);
    location.reload();
  }

  router.register('settings', {
    title: '設定', icon: '⚙', order: 90, hidden: true,
    render(el) {
      const s = () => store.get().settings || {};

      const switches = TOGGLES.map((t) => {
        const sw = h('button', { class: 'st-switch', role: 'switch', 'aria-label': t.label, 'aria-checked': String(toggleValue(s(), t.key)) });
        sw.addEventListener('click', () => {
          const next = !toggleValue(s(), t.key);
          store.update((d) => { d.settings[t.key] = next; });
          sw.setAttribute('aria-checked', String(next));
          if (next && t.key === 'sound') ui.sound('defeat');
          if (next && t.key === 'haptics') ui.vibrate(30);
          bus.emit('settings:changed', { key: t.key, value: next });
        });
        return h('div', { class: 'st-row' },
          h('div', { class: 'st-row-text' }, h('div', { class: 'st-row-label' }, t.label), h('div', { class: 'st-row-note' }, t.note)),
          sw);
      });

      // 読み込み
      const confirmBox = h('div');
      const fileInput = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
      fileInput.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        fileInput.value = '';
        if (!f) return;
        const res = parseImport(await f.text());
        confirmBox.innerHTML = '';
        if (!res.ok) { confirmBox.appendChild(h('p', { class: 'st-error' }, res.error)); return; }
        const m = res.summary;
        const when = res.exportedAt ? new Date(res.exportedAt).toLocaleString('ja-JP') : '不明';
        confirmBox.appendChild(h('div', { class: 'card st-confirm' },
          h('b', {}, 'このデータで置き換えますか？'),
          h('ul', {},
            h('li', {}, `書き出した日時：${when}`),
            h('li', {}, `レベル ${m.level}（XP ${m.xp}）`),
            h('li', {}, `クエスト ${m.tasks} 件（撃破 ${m.defeated}）・記録 ${m.days} 日`),
            h('li', {}, `登頂した山 ${m.climbed} 座`)),
          h('p', { class: 'muted', style: { fontSize: 'var(--fs-s)', marginBottom: 'var(--sp-3)' } }, '今のデータは上書きされます。心配なら先に「書き出す」で保存しておくと安心です。'),
          h('div', { class: 'st-confirm-btns' },
            h('button', { class: 'btn', onclick: () => { confirmBox.innerHTML = ''; } }, 'やめる'),
            h('button', { class: 'btn btn-primary', onclick: () => {
              store.update(() => res.state);
              ui.toast('データを読み込みました');
              setTimeout(() => { location.hash = '#/today'; location.reload(); }, 700);
            } }, '置き換える'))));
      });

      el.appendChild(h('div', {},
        h('h1', { class: 'st-title' }, '設定'),
        h('div', { class: 'section-title' }, '音・表示'),
        h('div', { class: 'card st-list' }, switches),
        h('div', { class: 'section-title' }, 'データ'),
        h('div', { class: 'card' },
          h('p', { class: 'muted', style: { fontSize: 'var(--fs-s)', marginBottom: 'var(--sp-3)' } }, 'データはこの端末の中だけに保存されています。機種変更やバックアップには書き出したファイルを使ってください。'),
          h('div', { class: 'st-actions' },
            h('button', { class: 'btn', onclick: exportData }, '⬇ 書き出す（JSON）'),
            h('button', { class: 'btn', onclick: () => fileInput.click() }, '⬆ 読み込む'),
            fileInput),
          confirmBox),
        h('div', { class: 'section-title' }, 'アプリ'),
        h('div', { class: 'card st-actions' },
          h('button', { class: 'btn', onclick: updateApp }, '↻ 最新版に更新する')),
        h('div', { class: 'st-about', style: { marginTop: 'var(--sp-6)' } },
          h('img', { src: 'assets/icon.svg', alt: '', width: 48, height: 48 }),
          h('div', {}, `ヒビノボリ v${APP_VERSION}`),
          h('div', {}, '日々、登る。'))));
    },
  });
}
