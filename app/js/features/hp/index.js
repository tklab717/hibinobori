// F04 HPと回復クエスト
// 仕様: docs/features/F04-hp.md
// このフォルダは F04 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// 発行：hp:changed { hp, hpMax, delta, reason } / recovery:done { task, kind }
// 購読：task:defeated（撃破で減る・回復クエストで戻る）/ task:started（HP0の声かけ）/ app:ready（朝の判定）
// 睡眠：ヘッダーのHPゲージ →「寝る」「起きた」。記録がない日は1日マップの睡眠ブロックで判定。
//       回復クエスト（recoveryKind:'sleep'）を戦って撃破した場合も睡眠として記録する。
import { onDefeated, recordSleep, morningCheck, sleepingNow, spanHours, fmtHours } from './logic.js';
import { bindGauge, mountHpGauge, openHpSheet } from './gauge.js';

export { mountHpGauge, openHpSheet };

function loadCss() {
  if (document.querySelector('link[data-feature="hp"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./hp.css', import.meta.url).href;
  link.dataset.feature = 'hp';
  document.head.appendChild(link);
}

export function init({ store, bus, time, config, ui }) {
  loadCss();
  const env = () => ({ config, now: time.now(), dateKey: time.dateKey, minutesOf: time.minutesOf });
  const say = (text, mood, ms) => bus.emit('dot:say', { text, mood, ...(ms ? { ms } : {}) });

  function emitHp(ch) {
    if (!ch) return;
    bus.emit('hp:changed', ch);
    if (ch.delta !== 0) bumpGauge();
  }

  // 睡眠を記録したあとの声かけ
  function afterSleep(res) {
    if (!res) return;
    if (res.nap) { say(`${fmtHours(res.hours)}の仮眠。HP +${res.hpChanged.delta}`, 'joy'); return; }
    if (res.short) say(`今日はHP上限${store.get().player.hpMax}。こまめに休もう`, 'guide', 2600);
    else say(`${fmtHours(res.hours)}眠れたね。HP満タン！`, 'joy', 2600);
  }

  const actions = {
    sleep() {
      store.update((d) => { d.player.sleepStartAt = time.now().toISOString(); });
      ui.vibrate(15);
      say('おやすみ。明日のHPを貯めよう', 'sleep');
    },
    wake() {
      const p = store.get().player;
      if (!p.sleepStartAt) return;
      const now = time.now();
      const hours = spanHours(p.sleepStartAt, now);
      let res;
      store.update((d) => { res = recordSleep(d, hours, p.sleepStartAt, now.toISOString(), env()); });
      ui.vibrate([20, 40, 60]);
      emitHp(res.hpChanged);
      afterSleep(res);
    },
    cancelSleep() {
      store.update((d) => { d.player.sleepStartAt = null; });
      ui.toast('「寝る」を取り消しました');
    },
  };
  bindGauge({ store, time, config, ui, actions });

  // ---------- ヘッダーにゲージを置く（レベル表示の左） ----------
  const slot = document.getElementById('header-slot');
  let gaugeHost = null;
  if (slot) {
    gaugeHost = ui.h('div', { class: 'hp-host' });
    slot.prepend(gaugeHost);
    mountHpGauge(gaugeHost);
  }
  function bumpGauge() {
    const g = gaugeHost?.querySelector('.hp-gauge');
    if (!g) return;
    g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump');
  }

  // ---------- 撃破・回復クエスト ----------
  bus.on('task:defeated', ({ task }) => {
    if (!task) return;
    let res;
    store.update((d) => { res = onDefeated(d, task, env()); });
    emitHp(res.hpChanged);
    if (res.recovery) bus.emit('recovery:done', { task, kind: res.recovery.kind });
    if (res.sleep) afterSleep(res.sleep);
  });

  // ---------- HPが0でSTART：止めずに声かけだけ ----------
  bus.on('task:started', ({ task, resumed }) => {
    if (!task || task.kind === 'recovery' || resumed) return;
    const p = store.get().player;
    if ((p.hp ?? 1) > 0) return;
    if (store.get().settings.dotLines) say('HPが0だよ。終わったら少し休もう', 'tired', 2600);
    else ui.toast('HPが0です。終わったら少し休もう');
  });

  // ---------- 朝の判定（起動時・画面に戻ったとき） ----------
  let wakePromptDay = null;
  function morning() {
    let res;
    store.update((d) => { res = morningCheck(d, env()); });
    if (res) {
      emitHp(res.hpChanged);
      // 上限が下がった日だけ声をかける（満タンの日はドットの朝のあいさつに任せる）
      if (res.short) afterSleep({ ...res, nap: false });
      return;
    }
    // 「寝る」のまま朝になった：起きたボタンをすぐ押せるようにシートを開く
    const p = store.get().player;
    const now = time.now();
    if (sleepingNow(p, now) && spanHours(p.sleepStartAt, now) >= (config.NAP_MAX_H || 3)
        && wakePromptDay !== time.dateKey(now)) {
      wakePromptDay = time.dateKey(now);
      say('おはよう！「起きた」を押して回復しよう', 'normal');
      openHpSheet();
    }
  }
  bus.on('app:ready', morning);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') morning(); });
}
