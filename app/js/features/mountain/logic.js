// F06 週の山：計算ロジック（純粋関数。DOM・store を触らない）
// 週ポイントは「その週に撃破したタスク」から毎回計算し直す。
// （イベントの取りこぼし・二重受信・リロードがあっても同じ結果になる）

export const TIER_NAMES = {
  1: '低山', 2: '中級', 3: '上級', 4: '3000m級', 5: '4000〜5000m級', 6: '6000m級', 7: '8000m峰',
};

// キャンプの呼び名（campIndex は 0 始まり。最後は山頂）
export function campName(index, total = 5) {
  return index >= total - 1 ? '山頂' : `キャンプ${index + 1}`;
}

// 1体ぶんのポイント（重さ＋計画ボーナス）。F02 の calcPoints と同じ式
export function taskPoints(task, config) {
  return (config.POINTS[task.weight] || 0) + (task.planned ? config.PLAN_BONUS : 0);
}

/**
 * その週の撃破を集計する。
 * weekKeyOf: Date -> 'YYYY-Www'（time.weekKey）
 * 回復クエストは週 config.RECOVERY_POINT_CAP まで。
 */
export function weekTally(state, weekKey, { config, weekKeyOf }) {
  let quest = 0, planBonus = 0, recoveryRaw = 0, defeated = 0, recovered = 0;
  for (const t of Object.values(state.tasks || {})) {
    if (t.status !== 'done' || !t.doneAt) continue;
    if (weekKeyOf(new Date(t.doneAt)) !== weekKey) continue;
    const p = taskPoints(t, config);
    if (t.kind === 'recovery') { recoveryRaw += p; recovered++; continue; }
    defeated++;
    quest += config.POINTS[t.weight] || 0;
    if (t.planned) planBonus += config.PLAN_BONUS;
  }
  const recoveryPoints = Math.min(recoveryRaw, config.RECOVERY_POINT_CAP);
  return { quest, planBonus, recoveryRaw, recoveryPoints, defeated, recovered, points: quest + planBonus + recoveryPoints };
}

// その段階の山の必要pt（いまのレベルで決まる。選んだ時点の値を週の記録に固定する）
export function targetFor(tier, state, config) {
  const level = state?.player?.level || 1;
  return config.mountainTarget ? config.mountainTarget(tier, level) : config.WEEK_TARGET[tier];
}

// 進み具合（0〜1）
export function progressRatio(points, targetPoints) {
  if (!targetPoints) return 0;
  return Math.max(0, Math.min(1, points / targetPoints));
}

// 標高 = 山の標高 × min(1, points / target)
export function altitudeOf(elevation, points, targetPoints) {
  return Math.round(elevation * progressRatio(points, targetPoints));
}

// 到達したキャンプの数（0〜camps.length）。最後まで着いたら登頂
export function campsReachedOf(points, targetPoints, camps) {
  if (!targetPoints) return 0;
  // 割合の小数誤差を避けるため、必要ポイントで比べる
  return camps.filter((c) => points >= Math.ceil(targetPoints * c - 1e-9)).length;
}

// 次のキャンプ（または山頂）まであと何ポイントか
export function nextGoal(points, targetPoints, camps) {
  const reached = campsReachedOf(points, targetPoints, camps);
  if (reached >= camps.length) return null;
  const need = Math.ceil(targetPoints * camps[reached] - 1e-9);
  return { index: reached, name: campName(reached, camps.length), remain: need - points, need };
}

export function mountainsOfTier(mountains, tier) {
  return (mountains || []).filter((m) => m.tier === tier);
}

export function maxTier(mountains) {
  return Math.max(1, ...(mountains || []).map((m) => m.tier || 1));
}

// weekKey より前で、いちばん新しい週の記録
export function lastWeekBefore(state, weekKey) {
  const keys = Object.keys(state.weeks || {}).filter((k) => k < weekKey && state.weeks[k]?.mountainId).sort();
  return keys.length ? state.weeks[keys[keys.length - 1]] : null;
}

/**
 * 今週の段階を提案する（少し上。下がらない）。
 * 山データにない段階は、収録されているいちばん上の段階にそろえる。
 * 戻り値：{ tier, reason: 'first' | 'up' | 'again' | 'keep', last }
 */
export function suggestWeekTier(state, weekKey, { mountains, config }) {
  const last = lastWeekBefore(state, weekKey);
  if (!last) return { tier: 1, reason: 'first', last: null };
  const lm = (mountains || []).find((m) => m.id === last.mountainId);
  const lastTier = lm?.tier || 1;
  // 必要ptはレベルで変わるので、登頂したかどうかで判断する
  const raw = config.suggestTier(lastTier, last.summitedAt ? Infinity : 0);
  const tier = Math.max(1, Math.min(raw, maxTier(mountains)));
  let reason = 'keep';
  if (tier > lastTier) reason = 'up';
  else if (!last.summitedAt) reason = 'again';
  return { tier, reason, last };
}

// その段階の中で最初に勧める山（再挑戦なら同じ山、そうでなければまだ登っていない山）
export function defaultMountain(state, weekKey, { mountains, config }) {
  const sug = suggestWeekTier(state, weekKey, { mountains, config });
  const list = mountainsOfTier(mountains, sug.tier);
  if (!list.length) return null;
  if (sug.reason === 'again' && list.some((m) => m.id === sug.last.mountainId)) {
    return list.find((m) => m.id === sug.last.mountainId);
  }
  const climbed = new Set((state.mountains?.climbed || []).map((c) => c.mountainId));
  return list.find((m) => !climbed.has(m.id)) || list[0];
}

/**
 * 今週の山を決める（下書きを書き換える）。すでに決まっていれば山だけ差し替える。
 * 選べるのは提案された段階の山だけ。登頂後は変えられない。
 */
export function chooseMountain(draft, weekKey, mountainId, { mountains, config }) {
  const m = (mountains || []).find((x) => x.id === mountainId);
  if (!m) throw new Error('山が見つかりません');
  const existing = draft.weeks[weekKey];
  if (existing?.summitedAt) throw new Error('登頂した週は山を変えられません');
  const sug = suggestWeekTier(draft, weekKey, { mountains, config });
  const tier = existing ? tierOfWeek(existing, mountains) : sug.tier;
  if (m.tier !== tier) throw new Error('この週の段階の山ではありません');
  if (existing) {
    existing.mountainId = m.id;
  } else {
    draft.weeks[weekKey] = {
      weekKey, mountainId: m.id, targetPoints: targetFor(tier, draft, config),
      points: 0, campsReached: 0, summitedAt: null, recoveryPoints: 0,
    };
  }
  draft.mountains.currentId = m.id;
  return draft.weeks[weekKey];
}

export function tierOfWeek(week, mountains) {
  return (mountains || []).find((m) => m.id === week?.mountainId)?.tier || 1;
}

// 週の記録がなければ、おすすめの山で作る（山を選ぶ前に撃破したとき用）
export function ensureWeek(draft, weekKey, { mountains, config }) {
  if (draft.weeks[weekKey]) return draft.weeks[weekKey];
  const m = defaultMountain(draft, weekKey, { mountains, config });
  if (!m) return null;
  return chooseMountain(draft, weekKey, m.id, { mountains, config });
}

/**
 * 週の記録を撃破の集計に合わせて更新する（下書きを書き換える）。
 * 戻り値：{ week, tally, changed, newCamps: [campIndex…], summited }
 *   newCamps は新しく着いたキャンプ（山頂は含めない＝ summited で知らせる）
 */
export function syncWeek(draft, weekKey, { config, weekKeyOf, now }) {
  const week = draft.weeks[weekKey];
  if (!week) return { week: null, tally: null, changed: false, newCamps: [], summited: false };
  const tally = weekTally(draft, weekKey, { config, weekKeyOf });
  const camps = config.CAMPS;
  const before = { points: week.points, campsReached: week.campsReached || 0 };
  // 同じ週の2座目以降は、前の山までに使ったポイント（basePoints）を引いた分が今の山の進み
  const legPoints = Math.max(0, tally.points - (week.basePoints || 0));
  const reached = campsReachedOf(legPoints, week.targetPoints, camps);
  week.points = legPoints;
  week.weekPoints = tally.points;
  week.recoveryPoints = tally.recoveryPoints;
  week.campsReached = reached;
  const newCamps = [];
  for (let i = before.campsReached; i < Math.min(reached, camps.length - 1); i++) newCamps.push(i);
  let summited = false;
  if (reached >= camps.length && !week.summitedAt) {
    week.summitedAt = (now || new Date()).toISOString();
    draft.mountains.climbed = draft.mountains.climbed || [];
    const leg = week.leg || 1;
    if (!draft.mountains.climbed.some((c) => c.weekKey === weekKey && (c.leg || 1) === leg)) {
      draft.mountains.climbed.push({ mountainId: week.mountainId, weekKey, summitedAt: week.summitedAt, leg });
    }
    summited = true;
  }
  return { week, tally, changed: before.points !== week.points, newCamps, summited };
}

// ---------- 登頂したら、同じ週のうちに次の山へ ----------

// 次の山の段階（ひとつ上。収録のいちばん上で止まる）
export function nextTierOf(week, mountains) {
  return Math.min(tierOfWeek(week, mountains) + 1, maxTier(mountains));
}

// 次の山のおすすめ（次の段階で、まだ登っていない山。なければその段階の最初の山）
export function nextMountainOf(state, week, mountains) {
  const list = mountainsOfTier(mountains, nextTierOf(week, mountains));
  if (!list.length) return null;
  const climbed = new Set((state.mountains?.climbed || []).map((c) => c.mountainId));
  return list.find((m) => !climbed.has(m.id) && m.id !== week.mountainId) || list.find((m) => m.id !== week.mountainId) || list[0];
}

/**
 * 登頂した週に、次の山へ進む（下書きを書き換える）。
 * 目標を超えた分のポイントは次の山へ持ち越す（basePoints を前の山の目標ぶん進める）。
 * mountainId を省くとおすすめの山（ひとつ上の段階）。どの段階の山でも選べる（いま登頂した山は除く）。
 * 目標ポイントは選んだ山の段階のもの。
 */
export function advanceMountain(draft, weekKey, mountainId, { mountains, config }) {
  const week = draft.weeks[weekKey];
  if (!week?.summitedAt) throw new Error('登頂してから次の山へ進めます');
  const m = mountainId
    ? (mountains || []).find((x) => x.id === mountainId)
    : nextMountainOf(draft, week, mountains);
  if (!m) throw new Error('山が見つかりません');
  if (m.id === week.mountainId) throw new Error('いま登頂した山です');
  const tier = m.tier || 1;
  week.basePoints = (week.basePoints || 0) + week.targetPoints;
  week.leg = (week.leg || 1) + 1;
  week.mountainId = m.id;
  week.targetPoints = targetFor(tier, draft, config);
  week.points = 0;
  week.campsReached = 0;
  week.summitedAt = null;
  draft.mountains.currentId = m.id;
  return week;
}

// 週の残り日数（今日を含む。日曜なら1）
export function daysLeftInWeek(now) {
  const dow = (now.getDay() + 6) % 7; // 月曜=0
  return 7 - dow;
}

// ---------- 山の絵（SVG の座標計算） ----------

// 文字列から決まった乱数列を作る（同じ山は毎回同じ形）
export function seeded(str) {
  let h = 2166136261;
  for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

/**
 * 山のシルエットと登山道の折れ線を作る。
 * 戻り値：{ ridge: [[x,y]…], trail: [[x,y]…], peak: [x,y] }
 */
export function mountainShape(id, { w = 360, h = 240, base = 226, top = 46 } = {}) {
  const rnd = seeded(id);
  const peakX = w / 2 + (rnd() - 0.5) * 50;
  const peak = [peakX, top];
  const halfW = w * 0.47;
  const left = [[0, base + 6], [peakX - halfW, base]];
  const right = [[peakX + halfW, base], [w, base + 6]];
  // 稜線：山頂から左右へ、少しずつ高さを下げながら凸凹をつける
  const side = (dir) => {
    const pts = [];
    const n = 4;
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      const x = peakX + dir * halfW * t;
      const y = top + (base - top) * t + (rnd() - 0.4) * 18;
      pts.push([x, Math.min(base - 4, y)]);
    }
    return pts;
  };
  const l = side(-1).reverse();
  const r = side(1);
  const ridge = [...left, ...l, peak, ...r, ...right].map(([x, y]) => [round1(x), round1(y)]);
  // 登山道：ふもとから山頂へジグザグ
  const steps = 6;
  const trail = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const y = base - 8 - (base - 8 - top - 6) * t;
    const width = halfW * (1 - t) * 0.55;
    const x = k === steps ? peakX : peakX + (k % 2 === 0 ? -1 : 1) * width * (0.7 + rnd() * 0.3);
    trail.push([round1(x), round1(k === steps ? top + 6 : y)]);
  }
  return { ridge, trail, peak: [round1(peakX), top] };
}

const round1 = (v) => Math.round(v * 10) / 10;

// 折れ線の長さに沿って t（0〜1）の位置の点
export function pointAt(poly, t) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < poly.length; i++) {
    const len = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    segs.push(len); total += len;
  }
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const r = segs[i] ? Math.min(1, d / segs[i]) : 0;
      const [x0, y0] = poly[i]; const [x1, y1] = poly[i + 1];
      return [round1(x0 + (x1 - x0) * r), round1(y0 + (y1 - y0) * r)];
    }
    d -= segs[i];
  }
  return poly[poly.length - 1];
}

// 折れ線を t までで切った部分
export function polyUntil(poly, t) {
  if (t <= 0) return [poly[0]];
  const end = pointAt(poly, t);
  const segs = [];
  let total = 0;
  for (let i = 1; i < poly.length; i++) {
    const len = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    segs.push(len); total += len;
  }
  let d = Math.min(1, t) * total;
  const out = [poly[0]];
  for (let i = 0; i < segs.length; i++) {
    if (d > segs[i]) { out.push(poly[i + 1]); d -= segs[i]; } else break;
  }
  out.push(end);
  return out;
}
