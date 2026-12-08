// F05 夜のリザルト・連続記録
// 仕様: docs/features/F05-result.md
// このフォルダは F05 の担当セッションだけが編集する。
// 他の機能とは bus のイベントでつながる（docs/architecture.md のイベント表）。
//
// 発行：day:closed { date, result }（「今日を締める」を押したとき。締め忘れの自動締めでは発行しない）
// 購読：task:defeated / recovery:done（締めた後の撃破をその日のリザルトに反映）
import { closeDay, autoClose, resultDayKey, dateKeyOf } from './logic.js';
import { buildResult, mountTimeline, animateRing, fmtDate } from './ui.js';

function loadCss() {
  if (document.querySelector('link[data-feature="result"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./result.css', import.meta.url).href;
  link.dataset.feature = 'result';
  document.head.appendChild(link);
}

export function init({ store, bus, router, time, config, ui }) {
  loadCss();
  const opts = () => ({ config, now: time.now(), weekKeyOf: time.weekKey });
  const liveDay = () => resultDayKey(time.now(), config);

  // ---------- 締め忘れた日を自動で締める（起動時・画面に戻ったとき） ----------
  function catchUp() {
    const today = liveDay();
    let closed = [];
    const st = store.get();
    const pending = Object.entries(st.days || {}).some(([k, d]) => k < today && !d.closed)
      || Object.values(st.tasks || {}).some((t) => t.status === 'done' && t.doneAt && dateKeyOf(new Date(t.doneAt)) < today
        && !st.days?.[dateKeyOf(new Date(t.doneAt))]?.closed);
    if (!pending) return;
    store.update((d) => { closed = autoClose(d, today, opts()); });
    const last = closed.filter((c) => c.result.defeated > 0 || c.result.awakeMin > 0).pop();
    if (last) setTimeout(() => ui.toast(`${fmtDate(last.date, { short: true })}のリザルトを記録しました（ランク${last.result.rank}）`), 2600);
  }
  bus.on('app:ready', catchUp);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') catchUp(); });

  // ---------- 締めた後の撃破を反映 ----------
  function refreshFor(task) {
    if (!task) return;
    // 撃破を保存し終えてから読む
    setTimeout(() => {
      const t = store.get().tasks?.[task.id] || task;
      const date = t.doneAt ? dateKeyOf(new Date(t.doneAt)) : t.date;
      if (!store.get().days?.[date]?.closed) return;
      let r;
      store.update((d) => { r = closeDay(d, date, opts()); });
      if (r?.ticketDays?.length) bus.emit('dot:say', { text: '休息チケットで連続記録キープ！', mood: 'joy' });
    }, 0);
  }
  bus.on('task:defeated', ({ task }) => refreshFor(task));
  bus.on('recovery:done', ({ task }) => refreshFor(task));

  // ---------- 今日を締める ----------
  function closeToday(date) {
    let r;
    store.update((d) => { r = closeDay(d, date, opts()); });
    if (!r) return;
    ui.sound('summit');
    ui.vibrate([20, 40, 80]);
    if (r.firstClose) bus.emit('day:closed', { date, result: r.result });
    if (r.ticketDays.length) setTimeout(() => bus.emit('dot:say', { text: '休息チケットで連続記録キープ！', mood: 'joy' }), 2200);
    return r;
  }

  // ---------- 画面 ----------
  router.register('result', {
    title: '記録', icon: '★', order: 40,
    render(el) {
      let viewDate = null;            // null＝今日（締める日）
      let offTimeline = () => {};
      let tlOpen = null;
      let stamp = false;
      let pending = false;

      const draw = (animate) => {
        const date = viewDate || liveDay();
        const prev = el.querySelector('.rs-tl-box');
        if (prev) tlOpen = prev.open;
        const scroll = el.querySelector('.rs-tl')?.scrollTop;
        offTimeline();
        el.innerHTML = '';
        const root = buildResult(store.get(), {
          date, today: time.dateKey(time.now()), now: time.now(), config, weekKeyOf: time.weekKey, liveDay: liveDay(),
        });
        el.appendChild(root);
        const box = root.querySelector('.rs-tl-box');
        if (tlOpen != null && !animate) box.open = tlOpen;
        const tl = root.querySelector('.rs-tl');
        offTimeline = mountTimeline(tl, date);
        if (scroll != null && !animate) requestAnimationFrame(() => { tl.scrollTop = scroll; });
        if (animate) animateRing(root);
        else { const fg = root.querySelector('.rs-ring-fg'); if (fg) { fg.style.transition = 'none'; fg.style.strokeDashoffset = fg.dataset.offset; } }
        if (stamp) { root.querySelector('.rs-hero')?.classList.add('stamp'); stamp = false; }
      };

      const onClick = (e) => {
        const b = e.target.closest('[data-act],[data-date]');
        if (!b) return;
        if (b.dataset.act === 'close') {
          stamp = true;
          closeToday(liveDay());
          draw(true);
        } else if (b.dataset.act === 'today') {
          viewDate = null; draw(true); window.scrollTo(0, 0);
        } else if (b.dataset.date) {
          viewDate = b.dataset.date === liveDay() ? null : b.dataset.date;
          tlOpen = null; draw(true); window.scrollTo(0, 0);
        }
      };
      el.addEventListener('click', onClick);

      catchUp();
      draw(true);
      // 状態が変わったら描き直す（まとめて1回）
      const off = store.subscribe(() => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => { pending = false; draw(false); });
      });
      return () => { off(); offTimeline(); el.removeEventListener('click', onClick); };
    },
  });
}
