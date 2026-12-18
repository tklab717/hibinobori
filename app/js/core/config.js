// ゲームバランスの数値（契約）。機能側に数字を直書きせず、ここを参照する。
// 変更したら docs/decisions.md に記録する。

// タスクの重さ
export const WEIGHTS = ['S', 'M', 'L'];
export const POINTS = { S: 1, M: 2, L: 4 };          // 週の山のポイント
export const XP = { S: 10, M: 25, L: 50 };            // 経験値
export const DEFAULT_ESTIMATE = { S: 10, M: 25, L: 50 }; // 見積り未入力時の既定（分）

// バトル
export const IN_TIME_MULT = 2;          // 目標タイム内の撃破でXP倍率
export const PLAN_BONUS = 1;            // 1日マップに配置してから撃破したら加点（ポイント）
export const JAB_MIN = 2;               // 「2分だけ」ジャブ
export const TARGET_CHOICES = [5, 15, 25, 45]; // 目標タイムの候補（分）
export const TENSION_MIN = 3;           // 残り何分で緊張演出
export const COMBO_WINDOW_MIN = 20;     // 撃破から何分以内の次STARTでコンボ継続
export function comboMult(count) {      // コンボ倍率（最大2倍）
  return Math.min(1 + Math.max(0, count - 1) * 0.1, 2);
}

// 修行クエスト（F10：時間を積み上げる型。task.mode === 'stack'）
export const STACK_CHOICES = [10, 15, 30, 60, 90, 120]; // 積み上げ目標の候補（分）
export const STACK_DEFAULT_MIN = 30;              // 目標が未設定のときの修行の目標（分）
export const STACK_NEW_DEFAULT_MIN = 60;          // 新規登録で修行を選んだときの初期の目標（分）
export const STACK_MILESTONE_MIN = 15;            // 何分ごとに節目の演出を出すか
export const STACK_WEIGHT_BY_MIN = { S: 20, M: 50 }; // 積んだ時間からの重さ：〜20分＝S、〜50分＝M、それ以上＝L
export const STACK_OVERFLOW_CAP = 0.5;            // 目標を超えて積んだぶん（おかわり）は目標の +50% まで数える
export const STACK_KEYWORDS = ['勉強', '学習', '練習', '読書', 'トレーニング', '修行', '稽古', '自習']; // 修行型を提案する言葉
export const STACK_KEYWORD_DEFAULT_MIN = 30;      // 言葉だけで提案するときの目標（分）
export const STACK_SUGGEST_MIN = 30;              // タイトルの時間表記がこれ以上なら修行型を提案
export function stackWeight(min) {               // 積んだ時間（分）→ 重さ
  if (min <= STACK_WEIGHT_BY_MIN.S) return 'S';
  if (min <= STACK_WEIGHT_BY_MIN.M) return 'M';
  return 'L';
}

// 修行の項目（F12：スキルアップ時間の見える化）
export const SKILL_COLORS = ['cyan', 'violet', 'gold', 'hot', 'ok', 'warn']; // tokens.css の色（--neon-cyan など）
export const SKILL_DEFAULT_MIN = 30;                  // ワンタップで始めるときの既定の目標（分）
export const SKILL_WEEKLY_GOALS = [0, 60, 120, 180, 300, 420]; // 週の目標の候補（分。0＝なし）
export const SKILL_CHART_WEEKS = 12;                  // 詳細画面のグラフ・マス目に出す週数
export const SKILL_RECENT = 10;                       // 詳細画面の「最近の記録」の件数
export const SKILL_RANKS = [                           // 項目ごとの累計時間で決まる段位
  { hours: 0, label: '見習い' },
  { hours: 10, label: '修行者' },
  { hours: 30, label: '一人前' },
  { hours: 100, label: '達人' },
  { hours: 300, label: '師範' },
  { hours: 1000, label: '極み' },
];

// レベル
export function xpForLevel(level) {     // そのレベルから次へ上がるのに必要な累計XP
  return Math.round(100 * level * (1 + (level - 1) * 0.15));
}
export function dailyCap(level) {       // 1日のクエスト上限（Lv1は3件、最大8件）
  return Math.min(3 + Math.floor((level - 1) / 3), 8);
}

// HP
export const HP_MAX = 100;
export const HP_COST = { S: 5, M: 10, L: 20 };
export const HP_REST = 15;
export const HP_MEAL = 10;
export const SLEEP_GOAL_H = 7;
export const HP_MAX_PENALTY = 10;       // 睡眠不足の翌日、上限をどれだけ下げるか（減点ではない）
export const HP_DAY_START_H = 4;        // HPの1日の切り替え時刻（この時刻より前は前日扱い。夜ふかし中に朝の判定をしない）
export const NAP_MAX_H = 3;             // これ未満の睡眠は仮眠＝休憩と同じ回復（朝の判定にしない）

// 週の山
export const CAMPS = [0.2, 0.4, 0.6, 0.8, 1.0];  // キャンプの位置（割合）。最後が山頂
export const WEEK_TARGET = { 1: 10, 2: 15, 3: 20, 4: 25, 5: 32, 6: 40, 7: 50 }; // 段階ごとの週目標ポイント
export const RECOVERY_POINT_CAP = 5;    // 回復クエストが週の山に入る上限ポイント
// 山の難しさ：レベルに合った段階より高い山ほど、必要ポイントが増える。レベルが上がるほど少ないptで登れる
export const LEVELS_PER_TIER = 3;   // レベル3つごとに「ちょうどいい段階」が一つ上がる（Lv1〜3＝段階1、Lv4〜6＝段階2…）
export const HARD_STEP = 0.5;       // ちょうどいい段階より1段上ごとに 必要pt +50%
export const EASY_STEP = 0.15;      // 1段下ごとに 必要pt −15%
export const TARGET_MULT_MIN = 0.5; // 倍率の下限
export const TARGET_MULT_MAX = 4;   // 倍率の上限
export const TARGET_MIN = 3;        // 必要ptの最小
export function levelTier(level) {  // レベルに合った段階（小数。Lv2→1.33）
  return 1 + (Math.max(1, level || 1) - 1) / LEVELS_PER_TIER;
}
export function targetMult(tier, level) {
  const gap = tier - levelTier(level);
  const m = gap > 0 ? 1 + HARD_STEP * gap : 1 + EASY_STEP * gap;
  return Math.max(TARGET_MULT_MIN, Math.min(TARGET_MULT_MAX, m));
}
export function mountainTarget(tier, level) { // その段階の山に登るのに必要なpt
  return Math.max(TARGET_MIN, Math.round((WEEK_TARGET[tier] || WEEK_TARGET[1]) * targetMult(tier, level)));
}
export function difficultyOf(tier, level) {   // 表示用の難しさ
  const gap = tier - levelTier(level);
  if (gap <= -1) return { key: 'easy', label: '楽々' };
  if (gap < 0.5) return { key: 'fit', label: '適正' };
  if (gap < 1.5) return { key: 'hard', label: 'きつい' };
  return { key: 'steep', label: '険しい' };
}

// 直近の週ポイントから次の段階を提案（少し上。下がらない）
export function suggestTier(currentTier, lastWeekPoints) {
  const t = currentTier || 1;
  if (lastWeekPoints >= (WEEK_TARGET[t] || 0)) return Math.min(t + 1, 7);
  return t;
}

// リザルト
export function rankOf(intendedRatio) { // S/A/B のみ（Cは作らない）
  if (intendedRatio >= 0.8) return 'S';
  if (intendedRatio >= 0.6) return 'A';
  return 'B';
}
export const REST_TICKETS_PER_WEEK = 1;
export const RECOVERY_SLEEP_SHARE = 0.7;  // 回復スコアのうち睡眠の重み（残りが休憩）
export const REST_GOAL_MIN = 30;         // 1日の休憩の目安（分）。回復スコアの満点ライン

// ドット
export const DOT_LINE_MS = 2000;

// ドットの声（F11：音声のお知らせ。アプリを開いている間だけ）
export const VOICE_HALF_MIN_TARGET = 10;    // 目標がこの分以上なら「半分きたよ」
export const VOICE_FIVE_MIN_TARGET = 15;    // この分以上なら「あと5分」
export const VOICE_ONE_MIN_TARGET = 3;      // この分以上なら「あと1分」（2分ジャブは終了だけ）
export const VOICE_STACK_GOAL5_MIN_TARGET = 30; // 修行の目標がこの分以上なら「目標まであと5分」
export const VOICE_OVERTIME_MIN = [5, 15, 30];  // 延長戦で声をかける経過分（責めない。区切りの提案だけ）
export const VOICE_STALE_SEC = 60;          // 画面に戻ったとき、これより前に過ぎた知らせは読まない
export const VOICE_RATE = 1.05;             // 話す速さ
export const VOICE_PITCH = 1.3;             // 声の高さ（小さなロボットらしく少し高め）
