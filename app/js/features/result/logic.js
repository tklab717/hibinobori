// F05 夜のリザルト：計算ロジック（純粋関数。DOM・store を触らない）
// 時刻は「その日の0時からの分」（0〜1440）で計算する。
// 指標はいつ計算し直しても同じ結果になるよう、保存データ（tasks・days・player）から毎回求める。

export const DAY_MIN = 1440;
const DAY_MS = 86400000;
const pad = (n) => String(n).padStart(2, '0');

// ---------- 日付 ----------
export function dateKeyOf(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function shiftKey(key, n) {
  const d = parseKey(key); d.setDate(d.getDate() + n); return dateKeyOf(d);
}
// a から b まで何日か（b - a）
export function dayDiff(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / DAY_MS);
}
// a と b の間の日付（両端を含まない）
export function daysBetween(a, b) {
  const out = [];
  for (let k = shiftKey(a, 1); k < b; k = shiftKey(k, 1)) out.push(k);
  return out;
}
// リザルトで締める日：日付の切り替え時刻（config.HP_DAY_START_H）より前は前日扱い（夜ふかし中に締められるように）
export function resultDayKey(now, config) {
  const h = config?.HP_DAY_START_H ?? 4;
  return dateKeyOf(new Date(now.getTime() - h * 3600000));
}

// ---------- 区間の計算 ----------
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
export function blockSpan(b) {
  const s = toMin(b.start);
  let e = toMin(b.end);
  if (e <= s) e = DAY_MIN;
  return [s, e];
}
export function merge(list) {
  const xs = list.filter(([s, e]) => e > s).map(([s, e]) => [s, e]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const iv of xs) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else out.push(iv);
  }
  return out;
}
export const total = (list) => merge(list).reduce((a, [s, e]) => a + (e - s), 0);
export function clip(list, from, to) {
  return list.map(([s, e]) => [Math.max(s, from), Math.min(e, to)]).filter(([s, e]) => e > s);
}
// a から b を引く
export function subtract(a, b) {
  let cur = merge(a);
  for (const [bs, be] of merge(b)) {
    const next = [];
    for (const [s, e] of cur) {
      if (be <= s || bs >= e) { next.push([s, e]); continue; }
      if (bs > s) next.push([s, bs]);
      if (be < e) next.push([be, e]);
    }
    cur = next;
  }
  return cur;
}

// その日の実績を分の区間に直す（記録中は now まで。日をまたぐ分は切る）
export function logSpans(day, date, now) {
  const d0 = parseKey(date).getTime();
  const m = (iso) => (new Date(iso).getTime() - d0) / 60000;
  return (day?.log || []).map((e) => ({
    type: e.type, taskId: e.taskId,
    s: Math.max(0, m(e.start)),
    e: Math.min(DAY_MIN, m(e.end || now.toISOString())),
  })).filter((x) => x.e > x.s);
}

// 評価する時間の終わり（分）：過去の日は24時まで、今日は今まで、未来は0
export function windowEnd(date, now) {
  const today = dateKeyOf(now);
  if (date < today) return DAY_MIN;
  if (date > today) return 0;
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

/**
 * 意図した時間の割合
 * 起きている時間（睡眠の予定・記録を除く）のうち、
 * 決まった予定（余白 free を含む）か、実績（START〜撃破）に入っていた時間の割合。
 * 1日マップの「なんとなく過ぎた時間（グレー）」の裏返し。
 */
export function intendedTime(day, date, now) {
  const limit = windowEnd(date, now);
  if (limit <= 0) return { awakeMin: 0, intendedMin: 0, idleMin: 0, ratio: 0 };
  const blocks = day?.blocks || [];
  const logs = logSpans(day, date, now);
  const sleep = [
    ...blocks.filter((b) => b.type === 'sleep').map(blockSpan),
    ...logs.filter((l) => l.type === 'sleep').map((l) => [l.s, l.e]),
  ];
  const awake = subtract([[0, limit]], sleep);
  const covered = [
    ...blocks.filter((b) => !b.taskId && b.type !== 'sleep').map(blockSpan),
    ...logs.filter((l) => l.type !== 'sleep').map((l) => [l.s, l.e]),
  ];
  const awakeMin = total(awake);
  const idleMin = total(subtract(awake, covered));
  const intendedMin = awakeMin - idleMin;
  return { awakeMin, intendedMin, idleMin, ratio: awakeMin > 0 ? intendedMin / awakeMin : 0 };
}

// その日に撃破したタスク（撃破時刻の日付で数える）
export function defeatedOn(state, date) {
  return Object.values(state.tasks || {}).filter((t) =>
    t.status === 'done' && (t.doneAt ? dateKeyOf(new Date(t.doneAt)) : t.date) === date);
}

// 計画の達成率：その日に1日マップへ置いたタスクのうち、撃破した割合（置いていなければ null）
export function planRate(state, date) {
  const placedIds = new Set();
  for (const t of Object.values(state.tasks || {})) if (t.date === date && t.plannedStart) placedIds.add(t.id);
  for (const b of state.days?.[date]?.blocks || []) if (b.taskId && state.tasks?.[b.taskId]) placedIds.add(b.taskId);
  if (!placedIds.size) return { placed: 0, done: 0, rate: null };
  let done = 0;
  for (const id of placedIds) if (state.tasks[id].status === 'done') done++;
  return { placed: placedIds.size, done, rate: done / placedIds.size };
}

// 前夜の睡眠時間（時間）。①player.lastSleep（その日の朝に終わった実測） ②睡眠の実績 ③睡眠の予定。分からなければ null
export function sleepHoursFor(state, date, now) {
  const ls = state.player?.lastSleep;
  if (ls?.end && dateKeyOf(new Date(ls.end)) === date && typeof ls.hours === 'number') return ls.hours;
  const prev = shiftKey(date, -1);
  const noon = 720;
  const part = (key, keep) => {
    const day = state.days?.[key];
    const logs = logSpans(day, key, now).filter((l) => l.type === 'sleep').map((l) => [l.s, l.e]);
    const src = logs.length ? logs : (day?.blocks || []).filter((b) => b.type === 'sleep').map(blockSpan);
    return { min: total(src.filter(keep)), has: src.length > 0 };
  };
  const a = part(prev, ([s]) => s >= noon);
  const b = part(date, ([s]) => s < noon);
  if (!a.has && !b.has) return null;
  return (a.min + b.min) / 60;
}

// 休憩の確保（分）：回復クエスト（休憩・食事）の実績＋休憩の予定（過ぎた分）
export function restMinutesOn(state, date, now) {
  const day = state.days?.[date];
  const limit = windowEnd(date, now);
  const logs = logSpans(day, date, now).filter((l) => l.type === 'rest' || l.type === 'meal').map((l) => [l.s, l.e]);
  const blocks = (day?.blocks || []).filter((b) => b.type === 'rest').map(blockSpan);
  return total(clip([...logs, ...blocks], 0, limit));
}

/**
 * 回復スコア（0〜100）：睡眠（目標 SLEEP_GOAL_H）と休憩（目標 REST_GOAL_MIN）の確保度。
 * 睡眠が分からない日は責めずに満点扱い（F04 の朝の判定と同じ考え方）。
 */
export function recoveryScore(sleepH, restMin, config) {
  const share = config.RECOVERY_SLEEP_SHARE ?? 0.7;
  const s = sleepH == null ? 1 : Math.min(1, sleepH / config.SLEEP_GOAL_H);
  const r = Math.min(1, restMin / (config.REST_GOAL_MIN || 30));
  return Math.round(100 * (share * s + (1 - share) * r));
}

const taskPoints = (t, config) => (config.POINTS[t.weight] || 0) + (t.kind !== 'recovery' && t.planned ? config.PLAN_BONUS : 0);

// その日のリザルト（DayResult）
export function computeResult(state, date, { config, now }) {
  const day = state.days?.[date];
  const it = intendedTime(day, date, now);
  const done = defeatedOn(state, date);
  const quests = done.filter((t) => t.kind !== 'recovery');
  const pr = planRate(state, date);
  const sleepH = sleepHoursFor(state, date, now);
  const restMin = restMinutesOn(state, date, now);
  const intendedRatio = Math.round(it.ratio * 1000) / 1000;
  return {
    defeated: done.length,
    quests: quests.length,
    recovered: done.length - quests.length,
    points: done.reduce((a, t) => a + taskPoints(t, config), 0),
    inTime: quests.filter((t) => t.inTime).length,
    intendedRatio,
    planRate: pr.rate == null ? null : Math.round(pr.rate * 1000) / 1000,
    placed: pr.placed,
    placedDone: pr.done,
    recoveryScore: recoveryScore(sleepH, restMin, config),
    sleepH: sleepH == null ? null : Math.round(sleepH * 10) / 10,
    restMin: Math.round(restMin),
    awakeMin: Math.round(it.awakeMin),
    intendedMin: Math.round(it.intendedMin),
    idleMin: Math.round(it.idleMin),
    rank: config.rankOf(intendedRatio),
  };
}

// ---------- 連続記録と休息チケット ----------
// 休息チケットは週に config.REST_TICKETS_PER_WEEK 枚。足りない日に自動で使う。
function ticketsFor(player, wk, config) {
  if (player.restTicketWeek !== wk) { player.restTicketWeek = wk; player.restTickets = config.REST_TICKETS_PER_WEEK; }
  return player.restTickets;
}

/**
 * 撃破のあった日 date を連続記録に入れる（player を書き換える）。
 * 前回の活動日との間の休んだ日は、その週のチケットがあればつなぐ。足りなければ 1 からやり直し。
 * 戻り値：{ streak, ticketDays: [休息チケットを使った日], restarted }
 */
export function applyStreak(player, date, { config, weekKeyOf }) {
  const last = player.lastActiveDate;
  if (last && last >= date) return { streak: player.streak, ticketDays: [], restarted: false, skipped: true };
  if (!last) {
    player.streak = 1; player.lastActiveDate = date;
    return { streak: 1, ticketDays: [], restarted: false };
  }
  const gap = daysBetween(last, date);
  const trial = { restTickets: player.restTickets, restTicketWeek: player.restTicketWeek };
  const used = [];
  let ok = true;
  for (const g of gap) {
    const wk = weekKeyOf(parseKey(g));
    if (ticketsFor(trial, wk, config) > 0) { trial.restTickets--; used.push(g); }
    else { ok = false; break; }
  }
  player.lastActiveDate = date;
  if (ok) {
    player.restTickets = trial.restTickets; player.restTicketWeek = trial.restTicketWeek;
    player.streak = (player.streak || 0) + 1;
    return { streak: player.streak, ticketDays: used, restarted: false };
  }
  player.streak = 1;   // チケットは使わずに残す
  return { streak: 1, ticketDays: [], restarted: true };
}

// 今週の残りチケット
export function ticketsLeft(player, today, { config, weekKeyOf }) {
  const wk = weekKeyOf(parseKey(today));
  return player.restTicketWeek === wk ? player.restTickets : config.REST_TICKETS_PER_WEEK;
}

/**
 * 画面に出す「今の」連続記録（保存はしない）。
 * 今日すでに撃破していれば今日を含めた数。まだなら、昨日までがチケットでつながっていれば続いている数、切れていれば 0。
 * keep: 今日撃破すれば続く（まだ切れていない）か
 */
export function liveStreak(state, today, { config, weekKeyOf }) {
  const p = structuredClone(state.player || {});
  if (!p.lastActiveDate) {
    const active = defeatedOn(state, today).length > 0;
    return { streak: active ? 1 : 0, activeToday: active, keep: true, ticketsLeft: ticketsLeft(p, today, { config, weekKeyOf }) };
  }
  const todayActive = defeatedOn(state, today).length > 0;
  if (p.lastActiveDate >= today) {
    return { streak: p.streak, activeToday: true, keep: true, ticketsLeft: ticketsLeft(p, today, { config, weekKeyOf }) };
  }
  if (todayActive) {
    const r = applyStreak(p, today, { config, weekKeyOf });
    return { streak: r.streak, activeToday: true, keep: !r.restarted, ticketDays: r.ticketDays, ticketsLeft: ticketsLeft(p, today, { config, weekKeyOf }) };
  }
  // 今日はまだ：昨日までの空白をチケットで埋められるか（今日の分は数えない）
  const q = structuredClone(p);
  const r = applyStreak(q, today, { config, weekKeyOf });
  const keep = !r.restarted;
  return { streak: keep ? p.streak : 0, activeToday: false, keep, ticketsLeft: ticketsLeft(p, today, { config, weekKeyOf }) };
}

// ---------- 締める ----------
/**
 * date の日を締める（draft を書き換える）。何度呼んでも同じ結果になる（締めた後の撃破は結果を更新するだけ）。
 * 戻り値：{ firstClose, result, ticketDays, restarted }
 */
export function closeDay(draft, date, { config, now, weekKeyOf }) {
  draft.days = draft.days || {};
  // blocks は入れない（F03 がテンプレートから作る）
  const day = draft.days[date] || (draft.days[date] = { date, log: [], closed: false });
  const firstClose = !day.closed;
  const result = computeResult(draft, date, { config, now });
  let ticketDays = [], restarted = false;
  if (result.defeated > 0 && !day.streakApplied) {
    const r = applyStreak(draft.player, date, { config, weekKeyOf });
    if (!r.skipped) {
      day.streakApplied = true;
      ticketDays = r.ticketDays; restarted = r.restarted;
      for (const g of ticketDays) {
        const gd = draft.days[g] || (draft.days[g] = { date: g, log: [], closed: false });
        gd.restTicket = true;
      }
    }
  }
  result.streak = day.streakApplied ? draft.player.streak : (day.result?.streak ?? null);
  day.result = result;
  day.closed = true;
  if (firstClose) day.closedAt = now.toISOString();
  return { firstClose, result, ticketDays, restarted };
}

// 締め忘れた日（resultDay より前で、まだ締めていない日）。古い順
export function unclosedDays(state, resultDay) {
  const keys = new Set();
  for (const [k, d] of Object.entries(state.days || {})) if (k < resultDay && !d.closed) keys.add(k);
  for (const t of defeatedBefore(state, resultDay)) {
    const k = t.doneAt ? dateKeyOf(new Date(t.doneAt)) : t.date;
    if (!state.days?.[k]?.closed) keys.add(k);
  }
  return [...keys].sort();
}
function defeatedBefore(state, day) {
  return Object.values(state.tasks || {}).filter((t) => t.status === 'done' && (t.doneAt ? dateKeyOf(new Date(t.doneAt)) : t.date) < day);
}

// 締め忘れた日をまとめて締める。戻り値：締めた日の一覧 [{ date, result, ticketDays }]
export function autoClose(draft, resultDay, opts) {
  return unclosedDays(draft, resultDay).map((date) => ({ date, ...closeDay(draft, date, opts) }));
}

// 過去の記録（新しい順・締めた日だけ）
export function history(state, { limit = 30 } = {}) {
  return Object.entries(state.days || {})
    .filter(([, d]) => d.closed && d.result)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, limit)
    .map(([date, d]) => ({ date, ...d.result, restTicket: !!d.restTicket }));
}
