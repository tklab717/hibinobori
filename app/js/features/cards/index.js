// F07 見どころカード・地図
// 仕様: docs/features/F07-cards.md
// このフォルダは F07 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// 購読：mountain:camp（キャンプ1〜4のカード）/ mountain:summit（山頂のカード）
// 手に入れたカードは週の記録（campsReached・summitedAt）と登頂記録から求める（保存データは増やさない）。
// 画面：#/zukan（山の図鑑）
import { campOfEvent, cardOf, zukanEntries, checkMountain } from './logic.js';
import { cardSheet, cardChip, renderZukan } from './ui.js';

// F06 の演出と重ならないように出す時刻（ms）
const CAMP_DELAY = 2400;     // キャンプ到着のトースト（1.4秒後）の後
const SUMMIT_DELAY = 8200;   // 登頂演出（1.7秒後から6秒）の後
const CHIP_MS = 9000;        // チップが自動で消えるまで

function loadCss() {
  if (document.querySelector('link[data-feature="cards"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./cards.css', import.meta.url).href;
  link.dataset.feature = 'cards';
  document.head.appendChild(link);
}

async function loadMountains() {
  try {
    const r = await fetch(new URL('../../../data/mountains.json', import.meta.url));
    const list = await r.json();
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.warn('[cards] 山データを読めませんでした', e);
    return [];
  }
}

export async function init({ store, bus, router, time, config, ui }) {
  const { h } = ui;
  loadCss();
  const mountains = await loadMountains();
  const mountainOf = (id) => mountains.find((m) => m.id === id);
  if (new URLSearchParams(location.search).has('debug')) {
    const errs = mountains.flatMap(checkMountain);
    if (errs.length) console.warn('[cards] 山データの点検', errs);
  }

  // ---------- カードを読む ----------
  function openCard(mountain, camp) {
    const overlay = document.getElementById('overlay');
    if (!overlay || !mountain) return;
    hideChip();
    overlay.querySelector('.cards-wrap')?.remove();
    ui.vibrate(15);
    overlay.appendChild(cardSheet({
      h, mountain, camp,
      onZukan: router.current() === 'zukan' ? null : () => router.go('zukan'),
    }));
  }

  // ---------- 入手の知らせ（チップ） ----------
  let chip = null;
  let chipTimer = null;
  let pending = 0;     // チップ表示中に重なって手に入れた枚数

  function hideChip() {
    clearTimeout(chipTimer);
    if (!chip) return;
    const el = chip;
    chip = null; pending = 0;
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }

  function announce(mountainId, camp) {
    const m = mountainOf(mountainId);
    const card = cardOf(m, camp);
    const overlay = document.getElementById('overlay');
    if (!m || !card || !overlay) return;
    pending = chip ? pending + 1 : 1;
    const next = cardChip({
      h, mountain: m, camp, count: pending,
      onRead: () => openCard(m, camp),
      onClose: hideChip,
    });
    if (chip) chip.replaceWith(next); else overlay.appendChild(next);
    chip = next;
    clearTimeout(chipTimer);
    chipTimer = setTimeout(hideChip, CHIP_MS);
    bus.emit('dot:say', { text: `${m.name}の見どころ「${card.title}」が開いたよ`, mood: 'guide' });
  }

  bus.on('mountain:camp', (p) => {
    const camp = campOfEvent('mountain:camp', p);
    if (camp) setTimeout(() => announce(p.mountainId, camp), CAMP_DELAY);
  });
  bus.on('mountain:summit', (p) => {
    setTimeout(() => announce(p.mountainId, campOfEvent('mountain:summit', p)), SUMMIT_DELAY);
  });

  // ---------- 画面 #/zukan ----------
  router.register('zukan', {
    title: '図鑑', icon: '❖', order: 35,
    render(el) {
      const draw = () => renderZukan(el, {
        h, summary: zukanEntries(store.get(), mountains), onOpen: openCard,
      });
      draw();
      let queued = false;
      return store.subscribe(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; draw(); });
      });
    },
  });

  // 開発用：コンソールから試せるようにする（例：hibinoboriCards.open('fuji', 5)）
  window.hibinoboriCards = {
    open: (id, camp = 1) => openCard(mountainOf(id), camp),
    announce,
  };
}
