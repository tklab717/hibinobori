// F11 ドットの声（音声のお知らせ）のロジック。DOM・音声APIは触らない（テストしやすくするため）
// 仕様: docs/features/F11-voice.md
import { VOICE_LINES } from './lines.js';

// 経過秒（中断前の分＋今回の分）。battle/logic.js の elapsedSecOf と同じ計算（他機能は import しない約束のため複製）
export function elapsedOf(task, now) {
  const before = task.pausedSec || 0;
  if (task.status !== 'active' || !task.startedAt) return before;
  return before + Math.max(0, (new Date(now) - new Date(task.startedAt)) / 1000);
}

export const activeOf = (state) => Object.values(state.tasks || {}).find((t) => t && t.status === 'active') || null;
export const isStack = (t) => t?.mode === 'stack';
export const isRest = (t) => t?.kind === 'recovery';
// 睡眠は声を出さない（寝ている人を起こさない）
export const silentTask = (t) => t?.kind === 'recovery' && t.recoveryKind === 'sleep';

// 声の設定（未設定は ON）
export const voiceOn = (settings) => settings?.voice !== false;

// 秒 → 耳で聞いて分かる長さ。「40秒」「12分」「12分半」「1時間5分」
export function spoken(sec) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${Math.max(1, s)}秒`;
  const totalMin = Math.floor(s / 60);
  const half = s % 60 >= 30;
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  if (h === 0) return `${m}分${half ? '半' : ''}`;
  if (m === 0 && !half) return `${h}時間`;
  return `${h}時間${m}分${half ? '半' : ''}`;
}

// この敵で声をかける時刻の一覧（経過秒で表す）。古い順
export function cuesOf(task, config) {
  if (!task || silentTask(task)) return [];
  const T = (task.targetMin || 1) * 60;
  const min = task.targetMin || 1;
  const cues = [];
  if (isStack(task)) {
    const step = config.STACK_MILESTONE_MIN * 60;
    const goal5 = min >= config.VOICE_STACK_GOAL5_MIN_TARGET ? T - 300 : null;
    for (let at = step; at < T; at += step) {
      if (goal5 !== null && Math.abs(at - goal5) < 60) continue;   // 「あと5分」と重なる節目は読まない
      cues.push({ id: `mile:${at}`, at, kind: 'mile' });
    }
    if (goal5 !== null) cues.push({ id: 'goal5', at: goal5, kind: 'goal5' });
    cues.push({ id: 'goal', at: T, kind: 'goal' });
    cues.push({ id: 'cap', at: Math.round(T * (1 + config.STACK_OVERFLOW_CAP)), kind: 'cap' });
  } else if (isRest(task)) {
    if (min >= config.VOICE_ONE_MIN_TARGET) cues.push({ id: 'left1', at: T - 60, kind: 'restLeft1' });
    cues.push({ id: 'end', at: T, kind: 'restEnd' });
  } else {
    if (min >= config.VOICE_HALF_MIN_TARGET) cues.push({ id: 'half', at: T / 2, kind: 'half' });
    if (min >= config.VOICE_FIVE_MIN_TARGET) cues.push({ id: 'left5', at: T - 300, kind: 'left5' });
    if (min >= config.VOICE_ONE_MIN_TARGET) cues.push({ id: 'left1', at: T - 60, kind: 'left1' });
    cues.push({ id: 'end', at: T, kind: 'end' });
    config.VOICE_OVERTIME_MIN.forEach((m) => cues.push({ id: `over:${m}`, at: T + m * 60, kind: 'over', overMin: m }));
  }
  return cues.sort((a, b) => a.at - b.at);
}

// 今読むべき知らせ。過ぎたのにまだ読んでいないもののうち一番新しい1つだけ。
// 過ぎてから staleSec 以上たっていたら読まない（画面に戻った直後に古い知らせを並べない）。
// 返り値 { cue|null, done:[読んだ扱いにするid] }
export function dueCue(cues, elapsedSec, sent, staleSec) {
  const due = cues.filter((c) => c.at <= elapsedSec && !sent.has(c.id));
  if (!due.length) return { cue: null, done: [] };
  const last = due[due.length - 1];
  return { cue: elapsedSec - last.at <= staleSec ? last : null, done: due.map((c) => c.id) };
}

// すでに過ぎた知らせ（起動・再開の直後に出し直さない分）
export const passedIds = (cues, elapsedSec) => cues.filter((c) => c.at <= elapsedSec).map((c) => c.id);

// ---------- セリフ ----------
export function fill(text, vars = {}) {
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

// 同じ場面で直前と同じセリフを続けない
export function createPicker(rnd = Math.random, lines = VOICE_LINES) {
  const last = new Map();
  return function pick(scene, vars) {
    const list = lines[scene];
    if (!list || !list.length) return '';
    let i = Math.floor(rnd() * list.length) % list.length;
    if (list.length > 1 && i === last.get(scene)) i = (i + 1) % list.length;
    last.set(scene, i);
    return fill(list[i], vars);
  };
}

// 耳で聞きやすいクエスト名（長すぎるものは読まない）
export function speakableTitle(title, maxLen = 14) {
  const t = String(title || '').replace(/[#＃@＠*＊_＿~〜<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return t && t.length <= maxLen ? t : '';
}

// START のひとこと
export function startLine(task, { resumed, elapsedSec, hour, config, pick, rnd = Math.random }) {
  const m = task.targetMin || 1;
  const remain = m * 60 - (elapsedSec || 0);
  if (isRest(task)) return pick('restStart', { m });
  if (resumed) {
    if (isStack(task)) return pick('askStack', { e: spoken(elapsedSec), r: spoken(Math.max(0, remain)) });
    return pick('resume', { r: spoken(Math.max(0, remain)) });
  }
  let line;
  if (isStack(task)) line = pick('stackStart', { m });
  else if (m <= config.JAB_MIN) line = pick('jab', { m });
  else {
    const title = speakableTitle(task.title);
    line = title ? pick('start', { m, title }) : pick('startNoTitle', { m });
  }
  // ときどき時間帯のひとこと（毎回だとくどいので半分くらい）
  if (rnd() < 0.5) {
    if (hour >= 4 && hour < 10) line = pick('morning') + line;
    else if (hour >= 22 || hour < 4) line = pick('night') + line;
  }
  return line;
}

// 時刻の知らせのセリフ
export function cueLine(cue, task, elapsedSec, pick) {
  const m = task.targetMin || 1;
  const remain = Math.max(0, m * 60 - elapsedSec);
  switch (cue.kind) {
    case 'half': return pick('half', { r: spoken(remain) });
    case 'over': return pick('over', { m: cue.overMin });
    case 'mile': return pick('mile', { e: spoken(cue.at) });
    case 'goal': return pick('goal', { m });
    default: return pick(cue.kind, { m });
  }
}

// 撃破のセリフ（コンボ・修行・回復で変える）
export function defeatLine(p, pick) {
  const t = p.task || {};
  if (isRest(t)) return pick('recovered');
  let line;
  if (p.mode === 'stack') line = p.inTime ? pick('stackGoalDone') : pick('stackDone', { e: spoken((p.stackedMin || 0) * 60) });
  else line = p.inTime ? pick('defeatInTime') : pick('defeat');
  if ((p.combo || 0) >= 2) line += '。' + pick('combo', { n: p.combo });
  return line;
}

// 「残り時間は？」への答え
export function askLine(state, now, pick) {
  const t = activeOf(state);
  if (!t) return pick('askIdle');
  const e = elapsedOf(t, now);
  const remain = (t.targetMin || 1) * 60 - e;
  if (isStack(t)) return remain > 0 ? pick('askStack', { e: spoken(e), r: spoken(remain) }) : pick('askStackOver', { e: spoken(e) });
  if (isRest(t)) return remain > 0 ? pick('askRest', { r: spoken(remain) }) : pick('restEnd');
  return remain > 0 ? pick('askRemain', { r: spoken(remain) }) : pick('askOver', { e: spoken(-remain) });
}

// 声に合わせてドットの吹き出しも出す場面（他機能がすでに吹き出しを出す場面は除く）
export const BUBBLE_KINDS = new Set(['half', 'left5', 'left1', 'over', 'goal5', 'cap', 'restLeft1', 'restEnd']);
export const MOOD_OF = { half: 'ready', left5: 'ready', left1: 'tense', over: 'sweat', goal5: 'ready', cap: 'joy', restLeft1: 'normal', restEnd: 'joy', end: 'sweat', mile: 'joy', goal: 'joy' };

// 端末の日本語の声から、ドットに合いそうなものを選ぶ（高品質版を優先）
export function chooseVoice(voices) {
  const ja = (voices || []).filter((v) => /^ja(-|_|$)/i.test(v.lang || ''));
  if (!ja.length) return null;
  const score = (v) => (/premium|enhanced|拡張|高品質/i.test(v.name) ? 4 : 0) + (/kyoko/i.test(v.name) ? 2 : 0) + (/o-?ren/i.test(v.name) ? 1 : 0) + (v.localService ? 1 : 0);
  return [...ja].sort((a, b) => score(b) - score(a))[0];
}
