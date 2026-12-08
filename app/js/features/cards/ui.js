// F07 見どころカード：画面部品（DOMを作るだけ。状態は持たない）
import { campLabel, cardOf, mapUrl, SUMMIT_CAMP } from './logic.js';

// 「地図で見る」リンク（新しいタブ。スマホではマップアプリが開く）
function mapLink(h, mountain, cls = 'btn cards-map') {
  const url = mapUrl(mountain);
  if (!url) return null;
  return h('a', { class: cls, href: url, target: '_blank', rel: 'noopener' }, '📍 地図で見る');
}

// カードを読むシート
export function cardSheet({ h, mountain, camp, onClose, onZukan }) {
  const card = cardOf(mountain, camp);
  const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 200); onClose?.(); };
  const back = h('div', { class: 'cards-back', onclick: close });
  const sheet = h('div', { class: 'cards-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${mountain.name}の見どころ` },
    h('div', { class: 'cards-grip' }),
    h('div', { class: 'cards-meta' },
      h('span', { class: 'cards-mname' }, mountain.name),
      h('span', { class: 'cards-camp' + (camp >= SUMMIT_CAMP ? ' summit' : '') }, campLabel(camp)),
      card?.tag ? h('span', { class: 'cards-tag' }, card.tag) : null,
    ),
    h('h2', { class: 'cards-title' }, card?.title || '見どころ'),
    h('p', { class: 'cards-body' }, card?.body || ''),
    h('div', { class: 'cards-actions' },
      mapLink(h, mountain, 'btn btn-primary cards-map'),
      onZukan ? h('button', { class: 'btn', onclick: () => { close(); onZukan(); } }, '図鑑を見る') : null,
      h('button', { class: 'btn', onclick: close }, '閉じる'),
    ),
  );
  const wrap = h('div', { class: 'cards-wrap' }, back, sheet);
  return wrap;
}

// 手に入れたことを知らせる小さなチップ（読むかは自由・数秒で消える）
export function cardChip({ h, mountain, camp, count = 1, onRead, onClose }) {
  const card = cardOf(mountain, camp);
  return h('div', { class: 'cards-chip', role: 'status' },
    h('button', { class: 'cards-chip-main', onclick: onRead },
      h('span', { class: 'cards-chip-icon' }, '❖'),
      h('span', { class: 'cards-chip-text' },
        h('small', {}, count > 1 ? `見どころカード ×${count}` : `見どころカード・${campLabel(camp)}`),
        h('b', {}, card?.title || mountain.name),
      ),
      h('span', { class: 'cards-chip-read' }, '読む'),
    ),
    h('button', { class: 'cards-chip-x', 'aria-label': '閉じる', onclick: onClose }, '×'),
  );
}

// 図鑑の画面
export function renderZukan(el, { h, summary, onOpen }) {
  el.innerHTML = '';
  const { entries, totalCards, gotCards, summited } = summary;
  el.append(
    h('div', { class: 'zukan-hero' },
      h('div', { class: 'zukan-eyebrow' }, 'MOUNTAIN ATLAS'),
      h('h1', { class: 'zukan-h1' }, '山の図鑑'),
      h('div', { class: 'zukan-stats' },
        stat(h, 'カード', gotCards, totalCards),
        stat(h, '登頂した山', summited, entries.length),
      ),
      h('div', { class: 'zukan-bar' }, h('span', { style: { width: `${totalCards ? (gotCards / totalCards) * 100 : 0}%` } })),
    ),
  );
  if (!entries.length) { el.append(h('p', { class: 'empty' }, '山のデータを読み込めませんでした')); return; }
  if (!gotCards) el.append(h('p', { class: 'zukan-hint muted' }, '週の山でキャンプに着くと、その山の見どころカードが手に入ります。'));

  let tier = null;
  for (const e of entries) {
    const m = e.mountain;
    if (m.tier !== tier) { tier = m.tier; el.append(h('div', { class: 'section-title' }, `段階 ${tier}`)); }
    const has = new Set(e.unlocked);
    const slots = (m.cards || []).slice().sort((a, b) => a.camp - b.camp).map((c) => has.has(c.camp)
      ? h('button', { class: 'zukan-slot got' + (c.camp >= SUMMIT_CAMP ? ' summit' : ''), onclick: () => onOpen(m, c.camp) },
          h('small', {}, c.tag || campLabel(c.camp)), h('span', {}, c.title))
      : h('div', { class: 'zukan-slot lock', 'aria-label': `${campLabel(c.camp)}（未入手）` },
          h('small', {}, campLabel(c.camp)), h('span', {}, '？')));
    el.append(h('section', { class: 'card zukan-m' + (has.size ? '' : ' dim') },
      h('div', { class: 'zukan-mhead' },
        h('div', {},
          h('div', { class: 'zukan-mname' }, m.name, e.climbs ? h('span', { class: 'zukan-badge' }, `登頂 ×${e.climbs}`) : null),
          h('div', { class: 'zukan-msub muted' }, `${m.region}・`, h('span', { class: 'num' }, m.elevation.toLocaleString()), 'm'),
        ),
        mapLink(h, m, 'zukan-map'),
      ),
      h('div', { class: 'zukan-slots' }, slots),
    ));
  }
  el.append(h('p', { class: 'zukan-note muted' }, '標高・位置：国土地理院「日本の主な山岳標高」より'));
}

function stat(h, label, a, b) {
  return h('div', { class: 'zukan-stat' },
    h('small', {}, label),
    h('div', {}, h('span', { class: 'num zukan-big' }, a), h('span', { class: 'num muted' }, ` / ${b}`)));
}
