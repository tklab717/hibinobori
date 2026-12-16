// F02 バトル：計算ロジック（純粋関数）
// 状態 draft を受け取って書き換える関数と、値を計算するだけの関数がある。
// DOM・bus・localStorage には触らない（テストしやすくするため）。

const MIN = 60000;
const iso = (d) => new Date(d).toISOString();

// 戦った合計時間（秒）。中断前の分（pausedSec）＋今回 START してからの分
export function elapsedSecOf(task, now) {
  const before = task.pausedSec || 0;
  if (task.status !== 'active' && task.status !== 'done') return before;
  if (!task.startedAt) return before;
  const end = task.status === 'done' && task.doneAt ? new Date(task.doneAt) : new Date(now);
  return before + Math.max(0, (end - new Date(task.startedAt)) / 1000);
}

// F10：修行型（時間を積み上げる）か。未定義は討伐
export const isStack = (task) => task?.mode === 'stack';

// 中断中か（未着手に戻っているが、途中までの経過がある）
export const isPaused = (task) => task.status === 'todo' && (task.pausedSec || 0) > 0;

// 戦闘中のタスク（status:'active'）。なければ null
export function activeTask(state) {
  return Object.values(state.tasks || {}).find((t) => t.status === 'active') || null;
}

// 最後に撃破した時刻（Date）。なければ null
export function lastDefeatAt(state) {
  let last = null;
  for (const t of Object.values(state.tasks || {})) {
    if (t.status !== 'done' || !t.doneAt) continue;
    const d = new Date(t.doneAt);
    if (!last || d > last) last = d;
  }
  return last;
}

// 撃破から COMBO_WINDOW_MIN 分以内ならコンボ継続中
export function comboAlive(state, now, config) {
  const last = lastDefeatAt(state);
  if (!last || !(state.player?.combo > 0)) return false;
  return (new Date(now) - last) / MIN <= config.COMBO_WINDOW_MIN;
}

// 表示用の現在コンボ数（窓を過ぎていたら 0）
export function currentCombo(state, now, config) {
  return comboAlive(state, now, config) ? state.player.combo : 0;
}

// 同じクエスト（定期タスクなら同じテンプレート、それ以外は同じタイトル）の前回の実績（分）
export function prevActualMin(state, task) {
  let best = null;
  for (const t of Object.values(state.tasks || {})) {
    if (t.id === task.id || t.status !== 'done' || !t.startedAt || !t.doneAt) continue;
    const same = task.templateId ? t.templateId === task.templateId : t.title === task.title;
    if (!same) continue;
    if (!best || new Date(t.doneAt) > new Date(best.doneAt)) best = t;
  }
  if (!best) return null;
  return Math.max(1, Math.ceil(elapsedSecOf(best) / 60));
}

// 目標タイムの候補。recommended は「前回の実績」→「見積り」の順で選ぶ
export function suggestTargets(state, task, config) {
  const estimate = task.estimateMin || config.DEFAULT_ESTIMATE[task.weight] || 15;
  const prev = prevActualMin(state, task);
  const recommended = prev || estimate;
  const choices = [...new Set([...config.TARGET_CHOICES, estimate, ...(prev ? [prev] : [])])]
    .filter((m) => m > config.JAB_MIN)
    .sort((a, b) => a - b);
  return { choices, recommended, estimate, prev };
}

// F10：修行の目標の候補。recommended は登録時の目標（estimateMin）
export function suggestStackTargets(task, config) {
  const goal = task.estimateMin > 0 ? task.estimateMin : config.STACK_DEFAULT_MIN;
  const choices = [...new Set([...config.STACK_CHOICES, goal])].sort((a, b) => a - b);
  return { choices, recommended: goal };
}

// ジャブ（2分だけ）かどうか
export const isJab = (task, config) => task.targetMin === config.JAB_MIN;

// START。戻り値 { task, comboBefore, comboAfter }
export function startBattle(draft, taskId, { now, config, targetMin }) {
  const t = draft.tasks[taskId];
  if (!t) throw new Error('タスクが見つかりません');
  if (t.status === 'done') throw new Error('撃破済みのタスクです');
  const other = activeTask(draft);
  if (other && other.id !== taskId) throw new Error('ほかの敵と戦闘中です');
  const comboBefore = draft.player.combo || 0;
  if (!comboAlive(draft, now, config)) draft.player.combo = 0;
  const resumed = isPaused(t);
  t.status = 'active';
  t.startedAt = iso(now);
  delete t.pausedAt;
  // 再開のときは、目標タイムの指定がなければ前の目標をそのまま使う
  if (!(resumed && !targetMin && t.targetMin)) {
    const fallback = isStack(t) ? (t.estimateMin || config.STACK_DEFAULT_MIN) : (config.DEFAULT_ESTIMATE[t.weight] || 15);
    t.targetMin = Math.max(1, Math.round(targetMin || fallback));
  }
  t.planned = !!(t.planned || t.plannedStart); // 1日マップに置いてから着手したら計画ボーナス
  return { task: { ...t }, comboBefore, comboAfter: draft.player.combo, resumed };
}

// 戦闘中に目標タイムを延ばす（ジャブの後など）。経過時間 + add 分にする
export function extendTarget(draft, taskId, { now, add }) {
  const t = draft.tasks[taskId];
  if (!t || t.status !== 'active') return null;
  const elapsed = Math.ceil(elapsedSecOf(t, now) / 60);
  t.targetMin = Math.max(t.targetMin, elapsed) + add;
  return { ...t };
}

// 中断（減点なし）。経過時間と目標タイムを残して未着手に戻す。START で続きから再開できる
export function pauseBattle(draft, taskId, { now }) {
  const t = draft.tasks[taskId];
  if (!t || t.status !== 'active') return null;
  t.pausedSec = Math.round(elapsedSecOf(t, now));
  t.pausedAt = iso(now);
  t.status = 'todo';
  delete t.startedAt;
  return { ...t };
}

// 中断していたクエストを、最初からやり直す（経過を捨てる）
export function resetPaused(draft, taskId) {
  const t = draft.tasks[taskId];
  if (!t || t.status !== 'todo') return null;
  delete t.pausedSec; delete t.pausedAt; delete t.targetMin;
  return { ...t };
}

// 撤退（減点なし）。未着手に戻す
export function retreat(draft, taskId) {
  const t = draft.tasks[taskId];
  if (!t || t.status !== 'active') return null;
  t.status = 'todo';
  delete t.startedAt; delete t.targetMin; delete t.pausedSec; delete t.pausedAt;
  return { ...t };
}

// XP = 重さのXP ×（時間内なら倍率）× コンボ倍率
export function calcXp(weight, inTime, combo, config) {
  const base = config.XP[weight] ?? config.XP.M;
  return Math.round(base * (inTime ? config.IN_TIME_MULT : 1) * config.comboMult(combo));
}

// ポイント = 重さのポイント ＋（計画していたらボーナス）
export function calcPoints(weight, planned, config) {
  return (config.POINTS[weight] ?? config.POINTS.M) + (planned ? config.PLAN_BONUS : 0);
}

// 累計XPからレベルを上げる。上がったレベルの配列を返す
export function applyLevelUps(player, config) {
  const ups = [];
  while (player.xp >= config.xpForLevel(player.level)) {
    player.level += 1;
    ups.push(player.level);
  }
  return ups;
}

// 今のレベル内での進み具合（0〜1）
export function levelProgress(player, config) {
  const prev = player.level > 1 ? config.xpForLevel(player.level - 1) : 0;
  const next = config.xpForLevel(player.level);
  return {
    into: player.xp - prev, need: next - prev, toNext: next - player.xp,
    ratio: Math.max(0, Math.min(1, (player.xp - prev) / (next - prev))),
  };
}

// F10：修行の重さを数える時間（おかわりは目標の +STACK_OVERFLOW_CAP まで）
export function countedStackMin(stackedMin, targetMin, config) {
  return Math.min(stackedMin, targetMin * (1 + config.STACK_OVERFLOW_CAP));
}

// F10：修行の結果（重さ・目標に届いたか）。撃破前でも計算できる
export function stackOutcome(elapsedMin, targetMin, config) {
  const counted = countedStackMin(elapsedMin, targetMin, config);
  return { weight: config.stackWeight(counted), reached: elapsedMin >= targetMin, countedMin: counted };
}

// 撃破。戻り値は task:defeated の中身 ＋ { total, levelUps, elapsedMin }
// 修行型（mode:'stack'）は、積んだ時間で重さを決め直し、inTime＝目標まで積めたか
export function defeat(draft, taskId, { now, config }) {
  const t = draft.tasks[taskId];
  if (!t) throw new Error('タスクが見つかりません');
  if (t.status !== 'active') throw new Error('戦闘中ではありません');
  const elapsedMin = elapsedSecOf(t, now) / 60;
  const stack = isStack(t);
  let inTime;
  if (stack) {
    const o = stackOutcome(elapsedMin, t.targetMin, config);
    inTime = o.reached;
    if (!t.weightPlanned) t.weightPlanned = t.weight;
    t.weight = o.weight;
    t.stackedMin = Math.floor(elapsedMin);
  } else {
    inTime = elapsedMin <= t.targetMin;
  }
  const combo = (draft.player.combo || 0) + 1;
  const xp = calcXp(t.weight, inTime, combo, config);
  const planned = !!t.planned;
  const points = calcPoints(t.weight, planned, config);
  t.status = 'done';
  t.doneAt = iso(now);
  t.inTime = inTime;
  draft.player.combo = combo;
  draft.player.xp = (draft.player.xp || 0) + xp;
  const levelUps = applyLevelUps(draft.player, config);
  const mode = stack ? 'stack' : 'sprint';
  const extra = stack ? { stackedMin: t.stackedMin } : {};
  return { task: { ...t }, xp, points, combo, inTime, planned, mode, ...extra, total: draft.player.xp, levelUps, elapsedMin };
}

// 戦闘の時計。表示と演出の判断に使う
export function battleClock(task, now, config) {
  const elapsedSec = elapsedSecOf(task, now);
  const targetSec = (task.targetMin || 1) * 60;
  const remainSec = targetSec - elapsedSec;
  return {
    elapsedSec, targetSec, remainSec,
    overtime: remainSec < 0,
    tension: remainSec >= 0 && remainSec <= config.TENSION_MIN * 60,
    hpRatio: Math.max(0, Math.min(1, remainSec / targetSec)),
  };
}

// F10：修行の時計。積んだ時間が増えていく（ゲージが下から満ちる）
export function stackClock(task, now, config) {
  const elapsedSec = elapsedSecOf(task, now);
  const targetSec = (task.targetMin || 1) * 60;
  const capSec = targetSec * (1 + config.STACK_OVERFLOW_CAP);
  const stepSec = config.STACK_MILESTONE_MIN * 60;
  return {
    elapsedSec, targetSec, capSec,
    reached: elapsedSec >= targetSec,
    ratio: Math.max(0, Math.min(1, elapsedSec / targetSec)),
    overflowRatio: Math.max(0, Math.min(1, (elapsedSec - targetSec) / (capSec - targetSec))), // おかわりの進み具合
    milestone: Math.floor(elapsedSec / stepSec),        // これまでに越えた節目の数
    weight: config.stackWeight(countedStackMin(elapsedSec / 60, task.targetMin || 1, config)),
  };
}

// 秒 -> 'M:SS'（1時間以上は 'H:MM:SS'）
export function fmtClock(sec) {
  const s = Math.floor(Math.abs(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(ss)}` : `${m}:${p(ss)}`;
}

// 出撃できる敵（今日の未着手）。予定時刻のあるもの→通常クエスト→回復の順
export function enemiesOf(state, date) {
  return Object.values(state.tasks || {})
    .filter((t) => t.date === date && t.status === 'todo')
    .sort((a, b) => {
      if (isPaused(a) !== isPaused(b)) return isPaused(a) ? -1 : 1;   // 中断中のクエストを先頭に
      const pa = a.plannedStart || '99:99', pb = b.plannedStart || '99:99';
      if (pa !== pb) return pa < pb ? -1 : 1;
      if (a.kind !== b.kind) return a.kind === 'recovery' ? 1 : -1;
      return String(a.createdAt).localeCompare(String(b.createdAt));
    });
}

// 撃破後に提示する「次の敵」
export function nextEnemy(state, date, excludeId) {
  return enemiesOf(state, date).find((t) => t.id !== excludeId) || null;
}
