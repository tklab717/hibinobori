// F06 週の山：画面の部品（DOM を作るだけ。保存やイベントは index.js）
import {
  TIER_NAMES, campName, mountainShape, pointAt, polyUntil, seeded,
  progressRatio, altitudeOf, nextGoal, mountainsOfTier, tierOfWeek, daysLeftInWeek, nextTierOf,
} from './logic.js';

let svgSeq = 0;
const pts = (arr) => arr.map(([x, y]) => `${x},${y}`).join(' ');
const fmt = (n) => Number(n).toLocaleString('ja-JP');

/**
 * 山の絵（SVG文字列）
 * ratio: 0〜1（ドットの位置） / campsReached: 到達キャンプ数 / mini: 選択カード用の小さい絵
 */
export function mountainSvg(m, { ratio = 0, campsReached = 0, camps = [0.2, 0.4, 0.6, 0.8, 1], mini = false, summited = false } = {}) {
  const uid = `mt${++svgSeq}`;
  const shape = mountainShape(m.id);
  const back = mountainShape(`${m.id}:back`, { top: 90 });
  const rnd = seeded(`${m.id}:stars`);
  const stars = Array.from({ length: mini ? 6 : 16 }, () =>
    `<circle class="mt-star" cx="${Math.round(rnd() * 360)}" cy="${Math.round(rnd() * 120)}" r="${(0.6 + rnd() * 0.9).toFixed(1)}" style="animation-delay:${(rnd() * 3).toFixed(1)}s"/>`).join('');
  const snow = m.elevation >= 2500
    ? `<clipPath id="${uid}-clip"><polygon points="${pts(shape.ridge)}"/></clipPath>
       <rect class="mt-snow" x="0" y="0" width="360" height="${shape.peak[1] + 34}" clip-path="url(#${uid}-clip)"/>`
    : '';
  let trail = '', campMarks = '', dot = '', flag = '';
  if (!mini) {
    const climbed = polyUntil(shape.trail, ratio);
    trail = `<polyline class="mt-trail" points="${pts(shape.trail)}"/>
             <polyline class="mt-trail-on" points="${pts(climbed)}"/>`;
    campMarks = camps.slice(0, -1).map((c, i) => {
      const [x, y] = pointAt(shape.trail, c);
      const on = i < campsReached;
      return `<g class="mt-camp${on ? ' on' : ''}" transform="translate(${x} ${y})">
        <path d="M-6 3 L0 -7 L6 3 Z"/><text x="9" y="3">C${i + 1}</text></g>`;
    }).join('');
    const [dx, dy] = pointAt(shape.trail, ratio);
    dot = `<g class="mt-dot" transform="translate(${dx} ${dy - 9})"><g class="mt-dot-bob">
        <circle class="mt-dot-glow" r="13"/><circle class="mt-dot-body" r="7"/>
        <rect class="mt-dot-visor" x="-4.5" y="-3" width="9" height="4.4" rx="2.2"/>
        <circle class="mt-dot-eye" cx="-1.6" cy="-0.8" r="0.9"/><circle class="mt-dot-eye" cx="1.6" cy="-0.8" r="0.9"/>
      </g></g>`;
    const [px, py] = shape.peak;
    flag = `<g class="mt-flag${summited ? ' on' : ''}" transform="translate(${px} ${py})">
      <line x1="0" y1="0" x2="0" y2="-20"/><path d="M0 -20 L13 -15.5 L0 -11 Z"/></g>`;
  }
  return `<svg class="mt-svg${mini ? ' mini' : ''}" viewBox="0 0 360 240" role="img" aria-label="${m.name}">
    <defs>
      <linearGradient id="${uid}-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color:var(--bg)"/><stop offset="1" style="stop-color:var(--bg-2)"/></linearGradient>
      <linearGradient id="${uid}-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color:var(--surface-2)"/><stop offset="1" style="stop-color:var(--bg)"/></linearGradient>
      <linearGradient id="${uid}-edge" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" style="stop-color:var(--neon-cyan)"/><stop offset="1" style="stop-color:var(--neon-violet)"/></linearGradient>
    </defs>
    <rect width="360" height="240" fill="url(#${uid}-sky)"/>
    ${stars}
    <polygon class="mt-back" points="${pts(back.ridge)}"/>
    <polygon points="${pts(shape.ridge)}" fill="url(#${uid}-fill)"/>
    ${snow}
    <polyline class="mt-edge" points="${pts(shape.ridge.slice(1, -1))}" stroke="url(#${uid}-edge)"/>
    ${trail}${campMarks}${flag}${dot}
  </svg>`;
}

// 今週の山の画面
export function renderWeek(el, { h, state, week, tally, mountain, mountains, config, now, onChange, nextMountain, onNext, onChooseNext }) {
  const camps = config.CAMPS;
  const ratio = progressRatio(week.points, week.targetPoints);
  const alt = altitudeOf(mountain.elevation, week.points, week.targetPoints);
  const goal = nextGoal(week.points, week.targetPoints, camps);
  const summited = !!week.summitedAt;
  const tier = tierOfWeek(week, mountains);
  const days = daysLeftInWeek(now);

  const stage = h('div', { class: 'mt-stage' + (summited ? ' summited' : '') });
  stage.innerHTML = mountainSvg(mountain, { ratio, campsReached: week.campsReached, camps, summited });

  const bar = h('div', { class: 'mt-bar' },
    h('i', { style: `width:${(ratio * 100).toFixed(1)}%` }),
    camps.slice(0, -1).map((c, i) => h('span', { class: 'mt-tick' + (i < week.campsReached ? ' on' : ''), style: `left:${c * 100}%` })));

  const next = summited
    ? h('div', { class: 'mt-next done' }, '🚩 登頂！ ', h('b', {}, mountain.name), ' を制覇', week.points > week.targetPoints
      ? h('small', {}, `（${week.points - week.targetPoints}pt は次の山へ持ち越し）`) : null)
    : h('div', { class: 'mt-next' }, 'あと ', h('b', { class: 'num' }, `${goal.remain}pt`), ` で ${goal.name}`,
      h('small', {}, ` ・ 山頂まで ${week.targetPoints - week.points}pt`));

  const stat = (label, value, sub) => h('div', { class: 'mt-stat' }, h('b', { class: 'num' }, value, sub ? h('em', {}, sub) : null), h('small', {}, label));
  const stats = h('div', { class: 'mt-stats' },
    stat('撃破', `${tally.defeated}`, '体'),
    stat('クエスト', `${tally.quest}`, 'pt'),
    stat('計画ボーナス', `${tally.planBonus}`, 'pt'),
    stat('回復', `${tally.recoveryPoints}`, `/${config.RECOVERY_POINT_CAP}pt`));

  const climbed = (state.mountains.climbed || []).slice().reverse();
  const nameOf = (id) => mountains.find((m) => m.id === id)?.name || id;
  const log = climbed.length
    ? h('div', { class: 'mt-log' },
        h('div', { class: 'section-title' }, `登頂記録 ・ ${climbed.length}座`),
        climbed.slice(0, 5).map((c) => h('div', { class: 'mt-log-row' },
          h('span', {}, '🚩'), h('b', {}, nameOf(c.mountainId)), h('small', { class: 'muted' }, c.weekKey))))
    : null;

  el.append(h('div', { class: 'mt' },
    h('div', { class: 'mt-head' },
      h('div', {},
        h('div', { class: 'mt-kicker' }, `${(week.leg || 1) > 1 ? `今週${week.leg}座目` : '今週の山'} ・ 段階${tier} ${TIER_NAMES[tier] || ''}`),
        h('div', { class: 'mt-name' }, mountain.name, h('small', {}, mountain.region))),
      h('div', { class: 'mt-days' }, h('small', {}, '週の残り'), h('b', { class: 'num' }, days), h('small', {}, '日'))),
    stage,
    h('div', { class: 'mt-alt' },
      h('b', { class: 'num' }, fmt(alt)), h('span', {}, 'm'),
      h('small', { class: 'num' }, `/ ${fmt(mountain.elevation)} m`)),
    h('div', { class: 'mt-pts muted' }, h('b', { class: 'num' }, week.points), ` / ${week.targetPoints} pt`),
    bar,
    next,
    stats,
    summited && nextMountain ? h('div', { class: 'mt-go-next' },
      h('button', { class: 'btn btn-primary mt-next-btn', onclick: () => onNext(nextMountain.id) },
        h('span', { class: 'mt-next-kicker' }, `NEXT ・ 段階${nextTierOf(week, mountains)} ${TIER_NAMES[nextTierOf(week, mountains)] || ''}`),
        h('span', { class: 'mt-next-name' }, `▲ ${nextMountain.name} へ登る`),
        h('span', { class: 'mt-next-meta num' }, `${fmt(nextMountain.elevation)} m ・ ${nextMountain.region || ''}`)),
      h('button', { class: 'btn mt-change', onclick: onChooseNext }, '⇄ 次の山をほかの段階・山から選ぶ')) : null,
    !summited ? h('button', { class: 'btn mt-change', onclick: onChange }, '⇄ 同じ段階の別の山にする') : null,
    log,
  ));
}

const REASON = {
  first: (t) => `まずは低山から。1週間で ${t}pt 集めると登頂です`,
  up: (t, last) => `先週は${last}に登頂！ひとつ上の山へ進もう（目標 ${t}pt）`,
  again: (t, last) => `先週の${last}にもう一度挑めます。同じ段階のほかの山も選べます（目標 ${t}pt）`,
  keep: (t) => `同じ段階の山を旅しよう（目標 ${t}pt）`,
  next: (t, last, carry) => `${last}を制覇！好きな段階の山を選んで、このまま次へ（目標 ${t}pt${carry ? `・${carry}pt 持ち越し` : ''}）`,
};

// 山を選ぶ画面
export function renderChooser(el, { h, state, tier, reason, lastName, currentId, recommendedId, mountains, config, onPick, onCancel, carry = 0, tiers = null, onTier = null, excludeId = null }) {
  const list = mountainsOfTier(mountains, tier).filter((m) => m.id !== excludeId);
  const climbed = new Set((state.mountains.climbed || []).map((c) => c.mountainId));
  const level = state.player?.level || 1;
  const target = config.mountainTarget ? config.mountainTarget(tier, level) : config.WEEK_TARGET[tier];
  const diff = config.difficultyOf ? config.difficultyOf(tier, level) : null;
  const cards = list.map((m) => {
    const art = h('div', { class: 'mt-pick-art' });
    art.innerHTML = mountainSvg(m, { mini: true });
    const badges = [
      m.id === recommendedId ? h('span', { class: 'mt-badge rec' }, 'おすすめ') : null,
      m.id === currentId ? h('span', { class: 'mt-badge' }, '選択中') : null,
      climbed.has(m.id) ? h('span', { class: 'mt-badge done' }, '🚩 登頂済み') : null,
    ];
    return h('button', { class: 'mt-pick' + (m.id === recommendedId ? ' rec' : ''), onclick: () => onPick(m.id) },
      art,
      h('div', { class: 'mt-pick-body' },
        h('div', { class: 'mt-pick-badges' }, badges),
        h('div', { class: 'mt-pick-name' }, m.name),
        h('div', { class: 'mt-pick-meta muted' }, h('b', { class: 'num' }, `${fmt(m.elevation)} m`), ` ・ ${m.region}`),
        h('div', { class: 'mt-pick-need' }, '必要 ', h('b', { class: 'num' }, `${target}pt`))));
  });
  el.append(h('div', { class: 'mt mt-chooser' },
    h('div', { class: 'mt-kicker' }, `段階${tier} ${TIER_NAMES[tier] || ''}`),
    h('div', { class: 'mt-name' }, reason === 'next' ? '次の山を選ぼう' : onCancel ? '山を変える' : '今週の山を選ぼう'),
    h('p', { class: 'muted mt-reason' }, (REASON[reason] || REASON.keep)(target, lastName, carry)),
    diff ? h('div', { class: `mt-diff ${diff.key}` },
      h('span', { class: 'mt-diff-tag' }, diff.label),
      h('span', {}, `Lv${level} でこの段階は 必要 `, h('b', { class: 'num' }, `${target}pt`),
        diff.key === 'steep' || diff.key === 'hard' ? '（レベルが上がると少ないptで登れる）' : '')) : null,
    tiers && onTier ? h('div', { class: 'mt-tiers', role: 'tablist' }, tiers.map((t) =>
      h('button', { class: 'mt-tier' + (t === tier ? ' on' : ''), role: 'tab', 'aria-selected': String(t === tier), onclick: () => onTier(t) },
        h('b', { class: 'num' }, t), h('small', {}, TIER_NAMES[t] || ''),
        config.mountainTarget ? h('small', { class: 'num mt-tier-pt' }, `${config.mountainTarget(t, level)}pt`) : null))) : null,
    h('div', { class: 'mt-picks' }, cards),
    onCancel ? h('button', { class: 'btn mt-change', onclick: onCancel }, 'やめる') : null,
  ));
}

// 登頂の演出（どの画面にいても上に重ねる）
export function summitFx({ h, mountain, next, onView, onNext }) {
  const fx = h('div', { class: 'mt-fx', role: 'dialog', 'aria-label': '登頂' });
  const art = h('div', { class: 'mt-fx-art' });
  art.innerHTML = mountainSvg(mountain, { ratio: 1, campsReached: 5, summited: true });
  fx.append(
    h('div', { class: 'mt-fx-rays' }),
    h('div', { class: 'mt-fx-kicker' }, 'SUMMIT'),
    h('div', { class: 'mt-fx-title' }, '登頂！'),
    art,
    h('div', { class: 'mt-fx-name' }, mountain.name),
    h('div', { class: 'mt-fx-alt num' }, `${fmt(mountain.elevation)} m`),
    onNext && next
      ? h('button', { class: 'btn btn-primary mt-fx-btn', onclick: (e) => { e.stopPropagation(); onNext(); } }, `▲ 次の山へ（${next.name}）`)
      : null,
    h('button', { class: 'btn mt-fx-btn' + (onNext && next ? ' sub' : ' btn-primary'), onclick: (e) => { e.stopPropagation(); onView(); } }, '山を見る'),
  );
  return fx;
}
