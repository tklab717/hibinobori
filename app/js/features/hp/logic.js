// F04 HPの計算（純粋関数）。store や DOM には触らない。テスト: tests/hp.test.js
//
// ルール（docs/features/F04-hp.md）
// - クエストを撃破すると HP_COST[weight] 減る（下限0。0でも戦える＝罰にしない）
// - 回復クエスト：休憩 +HP_REST、食事 +HP_MEAL（上限 hpMax）
// - 睡眠：SLEEP_GOAL_H 時間以上なら朝に満タン。足りなければその日の hpMax を HP_MAX_PENALTY だけ下げて満タン
//   （減点ではなく上限の調整。睡眠が分からない日は責めずに満タン）
// - NAP_MAX_H 時間未満の睡眠は「仮眠」＝休憩と同じ回復
// - 1日の切り替えは HP_DAY_START_H 時（深夜0時ではない。夜ふかし中に日付が変わっても朝の判定をしない）

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// HPの「日付」。HP_DAY_START_H 時より前は前日扱い
export function hpDayKey(now, { config, dateKey }) {
  const d = new Date(now);
  d.setHours(d.getHours() - (config.HP_DAY_START_H || 0));
  return dateKey(d);
}

// 撃破で減るHP
export function costOf(task, config) {
  if (!task || task.kind === 'recovery') return 0;
  return config.HP_COST[task.weight] ?? config.HP_COST.M;
}

// 回復クエストで戻るHP（睡眠は別扱いなので null）
export function recoveryGainOf(kind, config) {
  if (kind === 'meal') return config.HP_MEAL;
  if (kind === 'sleep') return null;
  return config.HP_REST; // rest・種類なし
}

// HPを増減する。戻り値 { hp, hpMax, delta }
export function applyDelta(player, amount) {
  const hpMax = player.hpMax || 100;
  const before = clamp(player.hp ?? hpMax, 0, hpMax);
  const hp = clamp(before + amount, 0, hpMax);
  return { hp, hpMax, delta: hp - before };
}

// 睡眠時間（時間）から、その日の上限とHPを決める。sleepH が null（不明）なら満タン
export function morningHp(sleepH, config) {
  const short = sleepH != null && sleepH < config.SLEEP_GOAL_H;
  const hpMax = short ? config.HP_MAX - config.HP_MAX_PENALTY : config.HP_MAX;
  return { hpMax, hp: hpMax, short };
}

// 本格的な睡眠か（仮眠ではないか）
export const isMainSleep = (hours, config) => hours >= (config.NAP_MAX_H || 0);

// タスクの戦った時間（時間）。中断前の秒数も足す
export function taskHours(task) {
  if (!task || !task.startedAt || !task.doneAt) return 0;
  const sec = (task.pausedSec || 0) + (new Date(task.doneAt) - new Date(task.startedAt)) / 1000;
  return Math.max(0, sec / 3600);
}

// 寝た〜起きたの時間（時間）
export function spanHours(start, end) {
  return Math.max(0, (new Date(end) - new Date(start)) / 3600000);
}

// 1日マップの睡眠ブロックから昨夜の睡眠時間を見積もる（記録がないときの代わり）
// 前日の夕方以降（12:00〜）と当日の朝（〜12:00）の sleep ブロックを足す。どちらもなければ null
export function sleepHoursFromBlocks(state, todayKey, prevKey, { minutesOf }) {
  const len = (b) => {
    const s = minutesOf(b.start);
    const e = b.end === '24:00' ? 1440 : minutesOf(b.end);
    return Math.max(0, e - s);
  };
  const noon = 12 * 60;
  const prev = state.days?.[prevKey]?.blocks || [];
  const today = state.days?.[todayKey]?.blocks || [];
  const night = prev.filter((b) => b.type === 'sleep' && minutesOf(b.start) >= noon);
  const morning = today.filter((b) => b.type === 'sleep' && minutesOf(b.start) < noon);
  if (!night.length && !morning.length) return null;
  const min = [...night, ...morning].reduce((a, b) => a + len(b), 0);
  return min > 0 ? min / 60 : null;
}

// 朝の判定が必要か（その日の判定がまだで、寝ている途中でもない）
export function needsMorning(player, dayKey) {
  return player.hpDate !== dayKey;
}

// 寝たまま放置された記録は捨てる（この時間を超えたら無効）
export const SLEEP_STALE_H = 16;
export function sleepingNow(player, now) {
  if (!player.sleepStartAt) return false;
  return spanHours(player.sleepStartAt, now) < SLEEP_STALE_H;
}

// 表示用：HPの割合と色の段階
export function hpLevel(hp, hpMax) {
  const r = hpMax > 0 ? hp / hpMax : 0;
  if (r <= 0) return { ratio: 0, tone: 'empty' };
  if (r <= 0.3) return { ratio: r, tone: 'low' };
  if (r <= 0.6) return { ratio: r, tone: 'mid' };
  return { ratio: r, tone: 'high' };
}

// '6時間12分'
export function fmtHours(h) {
  if (h == null) return '—';
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}時間${String(m % 60).padStart(2, '0')}分`;
}

// ---------- 状態の書き換え（store.update の下書きに使う） ----------
// どれも draft.player を書き換え、発行すべきイベントの中身を返す。

// 撃破・回復クエスト完了。戻り値 { hpChanged: {hp,hpMax,delta,reason}|null, recovery: {kind}|null, sleep: {...}|null }
export function onDefeated(draft, task, { config, now, dateKey }) {
  const p = draft.player;
  if (task.kind !== 'recovery') {
    const r = applyDelta(p, -costOf(task, config));
    p.hp = r.hp;
    return { hpChanged: { ...r, reason: 'defeat' }, recovery: null, sleep: null };
  }
  const kind = task.recoveryKind || 'rest';
  if (kind === 'sleep') {
    const sleep = recordSleep(draft, taskHours(task), task.startedAt, task.doneAt || now.toISOString(), { config, now, dateKey });
    return { hpChanged: sleep.hpChanged, recovery: { kind }, sleep };
  }
  const r = applyDelta(p, recoveryGainOf(kind, config));
  p.hp = r.hp;
  return { hpChanged: { ...r, reason: kind }, recovery: { kind }, sleep: null };
}

// 睡眠を記録する。本格的な睡眠なら朝の判定（上限と満タン）、短ければ仮眠として休憩と同じ回復
export function recordSleep(draft, hours, start, end, { config, now, dateKey }) {
  const p = draft.player;
  const before = p.hp ?? p.hpMax;
  p.sleepStartAt = null;
  if (!isMainSleep(hours, config)) {
    const r = applyDelta(p, config.HP_REST);
    p.hp = r.hp;
    return { nap: true, hours, hpChanged: { ...r, reason: 'nap' } };
  }
  const m = morningHp(hours, config);
  p.hpMax = m.hpMax; p.hp = m.hp;
  p.hpDate = hpDayKey(now, { config, dateKey });
  p.lastSleep = { start: start || null, end, hours: Math.round(hours * 100) / 100, source: 'record' };
  return { nap: false, hours, short: m.short, hpChanged: { hp: p.hp, hpMax: p.hpMax, delta: p.hp - before, reason: 'sleep' } };
}

// 朝の判定（起動時・画面に戻ったとき）。判定済み・寝ている途中なら null
export function morningCheck(draft, { config, now, dateKey, minutesOf }) {
  const p = draft.player;
  if (p.sleepStartAt && !sleepingNow(p, now)) p.sleepStartAt = null; // 放置された「寝る」は捨てる
  const day = hpDayKey(now, { config, dateKey });
  if (!needsMorning(p, day) || p.sleepStartAt) return null;
  const prev = new Date(now); prev.setHours(prev.getHours() - (config.HP_DAY_START_H || 0));
  const todayKey = dateKey(prev);
  prev.setDate(prev.getDate() - 1);
  const hours = sleepHoursFromBlocks(draft, todayKey, dateKey(prev), { minutesOf });
  const before = p.hp ?? p.hpMax;
  const m = morningHp(hours, config);
  p.hpMax = m.hpMax; p.hp = m.hp; p.hpDate = day;
  p.lastSleep = hours == null ? null : { start: null, end: null, hours, source: 'plan' };
  return { hours, short: m.short, hpChanged: { hp: p.hp, hpMax: p.hpMax, delta: p.hp - before, reason: 'morning' } };
}
