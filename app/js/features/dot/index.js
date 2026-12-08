// F08 相棒キャラ「ドット」
// 仕様: docs/features/F08-dot.md
// このフォルダは F08 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// ほかの機能からドットに話させたいとき： bus.emit('dot:say', { text: '…', mood: 'joy' })
// mood: normal / ready / joy / tense / sweat / sleep / guide / tired
import {
  EVENTS, TRANSIENT, MOOD_HOLD_MS, reactionFor, pickLine, linesEnabled, cooledDown, createSpeaker,
} from './logic.js';
import { createDotEl } from './ui.js';

function loadCss() {
  if (document.querySelector('link[data-feature="dot"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./dot.css', import.meta.url).href;
  link.dataset.feature = 'dot';
  document.head.appendChild(link);
}

export function init({ store, bus, router, time, config, ui }) {
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  loadCss();

  const { root, bubble } = createDotEl(ui.h);
  overlay.appendChild(root);

  // ---------- 置き場所：バトル画面では右上へ（START・撃破ボタンに重ねない） ----------
  const place = () => {
    const name = (location.hash.replace(/^#\//, '') || '').split('?')[0];
    root.classList.toggle('at-top', name === 'battle');
  };
  window.addEventListener('hashchange', place);
  place();

  // ---------- 山の名前（ガイドのセリフ用。読めなくても動く） ----------
  const names = {};
  fetch(new URL('../../../data/mountains.json', import.meta.url))
    .then((r) => r.json())
    .then((list) => (list || []).forEach((m) => { names[m.id] = m.name; }))
    .catch(() => {});

  // ---------- 表情 ----------
  let base = 'normal';
  let revertTimer = null;
  function setMood(mood) {
    root.dataset.mood = mood;
    clearTimeout(revertTimer);
    if (TRANSIENT.has(mood)) revertTimer = setTimeout(() => { root.dataset.mood = base; }, MOOD_HOLD_MS);
  }

  // ---------- セリフ ----------
  const speaker = createSpeaker({
    show(text) { bubble.textContent = text; bubble.classList.add('show'); },
    hide() { bubble.classList.remove('show'); },
    schedule: (fn, ms) => setTimeout(fn, ms),
    lineMs: config.DOT_LINE_MS ?? 2000,
  });
  const lastLine = {};
  const lastAt = {};

  function react(type, payload) {
    const st = store.get();
    const now = time.now();
    const r = reactionFor(type, payload, {
      state: st, now, today: time.dateKey(now), jabMin: config.JAB_MIN,
      mountainName: (id) => names[id] || '',
    });
    if (!r) return;
    if (r.base) base = r.base;
    if (r.mood) setMood(r.mood);
    if (!linesEnabled(st.settings)) return;   // 設定OFFなら表情だけ

    let text = r.text;
    if (!text && r.scene) {
      if (!cooledDown(r.scene, lastAt, now.getTime())) return;
      text = pickLine(r.scene, r.vars, lastLine[r.scene]);
      lastLine[r.scene] = text;
      lastAt[r.scene] = now.getTime();
    }
    speaker.say(text, { ms: r.ms, priority: !!r.priority });
  }

  EVENTS.forEach((type) => bus.on(type, (p) => {
    // 起動あいさつは画面が落ち着いてから少し遅らせる
    if (type === 'app:ready') setTimeout(() => react(type, p), 800);
    else react(type, p);
  }));
}
