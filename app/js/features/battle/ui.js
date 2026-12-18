// F02 バトル：画面
// 出撃（敵の一覧→目標タイムを選んでSTART）／戦闘（残り時間・敵のHP・撃破）／撃破リザルト（次の敵）
import {
  activeTask, battleClock, fmtClock, suggestTargets, isJab, enemiesOf, nextEnemy,
  currentCombo, levelProgress, lastDefeatAt, isPaused,
  isStack, stackClock, suggestStackTargets,
} from './logic.js';

const WEIGHT_LABEL = { S: 'S', M: 'M', L: 'L' };
const RECOVERY_ICON = { rest: '☕', sleep: '🌙', meal: '🍙' };

// 修行のゲージ（縦長の柱。下から満ちる。節目ごとに目盛り）
function stackGauge(h, task, config) {
  const steps = Math.max(1, Math.round(task.targetMin / config.STACK_MILESTONE_MIN));
  const ticks = Array.from({ length: steps - 1 }, (_, i) => h('span', { class: 'bt-stk-tick', style: `bottom:${(((i + 1) / steps) * 100).toFixed(2)}%` }));
  const fill = h('i', { class: 'bt-stk-fill' });
  const over = h('i', { class: 'bt-stk-over' });
  const el = h('div', { class: 'bt-stk-gauge', role: 'progressbar', 'aria-label': '積んだ時間' }, fill, over, ticks, h('span', { class: 'bt-stk-goal' }, 'GOAL'));
  return { el, fill, over };
}

// 敵（ネオンの結晶）。HPが減るとヒビが入る
function enemySvg(h) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('class', 'bt-enemy-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <polygon class="bt-crystal" points="60,6 106,33 106,87 60,114 14,87 14,33"/>
    <polygon class="bt-inner" points="60,28 86,43 86,77 60,92 34,77 34,43"/>
    <g class="bt-eyes"><path d="M42 55 L54 60 L42 63 Z"/><path d="M78 55 L66 60 L78 63 Z"/></g>
    <path class="bt-crack c1" d="M60 6 L55 34 L66 50 L57 70"/>
    <path class="bt-crack c2" d="M106 33 L84 50 L91 68 L80 80"/>
    <path class="bt-crack c3" d="M14 87 L38 72 L31 54 L40 40"/>`;
  return svg;
}

export function renderBattle(el, ctx, ctl) {
  const { store, time, config, ui } = ctx;
  const { h } = ui;
  const root = h('section', { class: 'bt' });
  el.appendChild(root);

  let mode = null;          // 'idle' | 'fight' | 'result'
  let openId = null;        // 目標タイムを選んでいる敵
  let fightId = null;
  let refs = {};

  // #/battle?task=<id> で開いたら、その敵の目標タイム選択を開いておく
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('task')) openId = q.get('task');
  // F12：#/battle?task=<id>&start=1 は目標選択を飛ばしてすぐSTART（修行の項目のワンタップ）
  if (openId && q.get('start') === '1') {
    const autoId = openId;
    try { history.replaceState(null, '', location.href.replace(/[&?]start=1/, '')); } catch { /* 古いブラウザは無視 */ }
    setTimeout(() => {
      const s = store.get();
      if (!activeTask(s) && s.tasks[autoId]) ctl.start(autoId);
    }, 0);
  }

  function render() {
    const s = store.get();
    const act = activeTask(s);
    root.innerHTML = '';
    refs = {};
    if (act) { mode = 'fight'; fightId = act.id; renderFight(act); }
    else if (ctl.lastResult) { mode = 'result'; fightId = null; renderResult(ctl.lastResult); }
    else { mode = 'idle'; fightId = null; renderIdle(s); }
  }

  // ---------- 共通：レベルとコンボ ----------
  function statusBar(s) {
    const p = s.player;
    const lp = levelProgress(p, config);
    const combo = currentCombo(s, time.now(), config);
    const bar = h('div', { class: 'bt-status' },
      h('div', { class: 'bt-lv' }, h('span', { class: 'bt-lv-tag' }, 'Lv'), h('b', { class: 'num' }, p.level)),
      h('div', { class: 'bt-xp' },
        h('div', { class: 'bt-xp-bar' }, h('i', { style: `width:${Math.round(lp.ratio * 100)}%` })),
        h('div', { class: 'bt-xp-text muted' }, h('span', { class: 'num' }, p.xp), ' XP', h('small', {}, `　次まで ${lp.toNext}`))),
    );
    if (combo > 0) {
      const left = config.COMBO_WINDOW_MIN - (time.now() - lastDefeatAt(s)) / 60000;
      bar.append(h('div', { class: 'bt-combo-chip' }, h('b', { class: 'num' }, `×${combo}`), h('small', {}, `COMBO あと${Math.max(1, Math.ceil(left))}分`)));
    }
    return bar;
  }

  // ---------- 目標タイムの選択（チップを押したら即START） ----------
  function picker(t, s) {
    if (isPaused(t)) return resumePanel(t);
    if (isStack(t)) return stackPicker(t);
    const sg = suggestTargets(s, t, config);
    const go = (m) => ctl.start(t.id, m);
    return h('div', { class: 'bt-picker' },
      h('button', { type: 'button', class: 'btn btn-primary btn-big bt-go', onclick: () => go(sg.recommended) },
        'START', h('small', { class: 'num' }, `${sg.recommended}分`)),
      h('div', { class: 'bt-picker-hint muted' }, sg.prev ? `前回の実績 ${sg.prev}分から提案` : `見積り ${sg.estimate}分から提案`),
      h('div', { class: 'bt-chips' },
        h('button', { type: 'button', class: 'bt-chip bt-jab', onclick: () => go(config.JAB_MIN) }, `⚡ ${config.JAB_MIN}分だけ`),
        sg.choices.map((m) => h('button', {
          type: 'button', class: 'bt-chip' + (m === sg.recommended ? ' rec' : ''), onclick: () => go(m),
        }, h('span', { class: 'num' }, m), '分'))),
    );
  }

  // ---------- 修行：積み上げ目標を選んでSTART ----------
  function stackPicker(t) {
    const sg = suggestStackTargets(t, config);
    const go = (m) => ctl.start(t.id, m);
    return h('div', { class: 'bt-picker stk' },
      h('button', { type: 'button', class: 'btn btn-primary btn-big bt-go bt-go-stk', onclick: () => go(sg.recommended) },
        '修行 START', h('small', { class: 'num' }, `${sg.recommended}分 積む`)),
      h('div', { class: 'bt-picker-hint muted' }, '目標前に終えても、積んだぶんのごほうび'),
      h('div', { class: 'bt-chips' }, sg.choices.map((m) => h('button', {
        type: 'button', class: 'bt-chip' + (m === sg.recommended ? ' rec' : ''), onclick: () => go(m),
      }, h('span', { class: 'num' }, m), '分'))),
    );
  }

  // ---------- 中断中のクエスト：続きから再開 ----------
  function resumePanel(t) {
    const target = t.targetMin ? (isStack(t) ? `積み上げ目標 ${t.targetMin}分` : `目標 ${t.targetMin}分`) : '';
    return h('div', { class: 'bt-picker' },
      h('button', { type: 'button', class: 'btn btn-primary btn-big bt-go bt-resume', onclick: () => ctl.start(t.id) },
        '▶ 再開', h('small', { class: 'num' }, fmtClock(t.pausedSec))),
      h('div', { class: 'bt-picker-hint muted' }, `${fmtClock(t.pausedSec)} ${isStack(t) ? '積んだところから' : '経過したところから'}続ける　${target}`),
      h('div', { class: 'bt-chips' },
        h('button', { type: 'button', class: 'bt-chip bt-reset', onclick: () => ctl.resetPaused(t.id) }, '最初からやり直す')),
    );
  }

  function enemyRow(t, s) {
    const open = openId === t.id;
    const stk = isStack(t);
    const badge = t.kind === 'recovery'
      ? h('span', { class: 'bt-badge rec' }, RECOVERY_ICON[t.recoveryKind] || '🔋')
      : stk ? h('span', { class: 'bt-badge stk', title: '修行' }, '⏳')
      : h('span', { class: `bt-badge w-${t.weight}` }, WEIGHT_LABEL[t.weight] || 'M');
    return h('div', { class: 'bt-enemy-row' + (open ? ' open' : '') + (t.kind === 'recovery' ? ' rec' : '') + (stk ? ' stk' : '') },
      h('button', {
        type: 'button', class: 'bt-enemy-main', 'aria-expanded': String(open),
        onclick: () => { openId = open ? null : t.id; render(); },
      },
        badge,
        h('span', { class: 'bt-enemy-name' }, t.title),
        isPaused(t) ? h('span', { class: 'bt-tag bt-tag-paused' }, '⏸ 中断中') : null,
        t.plannedStart ? h('span', { class: 'bt-tag' }, `🕒 ${t.plannedStart}`) : null,
        h('span', { class: 'bt-tag' + (stk ? ' stk' : '') }, stk ? `⏳ ${t.estimateMin}分` : `${t.estimateMin || config.DEFAULT_ESTIMATE[t.weight]}分`)),
      open ? picker(t, s) : null,
    );
  }

  // ---------- 出撃 ----------
  function renderIdle(s) {
    const date = time.dateKey();
    const enemies = enemiesOf(s, date);
    if (openId && !enemies.some((t) => t.id === openId)) openId = null;
    if (!openId && enemies.length) openId = enemies[0].id; // 先頭の敵は最初から開いておく（1タップでSTART）
    root.append(statusBar(s));
    root.append(h('h2', { class: 'bt-title' }, '出撃', h('small', { class: 'muted' }, enemies.length ? `　今日の敵 ${enemies.length}体` : '')));
    if (!enemies.length) {
      const done = Object.values(s.tasks).filter((t) => t.date === date && t.status === 'done').length;
      root.append(h('div', { class: 'bt-empty card' },
        h('b', {}, done ? `今日は ${done} 体撃破！` : 'まだ敵がいません'),
        h('span', { class: 'muted' }, done ? '新しい敵を登録すれば、まだ戦える' : 'まず1体、クエストを登録しよう'),
        h('a', { class: 'btn', href: '#/today' }, 'クエストを登録')));
      return;
    }
    root.append(h('div', { class: 'bt-enemies' }, enemies.map((t) => enemyRow(t, s))));
  }

  // ---------- 修行（時間を積み上げる） ----------
  function renderStack(t) {
    const s = store.get();
    const combo = currentCombo(s, time.now(), config);
    const g = stackGauge(h, t, config);
    refs.stk = g;
    refs.clock = h('b', { class: 'num' });
    refs.clockLabel = h('div', { class: 'bt-clock-label' });
    refs.weight = h('span', { class: 'bt-stk-w' });
    const voiceOn = s.settings?.voice !== false;   // F11：声がONの間は点けたまま
    const awake = !!s.settings?.stackKeepAwake || voiceOn;
    refs.fight = h('div', { class: 'bt-fight stk' },
      h('div', { class: 'bt-fight-top' },
        h('span', { class: 'bt-vs' }, 'TRAINING'),
        combo > 0 ? h('span', { class: 'bt-combo-chip sm' }, h('b', { class: 'num' }, `×${combo}`), h('small', {}, 'COMBO')) : null),
      h('h2', { class: 'bt-fight-name' }, t.title),
      h('div', { class: 'bt-stk-body' },
        g.el,
        h('div', { class: 'bt-stk-side' },
          refs.clockLabel,
          h('div', { class: 'bt-clock bt-stk-clock' }, refs.clock, h('small', { class: 'num' }, ` / ${fmtClock(t.targetMin * 60)}`)),
          h('div', { class: 'bt-stk-now muted' }, 'いまの重さ ', refs.weight))),
      h('div', { class: 'bt-target muted' }, `目標まで積めたら XP×${config.IN_TIME_MULT}　おかわりは +${Math.round(t.targetMin * config.STACK_OVERFLOW_CAP)}分まで`),
      h('div', { class: 'bt-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-big bt-defeat bt-stk-done', onclick: () => ctl.defeat() }, '修行完了'),
        h('button', { type: 'button', class: 'btn bt-pause', onclick: () => ctl.pause() },
          '⏸ 中断', h('small', {}, '朝と夜に分けて積める')),
        h('button', { type: 'button', class: 'bt-awake' + (awake ? ' on' : ''), 'aria-pressed': String(awake), onclick: () => (voiceOn ? ui.toast('ドットの声がONの間は画面を点けたままにします（設定で変えられます）') : ctl.toggleKeepAwake()) },
          voiceOn ? '☀ 画面を点けたまま（ドットの声がON）' : awake ? '☀ 画面を点けたまま' : '🌙 画面が消えてもOK（時間は正しく積まれる）'),
        h('button', { type: 'button', class: 'bt-retreat', onclick: () => ctl.retreat() }, 'いったん撤退（記録を消して戻す）')),
    );
    root.append(refs.fight);
    tick();
  }

  // ---------- 戦闘 ----------
  function renderFight(t) {
    if (isStack(t)) { renderStack(t); return; }
    const rec = t.kind === 'recovery';
    refs.enemy = h('div', { class: `bt-enemy w-${t.weight}` + (rec ? ' rec' : '') }, enemySvg(h));
    refs.hp = h('i');
    refs.clock = h('div', { class: 'bt-clock num' });
    refs.clockLabel = h('div', { class: 'bt-clock-label' });
    refs.jab = h('div', { class: 'bt-jab-panel', hidden: true },
      h('b', {}, 'ナイスジャブ！このまま続ける？'),
      h('div', { class: 'bt-chips' }, [5, 15, 25].map((m) => h('button', {
        type: 'button', class: 'bt-chip', onclick: () => ctl.extend(m),
      }, `+${m}分`))));
    const s = store.get();
    const combo = currentCombo(s, time.now(), config);
    refs.fight = h('div', { class: 'bt-fight' + (rec ? ' rec' : '') },
      h('div', { class: 'bt-fight-top' },
        h('span', { class: 'bt-vs' }, rec ? 'RECOVERY' : 'BATTLE'),
        combo > 0 ? h('span', { class: 'bt-combo-chip sm' }, h('b', { class: 'num' }, `×${combo}`), h('small', {}, 'COMBO')) : null),
      h('h2', { class: 'bt-fight-name' }, t.title),
      h('div', { class: 'bt-hpbar', role: 'progressbar', 'aria-label': '敵のHP' }, refs.hp),
      refs.enemy,
      refs.clockLabel,
      refs.clock,
      h('div', { class: 'bt-target muted' }, isJab(t, config) ? 'ジャブ：まず2分だけ' : `目標 ${t.targetMin}分　時間内なら XP×${config.IN_TIME_MULT}`),
      refs.jab,
      h('div', { class: 'bt-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-big bt-defeat', onclick: () => ctl.defeat() }, rec ? '回復完了' : '撃破'),
        h('button', { type: 'button', class: 'btn bt-pause', onclick: () => ctl.pause() },
          '⏸ 中断', h('small', {}, '続きから再開できる')),
        h('button', { type: 'button', class: 'bt-retreat', onclick: () => ctl.retreat() }, 'いったん撤退（記録を消して戻す）')),
    );
    root.append(refs.fight);
    tick();
  }

  // 毎秒の表示更新（描き直しはしない）
  function tick() {
    if (mode !== 'fight' || !refs.clock) return;
    const t = store.get().tasks[fightId];
    if (!t || t.status !== 'active') return;
    if (refs.stk) {
      const c = stackClock(t, time.now(), config);
      refs.stk.fill.style.height = `${(c.ratio * 100).toFixed(2)}%`;
      refs.stk.over.style.height = `${(c.overflowRatio * 100).toFixed(2)}%`;
      refs.clock.textContent = fmtClock(c.elapsedSec);
      refs.clockLabel.textContent = c.reached ? (c.elapsedSec >= c.capSec ? 'おかわり満タン！' : '達成！おかわり中') : '積んだ時間';
      refs.weight.textContent = c.weight;
      refs.weight.className = `bt-stk-w w-${c.weight}`;
      refs.fight.classList.toggle('reached', c.reached);
      return;
    }
    const c = battleClock(t, time.now(), config);
    refs.hp.style.width = `${(c.hpRatio * 100).toFixed(1)}%`;
    refs.clock.textContent = c.overtime ? `+${fmtClock(-c.remainSec)}` : fmtClock(c.remainSec);
    refs.clockLabel.textContent = c.overtime ? '延長戦' : c.tension ? 'あと少し！' : '残り';
    refs.fight.classList.toggle('tension', c.tension);
    refs.fight.classList.toggle('overtime', c.overtime);
    refs.enemy.classList.toggle('crack1', c.hpRatio < 0.75);
    refs.enemy.classList.toggle('crack2', c.hpRatio < 0.5);
    refs.enemy.classList.toggle('crack3', c.hpRatio < 0.25);
    refs.jab.hidden = !(isJab(t, config) && c.elapsedSec >= config.JAB_MIN * 60);
  }

  // ---------- 撃破リザルト ----------
  function renderResult(r) {
    const s = store.get();
    const next = nextEnemy(s, time.dateKey(), r.task.id);
    if (next) openId = next.id;
    const rec = r.task.kind === 'recovery';
    const stk = r.mode === 'stack';
    const timeLabel = stk
      ? (r.inTime ? `目標達成！ XP×${config.IN_TIME_MULT}` : `積んだぶんのごほうび（重さ ${r.task.weight}）`)
      : (r.inTime ? `時間内！ XP×${config.IN_TIME_MULT}` : '延長戦で撃破');
    root.append(h('div', { class: 'bt-result' + (stk ? ' stk' : '') },
      h('div', { class: 'bt-result-head' },
        h('div', { class: 'bt-result-title' }, rec ? '回復完了' : stk ? '修行完了' : '撃破！'),
        h('div', { class: 'bt-result-name' }, r.task.title)),
      h('div', { class: 'bt-result-grid' },
        h('div', { class: 'bt-stat' }, h('b', { class: 'num xp' }, `+${r.xp}`), h('small', {}, 'XP')),
        h('div', { class: 'bt-stat' }, h('b', { class: 'num' }, `+${r.points}`), h('small', {}, r.planned ? 'pt（計画ボーナス込み）' : 'pt')),
        h('div', { class: 'bt-stat' }, h('b', { class: 'num combo' }, `×${r.combo}`), h('small', {}, 'COMBO')),
        h('div', { class: 'bt-stat' }, h('b', { class: 'num' }, fmtClock(r.elapsedMin * 60)), h('small', {}, timeLabel))),
      r.levelUps.length ? h('div', { class: 'bt-levelup' }, `LEVEL UP!  Lv ${r.levelUps[r.levelUps.length - 1]}`) : null,
    ));
    if (next) {
      root.append(h('div', { class: 'section-title' }, '次の敵'));
      root.append(h('div', { class: 'bt-enemies' }, enemyRow(next, s)));
      const combo = currentCombo(s, time.now(), config);
      if (combo > 0) root.append(h('p', { class: 'bt-hint muted' }, `${config.COMBO_WINDOW_MIN}分以内にSTARTでコンボ継続`));
    } else {
      root.append(h('div', { class: 'bt-empty card' }, h('b', {}, '今日の敵はすべて撃破！'), h('span', { class: 'muted' }, 'ゆっくり回復しよう')));
    }
    root.append(h('button', { type: 'button', class: 'btn bt-back', onclick: () => { ctl.lastResult = null; render(); } }, '出撃リストへ'));
  }

  render();
  const offTick = ctl.onTick(tick);
  let sig = '';
  const offStore = store.subscribe((s) => {
    const act = activeTask(s);
    // 戦闘の開始・終了・内容の変化があったときだけ描き直す
    const next = act ? `F:${act.id}:${act.title}:${act.targetMin}:${act.weight}:${act.mode || ''}:${!!s.settings?.stackKeepAwake}` : (ctl.lastResult ? `R:${ctl.lastResult.task.id}` : `I:${JSON.stringify(enemiesOf(s, time.dateKey()).map((t) => [t.id, t.title, t.weight, t.estimateMin, t.plannedStart, t.mode]))}:${s.player.xp}`);
    if (next !== sig) { sig = next; render(); }
  });
  return () => { offTick(); offStore(); ctl.lastResult = null; root.remove(); };
}
