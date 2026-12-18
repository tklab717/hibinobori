// F02 バトル（START・撃破・制限時間・コンボ・XP）
// 仕様: docs/features/F02-battle.md
// このフォルダは F02 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// ほかの画面から出撃させたいときは  location.hash = '#/battle?task=<taskId>'
// （その敵の目標タイム選択が開いた状態で表示される）
// '#/battle?task=<taskId>&start=1' なら目標選択を飛ばしてすぐSTART（F12 修行の項目）
import {
  activeTask, startBattle, defeat, retreat, pauseBattle, resetPaused, extendTarget, battleClock, fmtClock, levelProgress,
  isStack, stackClock,
} from './logic.js';
import { renderBattle } from './ui.js';
import { createWakeLock } from './wakelock.js';

function loadCss() {
  if (document.querySelector('link[data-feature="battle"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./battle.css', import.meta.url).href;
  link.dataset.feature = 'battle';
  document.head.appendChild(link);
}

export function init(ctx) {
  const { store, bus, router, time, config, ui } = ctx;
  const { h } = ui;
  loadCss();

  // ---------- 毎秒の時計 ----------
  const tickers = new Set();
  const overtimeSent = new Set();   // task:overtime は1体につき1回
  const tensionSent = new Set();
  // F10 修行：節目（15分ごと）と目標到達は1体につき1回。リロード・再開の直後は済んだ分を出し直さない
  const milestoneSent = new Map();  // taskId -> 知らせた節目の数
  const goalSent = new Set();
  function markStackSeen(t) {
    if (!t || !isStack(t)) return;
    const c = stackClock(t, time.now(), config);
    milestoneSent.set(t.id, Math.max(milestoneSent.get(t.id) || 0, c.milestone));
    if (c.reached) goalSent.add(t.id);
  }

  // ---------- 操作（画面から呼ばれる） ----------
  const ctl = {
    lastResult: null,
    onTick(fn) { tickers.add(fn); return () => tickers.delete(fn); },

    start(taskId, targetMin) {
      let res;
      ctl.lastResult = null;
      try {
        store.update((d) => { res = startBattle(d, taskId, { now: time.now(), config, targetMin }); });
      } catch (e) {
        ui.toast(e.message);
        return false;
      }
      overtimeSent.delete(taskId); tensionSent.delete(taskId);
      milestoneSent.delete(taskId); goalSent.delete(taskId);
      markStackSeen(res.task);
      if (res.comboBefore > 0 && res.comboAfter === 0) bus.emit('combo:changed', { count: 0 });
      ui.sound('start');
      ui.vibrate(20);
      bus.emit('task:started', { task: res.task, targetMinutes: res.task.targetMin, resumed: res.resumed });
      if (router.current() !== 'battle' || location.hash.includes('?')) router.go('battle');
      return true;
    },

    defeat() {
      const t = activeTask(store.get());
      if (!t) return null;
      let r;
      // lastResult は保存の通知より前に入れる（画面がリザルトを描けるように）
      store.update((d) => { r = defeat(d, t.id, { now: time.now(), config }); ctl.lastResult = r; });
      burst(r);
      const extra = r.mode === 'stack' ? { stackedMin: r.stackedMin } : {};
      bus.emit('task:defeated', { task: r.task, xp: r.xp, points: r.points, combo: r.combo, inTime: r.inTime, planned: r.planned, mode: r.mode, ...extra });
      bus.emit('combo:changed', { count: r.combo });
      bus.emit('xp:gained', { amount: r.xp, total: r.total });
      r.levelUps.forEach((level) => bus.emit('level:up', { level }));
      return r;
    },

    retreat() {
      const t = activeTask(store.get());
      if (!t) return;
      let task;
      store.update((d) => { task = retreat(d, t.id); });
      ui.toast('撤退しました。またいつでも出撃できる');
      bus.emit('task:retreated', { task });
    },

    // 中断：経過時間を残して出撃リストへ戻る（突発の用事・休憩など）。START で続きから
    pause() {
      const t = activeTask(store.get());
      if (!t) return;
      let task;
      const now = time.now();
      store.update((d) => { task = pauseBattle(d, t.id, { now }); });
      ui.vibrate(15);
      ui.toast('中断しました。出撃リストからいつでも再開できる');
      bus.emit('task:paused', { task, pausedAt: task.pausedAt, elapsedSec: task.pausedSec });
    },

    resetPaused(taskId) {
      store.update((d) => { resetPaused(d, taskId); });
      ui.toast('最初からやり直せるようにしました');
    },

    // 修行中も画面を点けたままにするか（既定OFF。時刻から計算するので消えても正しく続く）
    toggleKeepAwake() {
      store.update((d) => { d.settings.stackKeepAwake = !d.settings.stackKeepAwake; });
      ui.toast(store.get().settings.stackKeepAwake ? '修行中も画面を点けたままにします' : '修行中は画面が消えてもOK（時間は正しく積まれます）');
    },

    extend(add) {
      const t = activeTask(store.get());
      if (!t) return;
      store.update((d) => { extendTarget(d, t.id, { now: time.now(), add }); });
      ui.vibrate(15);
    },
  };

  // ---------- 撃破演出（画面の上に一瞬だけ） ----------
  function burst(r) {
    const overlay = document.getElementById('overlay');
    ui.sound('defeat');
    if (r.combo >= 2) setTimeout(() => ui.sound('combo'), 380);
    if (r.levelUps.length) setTimeout(() => ui.sound('summit'), 700);
    ui.vibrate(r.combo >= 2 ? [30, 40, 30, 40, 90] : [30, 40, 80]);
    if (!overlay) return;
    const sparks = Array.from({ length: 14 }, (_, i) => h('span', {
      class: 'bt-spark', style: `--a:${Math.round((360 / 14) * i + Math.random() * 12)}deg;--d:${70 + Math.round(Math.random() * 60)}px`,
    }));
    const rec = r.task.kind === 'recovery';
    const stk = r.mode === 'stack';
    const sub = stk
      ? (r.inTime ? `目標達成 ×${config.IN_TIME_MULT}` : `${r.stackedMin}分 積んだ`)
      : (r.inTime && !rec ? `時間内 ×${config.IN_TIME_MULT}` : null);
    const fx = h('div', { class: 'bt-burst' + (rec ? ' rec' : '') + (stk ? ' stk' : ''), 'aria-live': 'polite' },
      h('div', { class: 'bt-ring' }), sparks,
      h('div', { class: 'bt-burst-text' }, rec ? '回復！' : stk ? '修行完了！' : '撃破！'),
      h('div', { class: 'bt-burst-xp num' }, `+${r.xp} XP`),
      sub ? h('div', { class: 'bt-burst-sub' }, sub) : null,
      r.combo >= 2 ? h('div', { class: 'bt-burst-combo num' }, `${r.combo} COMBO!`) : null,
      r.levelUps.length ? h('div', { class: 'bt-burst-lv' }, `LEVEL UP → Lv ${r.levelUps[r.levelUps.length - 1]}`) : null,
    );
    fx.addEventListener('click', () => fx.remove());
    overlay.appendChild(fx);
    setTimeout(() => fx.classList.add('out'), r.levelUps.length ? 1900 : 1300);
    setTimeout(() => fx.remove(), r.levelUps.length ? 2400 : 1800);
  }

  // ---------- 修行：目標到達の演出（そのまま続ければ「おかわり」） ----------
  function goalFx() {
    ui.sound('summit');
    ui.vibrate([40, 60, 40, 60, 120]);
    bus.emit('dot:say', { text: '目標達成！ここからはおかわり', mood: 'joy' });
    const overlay = document.getElementById('overlay');
    if (!overlay) return;
    const fx = h('div', { class: 'bt-burst stk goal', 'aria-live': 'polite' },
      h('div', { class: 'bt-ring' }),
      h('div', { class: 'bt-burst-text' }, '目標達成！'),
      h('div', { class: 'bt-burst-sub' }, `完了すれば XP×${config.IN_TIME_MULT}　続ければおかわり`));
    fx.addEventListener('click', () => fx.remove());
    overlay.appendChild(fx);
    setTimeout(() => fx.classList.add('out'), 1600);
    setTimeout(() => fx.remove(), 2100);
  }

  // ---------- ヘッダー：レベルと戦闘中チップ ----------
  const slot = document.getElementById('header-slot');
  const hdr = h('a', { class: 'bt-hdr', href: '#/battle', 'aria-label': 'バトルへ' });
  if (slot) slot.appendChild(hdr);
  function renderHeader() {
    const s = store.get();
    const t = activeTask(s);
    const lp = levelProgress(s.player, config);
    hdr.innerHTML = '';
    if (t && isStack(t)) {
      const c = stackClock(t, time.now(), config);
      hdr.className = 'bt-hdr fighting stack' + (c.reached ? ' reached' : '');
      hdr.append(h('span', {}, '⏳'), h('b', { class: 'num' }, fmtClock(c.elapsedSec)));
    } else if (t) {
      const c = battleClock(t, time.now(), config);
      hdr.className = 'bt-hdr fighting' + (c.overtime ? ' overtime' : '');
      hdr.append(h('span', {}, '⚔'), h('b', { class: 'num' }, c.overtime ? `+${fmtClock(-c.remainSec)}` : fmtClock(c.remainSec)));
    } else {
      hdr.className = 'bt-hdr';
      hdr.append(h('span', { class: 'bt-hdr-lv' }, 'Lv', h('b', { class: 'num' }, s.player.level)),
        h('span', { class: 'bt-hdr-xp' }, h('i', { style: `width:${Math.round(lp.ratio * 100)}%` })));
    }
  }
  store.subscribe(renderHeader);

  // ---------- 戦闘中は画面をスリープさせない ----------
  const wake = createWakeLock();
  // 修行（長時間）は既定でスリープ防止しない。settings.stackKeepAwake で点けたままにできる
  const syncWake = () => {
    const s = store.get();
    const t = activeTask(s);
    // F11：ドットの声がONなら修行中も点けたまま（声は画面が点いている間しか出せない）
    wake.set(!!t && (!isStack(t) || !!s.settings?.stackKeepAwake || s.settings?.voice !== false));
  };
  store.subscribe(syncWake);
  bus.on('app:ready', syncWake);

  // ---------- 毎秒：延長戦・緊張演出・表示更新 ----------
  function everySecond() {
    const t = activeTask(store.get());
    if (t && isStack(t)) {
      const c = stackClock(t, time.now(), config);
      if (c.reached && !goalSent.has(t.id)) {
        goalSent.add(t.id);
        milestoneSent.set(t.id, c.milestone);
        goalFx();   // 画面に戻ったときに達成していれば、ここで出る
      } else if (c.milestone > (milestoneSent.get(t.id) || 0)) {
        milestoneSent.set(t.id, c.milestone);
        ui.sound('combo'); ui.vibrate(25);
        bus.emit('dot:say', { text: `${c.milestone * config.STACK_MILESTONE_MIN}分 積んだ！`, mood: 'joy' });
      }
    } else if (t) {
      const c = battleClock(t, time.now(), config);
      if (c.tension && !tensionSent.has(t.id)) {
        tensionSent.add(t.id);
        ui.sound('tension'); ui.vibrate(40);
        bus.emit('dot:say', { text: 'あと少し、追い込もう', mood: 'tense' });
      }
      if (c.overtime && !overtimeSent.has(t.id)) {
        overtimeSent.add(t.id);
        bus.emit('task:overtime', { task: t });
      }
    }
    renderHeader();
    tickers.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }
  setInterval(everySecond, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') everySecond(); });

  // 起動時にすでに延長戦・緊張中なら、イベントは出し直さない（リロードのたびに騒がない）
  bus.on('app:ready', () => {
    const t = activeTask(store.get());
    if (t && isStack(t)) markStackSeen(t);
    else if (t) {
      const c = battleClock(t, time.now(), config);
      if (c.overtime) { overtimeSent.add(t.id); tensionSent.add(t.id); }
      else if (c.tension) tensionSent.add(t.id);
    }
    renderHeader();
  });

  // 戦闘中のタスクが別の画面で変更・削除されたとき（画面は store の購読で描き直される）
  bus.on('task:updated', ({ task }) => {
    if (task && task.status === 'active') renderHeader();
  });

  router.register('battle', {
    title: 'バトル', icon: '⚔', order: 20,
    render: (el) => renderBattle(el, ctx, ctl),
  });
}
