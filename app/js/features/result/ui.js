// F05 夜のリザルト：画面の描画
import { computeResult, liveStreak, history, resultDayKey, parseKey } from './logic.js';
import { renderTimeline, PX_PER_MIN } from '../daymap/timeline.js';

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const RANK_LINE = {
  S: '最高の1日。自分で決めた時間を生きた',
  A: 'いい1日。ほとんどの時間を自分で選べた',
  B: 'おつかれさま。明日はひとつ、置いてみよう',
};
const NEXT_RANK = { A: ['S', 0.8], B: ['A', 0.6] };

const pct = (r) => (r == null ? '—' : String(Math.round(r * 100)));
export function fmtDate(key, { short = false } = {}) {
  const d = parseKey(key);
  return short ? `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）` : `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
}
export function fmtMin(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r}分`;
  return r ? `${h}時間${r}分` : `${h}時間`;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 意図した時間のリング（SVG）
function ring(ratio, rank) {
  const r = 70, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio || 0));
  return `
  <svg class="rs-ring" viewBox="0 0 180 180" aria-hidden="true">
    <defs>
      <linearGradient id="rsGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="var(--neon-cyan)"/><stop offset="1" stop-color="var(--neon-violet)"/>
      </linearGradient>
    </defs>
    <circle cx="90" cy="90" r="${r}" class="rs-ring-bg"/>
    ${[0.6, 0.8].map((t) => {
      const a = -Math.PI / 2 + t * 2 * Math.PI;
      return `<line class="rs-ring-tick" x1="${90 + (r - 10) * Math.cos(a)}" y1="${90 + (r - 10) * Math.sin(a)}" x2="${90 + (r + 10) * Math.cos(a)}" y2="${90 + (r + 10) * Math.sin(a)}"/>`;
    }).join('')}
    <circle cx="90" cy="90" r="${r}" class="rs-ring-fg rank-${rank}" stroke-dasharray="${c}" stroke-dashoffset="${c}"
      data-offset="${c * (1 - v)}" transform="rotate(-90 90 90)"/>
  </svg>`;
}

function metric({ label, value, unit, sub, cls = '' }) {
  return `<div class="rs-metric ${cls}">
    <div class="rs-metric-label">${label}</div>
    <div class="rs-metric-val"><span class="num">${value}</span><small>${unit || ''}</small></div>
    <div class="rs-metric-sub">${sub || ''}</div>
  </div>`;
}

/**
 * 画面を描く。state は今の状態、view は { date }（見ている日）
 * 戻り値：要素（リスナーは呼び出し側で付ける）
 */
export function buildResult(state, { date, today, now, config, weekKeyOf, liveDay }) {
  const day = state.days?.[date];
  const isLive = date === liveDay;
  const closed = !!day?.closed;
  // 締めた過去の日は保存した結果、締める前の日・今日は今の状態から計算
  const res = isLive || !day?.result ? computeResult(state, date, { config, now }) : day.result;
  const st = liveStreak(state, today, { config, weekKeyOf });
  const hist = history(state, { limit: 30 });
  const next = NEXT_RANK[res.rank];
  const gap = next ? Math.max(1, Math.ceil((next[1] - res.intendedRatio) * 100)) : 0;

  const root = document.createElement('div');
  root.className = 'rs';
  root.innerHTML = `
  ${!isLive ? `<button class="rs-back" data-act="today">‹ ${fmtDate(liveDay, { short: true })}に戻る</button>` : ''}
  <section class="rs-hero rank-${res.rank}${closed ? ' is-closed' : ''}">
    <div class="rs-date">${fmtDate(date)}のリザルト${closed ? '<span class="rs-closed-chip">締め済み</span>' : ''}</div>
    <div class="rs-ring-wrap">
      ${ring(res.intendedRatio, res.rank)}
      <div class="rs-rank-box">
        <div class="rs-rank num">${res.rank}</div>
        <div class="rs-rank-cap">RANK</div>
      </div>
    </div>
    <div class="rs-main"><span class="num rs-main-num">${pct(res.intendedRatio)}</span><span class="rs-main-unit">%</span></div>
    <div class="rs-main-label">意図した時間</div>
    <div class="rs-main-sub">${res.awakeMin ? `起きていた ${fmtMin(res.awakeMin)} のうち <b>${fmtMin(res.intendedMin)}</b>` : 'まだ評価する時間がありません'}</div>
    <div class="rs-line">${RANK_LINE[res.rank]}</div>
    ${next && isLive && !closed ? `<div class="rs-next">${next[0]} まで あと <b class="num">${gap}</b>%（なんとなく過ぎた時間を予定や余白に）</div>` : ''}
  </section>

  <section class="rs-metrics">
    ${metric({ label: '撃破', value: res.defeated, unit: '体', sub: `<b class="num">${res.points}</b> pt${res.inTime ? `・時間内 ${res.inTime}` : ''}`, cls: 'm-defeat' })}
    ${metric({ label: '計画の達成率', value: pct(res.planRate), unit: res.planRate == null ? '' : '%', sub: res.placed ? `置いた ${res.placed} 件中 ${res.placedDone} 件` : res.planRate == null ? 'マップに置くと記録' : '', cls: 'm-plan' })}
    ${metric({ label: '回復スコア', value: res.recoveryScore, unit: '', sub: [res.sleepH != null && `睡眠${res.sleepH}h`, res.restMin != null && `休憩${res.restMin}分`].filter(Boolean).join('・'), cls: 'm-rec' })}
  </section>

  ${isLive ? `
  <section class="rs-streak${st.streak ? '' : ' zero'}">
    <div class="rs-flame" aria-hidden="true">🔥</div>
    <div class="rs-streak-main">
      <div><span class="num rs-streak-num">${st.streak}</span><span class="rs-streak-unit">日連続</span></div>
      <div class="rs-streak-sub">${streakLine(st)}</div>
    </div>
    <div class="rs-ticket" title="休息チケット">
      <div class="rs-ticket-icon">🎫</div>
      <div class="num">${st.ticketsLeft}/${config.REST_TICKETS_PER_WEEK}</div>
    </div>
  </section>
  ${closed
    ? `<div class="rs-done">🌙 締めました。このあとの撃破も自動で反映</div>`
    : `<button class="btn btn-primary btn-big rs-close" data-act="close">🌙 今日を締める</button>
       <div class="rs-close-hint">締め忘れても、翌日の起動時に自動で締めます</div>`}
  ` : ''}

  <details class="rs-tl-box" ${isLive ? '' : 'open'}>
    <summary>予定と実績のタイムライン <small>グレー＝なんとなく過ぎた時間（${fmtMin(res.idleMin || 0)}）</small></summary>
    <div class="rs-tl"></div>
  </details>

  <h3 class="section-title">これまでの記録</h3>
  ${hist.length ? `<ul class="rs-hist">${hist.map((h) => `
    <li><button class="rs-hist-row${h.date === date ? ' on' : ''}" data-date="${esc(h.date)}">
      <span class="rs-hist-date">${fmtDate(h.date, { short: true })}</span>
      <span class="rs-chip rank-${h.rank}">${h.rank}</span>
      <span class="rs-hist-val"><span class="num">${pct(h.intendedRatio)}</span>%</span>
      <span class="rs-hist-def">⚔ <span class="num">${h.defeated}</span></span>
      <span class="rs-hist-tk">${h.restTicket ? '🎫' : ''}</span>
    </button></li>`).join('')}</ul>`
    : '<p class="empty">締めた日がここに並びます</p>'}
  `;
  return root;
}

function streakLine(st) {
  if (!st.streak && !st.keep) return '今日1体倒して、また始めよう';
  if (!st.streak) return '今日1体倒すと連続記録スタート';
  if (st.activeToday) return st.ticketDays?.length ? '休息チケットでつながった！' : '今日も登った。記録更新';
  return st.ticketsLeft > 0 ? '今日休んでも、休息チケットで続く' : '今日1体倒すと記録が伸びる';
}

// タイムラインを置く。予定と実績の2列（F03）。解除関数を返す
export function mountTimeline(el, date) {
  try {
    const off = renderTimeline(el, { date, mode: 'compare' });
    // 朝6時あたりから見せる
    requestAnimationFrame(() => { el.scrollTop = Math.round(6 * 60 * PX_PER_MIN); });
    return off;
  } catch (e) {
    console.warn('[result] タイムラインを表示できません', e);
    el.innerHTML = '<p class="empty">タイムラインを表示できません</p>';
    return () => {};
  }
}

// リングを伸ばすアニメーション
export function animateRing(root) {
  const fg = root.querySelector('.rs-ring-fg');
  if (!fg) return;
  requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = fg.dataset.offset; }));
}

export { resultDayKey };
