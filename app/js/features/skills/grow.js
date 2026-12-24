// F13 積み上がりグラフ：1日（または1週間）1本の柱。前の日までの分の上に、その日の分が明るく乗っていく
import { growthSeries, weeklySeries, fmtMin, skillList } from './logic.js';

const SVG = 'http://www.w3.org/2000/svg';
const RANGES = [{ days: 14, label: '2週間' }, { days: 30, label: '30日' }, { days: 0, label: '全期間' }, { days: 'week', label: '週ごと' }];
const WEEK_COLS = 26;      // 週ごとの柱の最大数（半年）。表は全部の週を出す
const WEEK_ROWS = 8;       // 週の表で最初に見せる行数
const WD = ['日', '月', '火', '水', '木', '金', '土'];
let rangeDays = 30; // 画面を移っても選んだ期間を覚えておく（保存はしない）

function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

// 目盛りの間隔（分）。3〜4本に収まるきりのよい値
function tickStep(max) {
  const steps = [15, 30, 60, 120, 180, 300, 600, 1200, 1800, 3000, 6000, 12000, 30000, 60000];
  return steps.find((s) => max / s <= 4) || Math.ceil(max / 4 / 60000) * 60000;
}
const tickLabel = (m) => (m % 60 ? `${m}分` : `${m / 60}h`);
const md = (key) => { const [, m, d] = key.split('-').map(Number); return `${m}/${d}`; };

// skillId を渡すとその項目だけ、省略すると全項目を色分けで積む。記録がなければ null
export function growCard({ state, skillId, now, ui, time, animate = false }) {
  const { h } = ui;
  const order = [...skillList(state), ...skillList(state, { archived: true })].map((k) => k.id);
  if (!growthSeries(state, { skillId, days: 0, now, order }).points.length) return null;

  const colorOf = (id) => state.skills?.[id]?.color || 'other';
  const nameOf = (id) => state.skills?.[id]?.name || 'その他';
  const card = h('div', { class: 'sk-sec sk-grow card' });
  let allWeeks = false;

  function paint(anim) {
    card.innerHTML = '';
    const weekly = rangeDays === 'week';
    const series = weekly ? weeklySeries(state, { skillId, now, order }) : growthSeries(state, { skillId, days: rangeDays, now, order });
    const { ids, bucketDays } = series;
    const points = weekly ? series.points.slice(-WEEK_COLS) : series.points;
    const lastLabel = weekly ? '今週' : '今日';
    const n = points.length;
    const total = points[n - 1].total;
    let sel = n - 1;

    const W = 340, H = 180, pad = { l: 30, r: 6, t: 10, b: 20 };
    const step = tickStep(Math.max(total, 30));
    const max = Math.max(total, 30, step) * 1.04;
    const y = (m) => pad.t + (H - pad.t - pad.b) * (1 - m / max);
    const cw = (W - pad.l - pad.r) / n;
    const bw = Math.min(24, cw * 0.76);
    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`, class: 'sk-chart sk-grow-svg' + (anim ? ' anim' : ''), tabindex: '0', role: 'img',
      'aria-label': `積み上がりグラフ。${weekly ? '始めて' : md(points[0].start)}から${lastLabel}までに ${fmtMin(total)}`,
    });
    for (let m = 0; m <= max; m += step) {
      svg.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y(m), y2: y(m), class: 'sk-axis' }));
      const t = svgEl('text', { x: pad.l - 5, y: y(m) + 3, 'text-anchor': 'end', class: 'sk-lbl' });
      t.textContent = m ? tickLabel(m) : '0';
      svg.append(t);
    }
    const guide = svgEl('rect', { y: pad.t, width: cw, height: H - pad.t - pad.b, class: 'sk-grow-guide' });
    svg.append(guide);

    points.forEach((p, i) => {
      const g = svgEl('g', { class: 'sk-grow-col', style: `animation-delay:${Math.round((i / n) * 500)}ms` });
      const x = pad.l + i * cw + (cw - bw) / 2;
      let base = 0;
      p.parts.forEach((part) => {
        if (!part.cum) return;
        const gap = base ? 1 : 0; // 項目どうしのすき間
        const prev = part.cum - part.add;
        [[prev, 'old'], [part.add, 'new']].forEach(([min, kind], j) => {
          if (!min) return;
          const from = base + (j ? prev : 0);
          const cut = j && prev ? 0 : gap;
          g.append(svgEl('rect', {
            x, width: bw, y: y(from + min), height: Math.max(0.8, y(from) - y(from + min) - cut),
            class: `sk-grow-${kind} c-${colorOf(part.id)}`,
          }));
        });
        base += part.cum;
      });
      svg.append(g);
    });
    // 日付：右端は「今日」（週ごとは「今週」、ほかは週の始まりの月曜）。左へ等間隔に
    const every = Math.max(1, Math.ceil(n / 5));
    for (let i = n - 1; i >= 0; i -= every) {
      const last = i === n - 1;
      const t = svgEl('text', { x: last ? W - pad.r : pad.l + (i + 0.5) * cw, y: H - 5, 'text-anchor': last ? 'end' : 'middle', class: 'sk-lbl' });
      t.textContent = last ? lastLabel : md(weekly ? points[i].start : points[i].date);
      svg.append(t);
    }

    const read = h('div', { class: 'sk-grow-read', 'aria-live': 'polite' });
    const legend = h('div', { class: 'sk-grow-legend' });
    function select(i) {
      sel = Math.max(0, Math.min(n - 1, i));
      const p = points[sel];
      guide.setAttribute('x', pad.l + sel * cw);
      read.innerHTML = '';
      const day = sel === n - 1 ? lastLabel : weekly ? `${md(p.start)}〜${md(p.date)}の週` : `${md(p.date)}（${WD[time.parseDateKey(p.date).getDay()]}）`;
      const addLabel = weekly ? (sel === n - 1 ? '今週' : 'この週') : bucketDays > 1 ? `${md(p.start)}から` : sel === n - 1 ? '今日' : 'この日';
      read.append(
        h('span', { class: 'muted' }, `${day}まで`),
        h('b', { class: 'num' }, fmtMin(p.total)),
        h('span', { class: 'sk-grow-add' + (p.add ? ' up' : '') }, p.add ? `${addLabel} +${fmtMin(p.add)}` : ''));
      table?.querySelectorAll('tr[data-w]').forEach((r) => r.classList.toggle('on', r.dataset.w === p.start));
      if (skillId) return;
      legend.innerHTML = '';
      [...p.parts].reverse().forEach((part) => legend.append(h('div', { class: `c-${colorOf(part.id)}` },
        h('i'), h('span', {}, nameOf(part.id)),
        h('small', {}, part.add ? `+${fmtMin(part.add)}` : ''),
        h('b', { class: 'num' }, fmtMin(part.cum)))));
    }
    // 週の表：その週の時間と、その週までの積算。行をタップするとグラフの週も選ばれる
    let table = null;
    if (weekly) {
      const weeks = series.points.filter((p) => p.total > 0).reverse();
      const rows = allWeeks ? weeks : weeks.slice(0, WEEK_ROWS);
      table = h('div', {}, h('table', { class: 'sk-week-table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '週（月〜日）'), h('th', { scope: 'col' }, 'この週'), h('th', { scope: 'col' }, '積算'))),
        h('tbody', {}, rows.map((p) => h('tr', {
          'data-w': p.start,
          onclick: () => { const i = points.findIndex((q) => q.start === p.start); if (i >= 0) select(i); },
        }, h('th', { scope: 'row' }, `${md(p.start)}〜${md(p.date)}`, p === weeks[0] ? h('small', {}, '今週') : null),
        h('td', { class: 'num' + (p.add ? '' : ' zero') }, fmtMin(p.add)),
        h('td', { class: 'num' }, fmtMin(p.total)))))),
      weeks.length > WEEK_ROWS ? h('button', { type: 'button', class: 'sk-btn sk-week-more', onclick: () => { allWeeks = !allWeeks; paint(false); } },
        allWeeks ? '最近の週だけ見る' : `すべての週を見る（${weeks.length}週）`) : null);
    }
    const pick = (e) => {
      const r = svg.getBoundingClientRect();
      select(Math.floor((((e.clientX - r.left) / r.width) * W - pad.l) / cw));
    };
    svg.addEventListener('pointerdown', pick);
    svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
    svg.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) { e.preventDefault(); select(sel + d); }
    });

    card.append(
      h('div', { class: 'sk-sec-t' }, '積み上がり'),
      h('div', { class: 'sk-grow-range', role: 'group', 'aria-label': '期間' }, RANGES.map((r) => h('button', {
          type: 'button', class: r.days === rangeDays ? 'on' : '', 'aria-pressed': String(r.days === rangeDays),
          onclick: () => { rangeDays = r.days; allWeeks = false; paint(true); },
        }, r.label))),
      read, svg);
    if (ids.length && !skillId) card.append(legend);
    if (table) card.append(table);
    card.append(h('p', { class: 'sk-grow-note muted' },
      `${weekly ? '柱の高さは始めてからの積算' : rangeDays ? `直近${rangeDays}日で積んだ時間` : '始めてからの累計'}。明るい部分が${weekly ? 'その週' : bucketDays > 1 ? `その${bucketDays}日間` : 'その日'}に積んだ分`));
    select(sel);
  }

  paint(animate);
  return card;
}
