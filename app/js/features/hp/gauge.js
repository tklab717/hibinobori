// F04 HPゲージ（ヘッダーなどに置ける部品）と、タップで開くHPシート。
// mountHpGauge(el) は F04 の init 後に使える。解除関数を返す。
import { hpLevel, sleepingNow, spanHours, fmtHours } from './logic.js';

let ctx = null;      // init で受け取る { store, time, config, ui, actions }
export function bindGauge(c) { ctx = c; }

export function mountHpGauge(el) {
  if (!ctx || !el) return () => {};
  const { store, ui } = ctx;
  const btn = ui.h('button', { class: 'hp-gauge', type: 'button', 'aria-label': 'ドットのHP', onclick: () => openHpSheet() });
  el.appendChild(btn);
  const draw = () => {
    const p = store.get().player;
    const hpMax = p.hpMax || 100;
    const hp = Math.max(0, Math.min(hpMax, p.hp ?? hpMax));
    const lv = hpLevel(hp, hpMax);
    const sleeping = sleepingNow(p, ctx.time.now());
    btn.className = `hp-gauge ${lv.tone}${sleeping ? ' sleeping' : ''}`;
    btn.setAttribute('aria-label', `ドットのHP ${hp} / ${hpMax}`);
    btn.innerHTML = '';
    btn.append(
      ui.h('span', { class: 'hp-gauge-ic', 'aria-hidden': 'true' }, sleeping ? '🌙' : 'HP'),
      ui.h('b', { class: 'num' }, hp),
      ui.h('span', { class: 'hp-gauge-bar' }, ui.h('i', { style: `width:${(lv.ratio * 100).toFixed(0)}%` })),
    );
  };
  draw();
  const off = store.subscribe(draw);
  return () => { off(); btn.remove(); };
}

// ---------- HPシート（下から出るパネル） ----------
let openSheet = null;
export function openHpSheet() {
  if (!ctx) return;
  if (openSheet) return;
  const { store, time, config, ui, actions } = ctx;
  const { h } = ui;
  const root = document.body;
  const sheet = h('div', { class: 'hp-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'ドットのHP' });
  const back = h('div', { class: 'hp-back', onclick: () => close() });
  const wrap = h('div', { class: 'hp-sheet-wrap' }, back, sheet);
  let tick = null;

  function close() {
    off(); clearInterval(tick);
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 220);
    openSheet = null;
  }

  function draw() {
    const p = store.get().player;
    const now = time.now();
    const hpMax = p.hpMax || config.HP_MAX;
    const hp = Math.max(0, Math.min(hpMax, p.hp ?? hpMax));
    const lv = hpLevel(hp, hpMax);
    const sleeping = sleepingNow(p, now);
    const reduced = hpMax < config.HP_MAX;

    let note;
    if (sleeping) note = 'おやすみ中。起きたら「起きた」を押してね';
    else if (reduced) note = `今日の上限は ${hpMax}。昨夜は ${fmtHours(p.lastSleep?.hours)}。こまめに休憩を挟もう`;
    else if (p.lastSleep?.hours != null) note = `昨夜の睡眠 ${fmtHours(p.lastSleep.hours)}。満タンでスタート！`;
    else if (hp <= 0) note = 'HPは0でも戦える。でも少し休むと次がラクになるよ';
    else note = '撃破で減って、休憩・食事・睡眠で回復するよ';

    const sleepArea = sleeping
      ? h('div', { class: 'hp-sleep' },
          h('div', { class: 'hp-sleep-now' }, '🌙 ', h('b', { class: 'num' }, time.hm(new Date(p.sleepStartAt))), ' から睡眠中',
            h('span', { class: 'num' }, `（${fmtHours(spanHours(p.sleepStartAt, now))}）`)),
          h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: () => { actions.wake(); close(); } }, '☀ 起きた'),
          h('button', { class: 'hp-link', type: 'button', onclick: () => { actions.cancelSleep(); } }, '「寝る」を取り消す'))
      : h('div', { class: 'hp-sleep' },
          h('button', { class: 'btn btn-big hp-sleep-btn', type: 'button', onclick: () => { actions.sleep(); close(); } }, '🌙 寝る'),
          h('div', { class: 'hp-hint' }, `寝る前に押して、起きたら「起きた」。${config.SLEEP_GOAL_H}時間以上で翌朝は満タン`));

    sheet.innerHTML = '';
    sheet.append(
      h('div', { class: 'hp-grip', 'aria-hidden': 'true' }),
      h('div', { class: 'hp-title' }, 'ドットのHP'),
      h('div', { class: `hp-big ${lv.tone}` },
        h('b', { class: 'num' }, hp), h('span', { class: 'num' }, ` / ${hpMax}`)),
      h('div', { class: `hp-bar ${lv.tone}` },
        h('i', { style: `width:${(lv.ratio * 100).toFixed(1)}%` }),
        reduced ? h('s', { style: `left:${(hpMax / config.HP_MAX * 100).toFixed(1)}%`, title: '今日の上限' }) : null),
      h('p', { class: 'hp-note' }, note),
      sleepArea,
      h('ul', { class: 'hp-rules' },
        h('li', {}, '⚔ 撃破で ', h('b', {}, `−${config.HP_COST.S} / −${config.HP_COST.M} / −${config.HP_COST.L}`), '（S/M/L）'),
        h('li', {}, '☕ 休憩 ', h('b', {}, `+${config.HP_REST}`), '　🍙 食事 ', h('b', {}, `+${config.HP_MEAL}`)),
        h('li', {}, `🌙 ${config.SLEEP_GOAL_H}時間以上ねむると翌朝 満タン`),
        h('li', {}, 'HPが0でもSTARTできます（減点なし）')),
      h('button', { class: 'hp-close', type: 'button', onclick: close }, '閉じる'),
    );
  }

  const off = store.subscribe(draw);
  draw();
  tick = setInterval(() => { if (sleepingNow(store.get().player, time.now())) draw(); }, 30000);
  root.appendChild(wrap);
  openSheet = { close };
}
