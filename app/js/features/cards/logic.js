// F07 見どころカード：計算だけの純粋関数（テスト対象）
// カードの camp は 1〜5（5＝山頂）。F06 の campIndex は 0 始まり（0〜3＝キャンプ1〜4）。

export const SUMMIT_CAMP = 5;
export const CARD_BODY_MAX = 70;   // 3行に収まる目安（文字数）

// イベント → カード番号
export function campOfEvent(type, payload = {}) {
  if (type === 'mountain:summit') return SUMMIT_CAMP;
  if (type === 'mountain:camp' && Number.isInteger(payload.campIndex)) return payload.campIndex + 1;
  return null;
}

export function campLabel(camp) {
  return camp >= SUMMIT_CAMP ? '山頂' : `キャンプ${camp}`;
}

export function cardOf(mountain, camp) {
  return (mountain?.cards || []).find((c) => c.camp === camp) || null;
}

// Googleマップでその山の位置を開くURL（APIキー不要）
export function mapUrl(mountain) {
  if (!mountain || !Number.isFinite(mountain.lat) || !Number.isFinite(mountain.lng)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${mountain.lat},${mountain.lng}`;
}

// 手に入れたカード：週の記録（campsReached・summitedAt）と登頂記録から求める。保存データは増やさない。
// 戻り値：{ [mountainId]: Set<camp> }
export function unlockedCards(state) {
  const out = {};
  const add = (id, camp) => { if (!id) return; (out[id] ||= new Set()).add(camp); };
  for (const w of Object.values(state?.weeks || {})) {
    const n = Math.min(w.campsReached || 0, SUMMIT_CAMP);
    for (let c = 1; c <= n; c++) add(w.mountainId, c);
    if (w.summitedAt) for (let c = 1; c <= SUMMIT_CAMP; c++) add(w.mountainId, c);
  }
  for (const r of state?.mountains?.climbed || []) {
    for (let c = 1; c <= SUMMIT_CAMP; c++) add(r.mountainId, c);
  }
  return out;
}

// 図鑑の一覧（段階→標高の順）
export function zukanEntries(state, mountains) {
  const un = unlockedCards(state);
  const climbs = {};
  for (const r of state?.mountains?.climbed || []) climbs[r.mountainId] = (climbs[r.mountainId] || 0) + 1;
  const list = [...(mountains || [])].sort((a, b) => (a.tier - b.tier) || (a.elevation - b.elevation));
  const entries = list.map((m) => ({
    mountain: m,
    unlocked: [...(un[m.id] || [])].sort((a, b) => a - b),
    climbs: climbs[m.id] || 0,
  }));
  const totalCards = list.reduce((s, m) => s + (m.cards?.length || 0), 0);
  const gotCards = entries.reduce((s, e) => s + e.unlocked.filter((c) => cardOf(e.mountain, c)).length, 0);
  const summited = entries.filter((e) => e.climbs > 0).length;
  return { entries, totalCards, gotCards, summited };
}

// 山データの点検（テストと開発時に使う）。問題点の配列を返す（空なら合格）
export function checkMountain(m) {
  const errs = [];
  const at = (msg) => errs.push(`${m?.id || '?'}: ${msg}`);
  if (!m || typeof m.id !== 'string') { at('id がない'); return errs; }
  if (m.verified !== true) at('verified が true でない');
  if (!(m.lat >= -90 && m.lat <= 90) || !(m.lng >= -180 && m.lng <= 180)) at('緯度・経度が範囲外');
  if (!(m.elevation > 0)) at('標高がない');
  const cards = m.cards || [];
  if (cards.length !== SUMMIT_CAMP) at(`カードが${cards.length}枚（${SUMMIT_CAMP}枚必要）`);
  const camps = cards.map((c) => c.camp).sort((a, b) => a - b).join(',');
  if (camps !== '1,2,3,4,5') at(`camp の並びが不正（${camps}）`);
  for (const c of cards) {
    if (!c.title || !c.body) at(`camp ${c.camp} の title/body がない`);
    else if (c.body.length > CARD_BODY_MAX) at(`camp ${c.camp} の本文が長い（${c.body.length}字）`);
  }
  return errs;
}
