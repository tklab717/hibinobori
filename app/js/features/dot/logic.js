// F08 ドットの判断ロジック（純粋関数）。DOMに触らない。テストは tests/dot.test.js。
import { LINES } from './lines.js';

export const MOODS = ['normal', 'ready', 'joy', 'tense', 'sweat', 'sleep', 'guide', 'tired'];
// 一時的な表情（しばらくしたら「ふだんの表情」に戻る）
export const TRANSIENT = new Set(['joy', 'guide', 'tired']);
export const MOOD_HOLD_MS = 2600;
export const GAP_MS = 250;            // セリフとセリフの間
export const QUEUE_MAX = 2;           // 待ち行列の上限（古いものから捨てる）
// 同じ場面をくり返し話さない間隔（うるさくしない）
export const COOLDOWN_MS = { created: 60_000, lowHp: 10 * 60_000, start: 0 };

// 差し込み：'×{n}！' + {n:3} → '×3！'
export function fill(text, vars = {}) {
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')).replace(/\s+/g, ' ').trim();
}

// 場面のセリフを1つ選ぶ。直前と同じものは避ける
export function pickLine(scene, vars = {}, last = null, rand = Math.random, lines = LINES) {
  const list = lines[scene];
  if (!list || !list.length) return null;
  let cands = list.map((t) => fill(t, vars));
  // {name} が空で不自然になる候補は外す
  if (!vars.name) {
    const noName = list.filter((t) => !t.includes('{name}')).map((t) => fill(t, vars));
    if (noName.length) cands = noName;
  }
  if (cands.length > 1 && last != null) {
    const rest = cands.filter((t) => t !== last);
    if (rest.length) cands = rest;
  }
  return cands[Math.min(cands.length - 1, Math.floor(rand() * cands.length))];
}

function dayDiff(fromKey, toKey) {
  const p = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(toKey) - p(fromKey)) / 86_400_000);
}

function todoQuests(state, today) {
  return Object.values(state?.tasks || {}).filter((t) =>
    t.date === today && t.kind !== 'recovery' && (t.status === 'todo' || t.status === 'active')).length;
}

// 戦闘中のタスクから、ふだんの表情を決める（リロード直後に使う）
export function baseMoodFromState(state, now) {
  const t = Object.values(state?.tasks || {}).find((x) => x.status === 'active');
  if (!t) return 'normal';
  if (t.kind === 'recovery') return t.recoveryKind === 'sleep' ? 'sleep' : 'normal';
  if (t.startedAt && t.targetMin && now - new Date(t.startedAt) > t.targetMin * 60_000) return 'sweat';
  return 'ready';
}

// 起動時のあいさつ
export function greeting(state, now, today) {
  const hour = now.getHours();
  const n = todoQuests(state, today);
  const last = state?.player?.lastActiveDate;
  if (last && dayDiff(last, today) >= 3) return { scene: 'welcomeBack', vars: {} };
  if (hour >= 22 || hour < 4) return { scene: 'night', vars: {} };
  if (hour < 11) return n > 0 ? { scene: 'morning', vars: { n } } : { scene: 'morningEmpty', vars: {} };
  return n > 0 ? { scene: 'daytime', vars: { n } } : { scene: 'idle', vars: {} };
}

/**
 * イベント → ドットの反応。
 * 戻り値：null（何もしない） または
 *   { mood, base?, scene?, vars?, text?, ms?, priority? }
 *   mood: 今の表情 / base: このあと戻る「ふだんの表情」 / scene: セリフの場面 / text: そのまま話す
 */
export function reactionFor(type, p = {}, ctx = {}) {
  const { state, now = new Date(), today, jabMin = 2, mountainName = () => '' } = ctx;
  switch (type) {
    case 'app:ready': {
      const g = greeting(state, now, today);
      return { mood: 'normal', base: baseMoodFromState(state, now), ...g };
    }
    case 'task:created':
      return { mood: 'ready', scene: 'created' };
    case 'task:started': {
      const t = p.task || {};
      if (t.kind === 'recovery') {
        return t.recoveryKind === 'sleep'
          ? { mood: 'sleep', base: 'sleep', scene: 'sleep' }
          : { mood: 'normal', base: 'normal', scene: 'rest' };
      }
      if (p.resumed) return { mood: 'ready', base: 'ready', scene: 'resume' };
      if (t.mode === 'stack') return { mood: 'ready', base: 'ready', scene: 'stackStart' };
      const jab = p.targetMinutes === jabMin;
      return { mood: 'ready', base: 'ready', scene: jab ? 'jab' : 'start' };
    }
    case 'task:overtime':
      return { mood: 'sweat', base: 'sweat', scene: 'overtime' };
    case 'task:defeated': {
      const t = p.task || {};
      if (t.kind === 'recovery') return { mood: 'joy', base: 'normal', scene: 'recovered' };
      if ((p.combo || 0) >= 2) return { mood: 'joy', base: 'normal', scene: 'combo', vars: { n: p.combo }, combo: true };
      if (p.mode === 'stack') return { mood: 'joy', base: 'normal', scene: p.inTime ? 'stackGoal' : 'stackDone' };
      return { mood: 'joy', base: 'normal', scene: p.inTime ? 'defeatInTime' : 'defeat' };
    }
    case 'task:paused':
      return { mood: 'normal', base: 'normal', scene: 'pause' };
    case 'task:retreated':
      return { mood: 'normal', base: 'normal', scene: 'retreat' };
    case 'level:up':
      return { mood: 'joy', scene: 'levelup', vars: { level: p.level }, priority: true };
    case 'hp:changed': {
      const max = p.hpMax || 100;
      if ((p.delta || 0) < 0 && p.hp / max <= 0.3) return { mood: 'tired', scene: 'lowHp' };
      return null;
    }
    case 'day:closed':
      return { mood: 'sleep', base: 'sleep', scene: 'dayClosed' };
    case 'mountain:camp':
      return { mood: 'guide', scene: 'camp', vars: { n: (p.campIndex ?? 0) + 1, name: mountainName(p.mountainId) } };
    case 'mountain:summit':
      return { mood: 'joy', scene: 'summit', vars: { name: mountainName(p.mountainId) }, priority: true };
    case 'dot:say': {
      if (!p.text) return null;
      const mood = MOODS.includes(p.mood) ? p.mood : 'normal';
      const r = { mood, text: String(p.text), ms: p.ms };
      if (mood === 'tense' || mood === 'sweat') r.base = mood;
      return r;
    }
    default:
      return null;
  }
}

// 購読するイベント（architecture.md のイベント表で dot が購読先のもの）
export const EVENTS = [
  'app:ready', 'task:created', 'task:started', 'task:overtime', 'task:defeated', 'task:paused', 'task:retreated',
  'combo:changed', 'xp:gained', 'level:up', 'hp:changed', 'day:closed',
  'week:progress', 'mountain:camp', 'mountain:summit', 'dot:say',
];

// セリフを出してよいか（設定 dotLines が OFF なら表情だけ）
export function linesEnabled(settings) { return settings?.dotLines !== false; }

// 同じ場面の連発を防ぐ
export function cooledDown(scene, lastAt, nowMs, table = COOLDOWN_MS) {
  const cd = table[scene] || 0;
  if (!cd || lastAt[scene] == null) return true;
  return nowMs - lastAt[scene] >= cd;
}

/**
 * セリフの待ち行列。1つずつ出し、重ねない。
 * show(text) / hide() / schedule(fn, ms) は外から渡す（テストでは偽のタイマー）。
 */
export function createSpeaker({ show, hide, schedule, lineMs = 2000, gapMs = GAP_MS, max = QUEUE_MAX }) {
  const queue = [];
  let busy = false;
  function next() {
    const item = queue.shift();
    if (!item) { busy = false; return; }
    busy = true;
    show(item.text);
    schedule(() => { hide(); schedule(next, gapMs); }, item.ms || lineMs);
  }
  return {
    say(text, { ms, priority = false } = {}) {
      if (!text) return;
      // 同じセリフがすでに待っていれば足さない
      if (queue.some((q) => q.text === text)) return;
      const item = { text, ms };
      if (priority) queue.unshift(item); else queue.push(item);
      while (queue.length > max) {
        // 優先でないものを古い順に捨てる
        const i = priority ? queue.length - 1 : 0;
        queue.splice(i, 1);
      }
      if (!busy) next();
    },
    get pending() { return queue.length; },
    get busy() { return busy; },
  };
}
