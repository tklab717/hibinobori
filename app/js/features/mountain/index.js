// F06 週の山
// 仕様: docs/features/F06-mountain.md
// このフォルダは F06 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// 週ポイントは「その週に撃破したタスク」から毎回計算し直す（logic.js の weekTally）。
// 発行：week:progress / mountain:camp（campIndex は 0 始まり、山頂は含めない）/ mountain:summit
import {
  syncWeek, ensureWeek, chooseMountain, suggestWeekTier, defaultMountain,
  weekTally, campsReachedOf, altitudeOf, tierOfWeek, campName,
  advanceMountain, nextTierOf, nextMountainOf,
} from './logic.js';
import { renderWeek, renderChooser, summitFx } from './ui.js';

function loadCss() {
  if (document.querySelector('link[data-feature="mountain"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./mountain.css', import.meta.url).href;
  link.dataset.feature = 'mountain';
  document.head.appendChild(link);
}

async function loadMountains() {
  try {
    const r = await fetch(new URL('../../../data/mountains.json', import.meta.url));
    const list = await r.json();
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.warn('[mountain] 山データを読めませんでした', e);
    return [];
  }
}

export async function init({ store, bus, router, time, config, ui }) {
  const { h } = ui;
  loadCss();
  const mountains = await loadMountains();
  const opts = { mountains, config };
  const weekKeyNow = () => time.weekKey(time.now());
  const mountainOf = (id) => mountains.find((m) => m.id === id);

  // ---------- 週の記録を撃破に合わせる ----------
  // create: 週の記録がなければおすすめの山で作る（山を選ぶ前に撃破したとき）
  function sync({ create = false, announce = true, forceProgress = false } = {}) {
    if (!mountains.length) return;
    const key = weekKeyNow();
    const st = store.get();
    const cur = st.weeks[key];
    if (!cur && !create) return;
    if (cur) {
      // 変化がなければ保存しない（画面の描き直しを増やさない）
      const t = weekTally(st, key, { config, weekKeyOf: time.weekKey });
      const legPoints = Math.max(0, t.points - (cur.basePoints || 0));
      const reached = campsReachedOf(legPoints, cur.targetPoints, config.CAMPS);
      const same = legPoints === cur.points && t.recoveryPoints === cur.recoveryPoints
        && reached === cur.campsReached && (reached < config.CAMPS.length || cur.summitedAt);
      if (same) { if (forceProgress) emitProgress(cur); return; }
    }
    let res;
    store.update((d) => {
      if (!ensureWeek(d, key, opts)) return;
      res = syncWeek(d, key, { config, weekKeyOf: time.weekKey, now: time.now() });
    });
    if (!res?.week) return;
    if (res.changed || forceProgress) emitProgress(res.week);
    if (!announce) return;
    res.newCamps.forEach((i) => {
      bus.emit('mountain:camp', { mountainId: res.week.mountainId, campIndex: i });
    });
    if (res.newCamps.length && !res.summited) {
      const i = res.newCamps[res.newCamps.length - 1];
      setTimeout(() => ui.toast(`⛺ ${campName(i, config.CAMPS.length)} に到着`), 1400);
    }
    if (res.summited) {
      bus.emit('mountain:summit', { mountainId: res.week.mountainId, weekKey: key });
      celebrate(res.week.mountainId);
    }
  }

  // ---------- 次の山へ（登頂した週のうちに続けて登る） ----------
  function goNext(mountainId) {
    const key = weekKeyNow();
    let res;
    store.update((d) => {
      advanceMountain(d, key, mountainId, opts);
      res = syncWeek(d, key, { config, weekKeyOf: time.weekKey, now: time.now() });
    });
    const week = store.get().weeks[key];
    const m = mountainOf(week.mountainId);
    ui.vibrate(20);
    ui.sound('start');
    const carry = week.points;
    bus.emit('dot:say', {
      text: carry > 0 ? `次は${m.name}！${carry}pt 持ち越して出発！` : `次は${m.name}へ。いこう！`,
      mood: 'guide',
    });
    emitProgress(week);
    res?.newCamps.forEach((i) => bus.emit('mountain:camp', { mountainId: week.mountainId, campIndex: i }));
    if (res?.summited) {
      bus.emit('mountain:summit', { mountainId: week.mountainId, weekKey: key });
      celebrate(week.mountainId);
    }
  }

  function emitProgress(week) {
    const m = mountainOf(week.mountainId);
    bus.emit('week:progress', {
      weekKey: week.weekKey, points: week.points, targetPoints: week.targetPoints,
      altitude: m ? altitudeOf(m.elevation, week.points, week.targetPoints) : 0,
      mountainId: week.mountainId,
    });
  }

  // ---------- 登頂の演出（撃破の演出が消えてから出す） ----------
  function celebrate(mountainId) {
    const m = mountainOf(mountainId);
    const overlay = document.getElementById('overlay');
    if (!m || !overlay) return;
    setTimeout(() => {
      ui.sound('summit');
      ui.vibrate([40, 60, 40, 60, 160]);
      const close = () => { fx.classList.add('out'); setTimeout(() => fx.remove(), 450); };
      const st = store.get();
      const week = st.weeks[weekKeyNow()];
      const next = week?.summitedAt ? nextMountainOf(st, week, mountains) : null;
      const fx = summitFx({
        h, mountain: m, next,
        onView: () => { close(); router.go('mountain'); },
        onNext: next ? () => { close(); goNext(next.id); router.go('mountain'); } : null,
      });
      fx.addEventListener('click', close);
      overlay.appendChild(fx);
      setTimeout(() => { if (fx.isConnected) close(); }, 8000);
    }, 1700);
  }

  bus.on('task:defeated', () => sync({ create: true }));
  bus.on('recovery:done', () => sync({ create: true }));
  bus.on('app:ready', () => sync({ forceProgress: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

  // ---------- 画面 #/mountain ----------
  let choosing = false;   // 「山を変える」を開いているか
  let choosingNext = false; // 登頂後の「次の山を選ぶ」を開いているか
  let nextTab = null;       // 次の山を選ぶときに見ている段階（null＝おすすめの段階）

  function draw(el) {
    el.innerHTML = '';
    const st = store.get();
    const key = weekKeyNow();
    const week = st.weeks[key];
    if (!mountains.length) {
      el.append(h('p', { class: 'empty' }, '山のデータを読み込めませんでした'));
      return;
    }
    if (week?.summitedAt && choosingNext) {
      const rec = nextMountainOf(st, week, mountains);
      const tiers = [...new Set(mountains.map((m) => m.tier || 1))].sort((a, b) => a - b);
      const tier = nextTab ?? nextTierOf(week, mountains);
      renderChooser(el, {
        h, state: st, tier, reason: 'next', tiers, excludeId: week.mountainId,
        onTier: (t) => { nextTab = t; draw(el); },
        lastName: mountainOf(week.mountainId)?.name || '',
        currentId: null, recommendedId: rec?.id, mountains, config,
        carry: Math.max(0, week.points - week.targetPoints),
        onPick: (id) => { choosingNext = false; nextTab = null; goNext(id); draw(el); },
        onCancel: () => { choosingNext = false; nextTab = null; draw(el); },
      });
      return;
    }
    if (!week || choosing) {
      const sug = suggestWeekTier(st, key, opts);
      const tier = week ? tierOfWeek(week, mountains) : sug.tier;
      const rec = defaultMountain(st, key, opts);
      renderChooser(el, {
        h, state: st, tier, reason: week ? 'keep' : sug.reason,
        lastName: sug.last ? (mountainOf(sug.last.mountainId)?.name || '') : '',
        currentId: week?.mountainId, recommendedId: week ? null : rec?.id,
        mountains, config,
        onPick: (id) => {
          store.update((d) => { chooseMountain(d, key, id, opts); syncWeek(d, key, { config, weekKeyOf: time.weekKey, now: time.now() }); });
          choosing = false;
          const m = mountainOf(id);
          ui.vibrate(20);
          bus.emit('dot:say', { text: `今週は${m.name}へ。いこう！`, mood: 'guide' });
          emitProgress(store.get().weeks[key]);
          draw(el);
        },
        onCancel: week ? () => { choosing = false; draw(el); } : null,
      });
      return;
    }
    const m = mountainOf(week.mountainId) || mountains[0];
    renderWeek(el, {
      h, state: st, week, mountain: m, mountains, config, now: time.now(),
      tally: weekTally(st, key, { config, weekKeyOf: time.weekKey }),
      onChange: () => { choosing = true; draw(el); },
      nextMountain: week.summitedAt ? nextMountainOf(st, week, mountains) : null,
      onNext: (id) => { goNext(id); },
      onChooseNext: () => { choosingNext = true; nextTab = null; draw(el); },
    });
  }

  router.register('mountain', {
    title: '山', icon: '▲', order: 30,
    render(el) {
      choosing = false;
      choosingNext = false;
      nextTab = null;
      sync();
      draw(el);
      let queued = false;
      const off = store.subscribe(() => {
        if (queued || choosing || choosingNext) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; draw(el); });
      });
      return off;
    },
  });
}
