# データモデル（契約）

保存先：`localStorage['hibinobori:v1']`（JSON）。読み書きは必ず `store` 経由。
形を変えるときは `core/store.js` の `SCHEMA_VERSION` を上げ、`migrate()` に変換処理を足し、`docs/decisions.md` に記録する。

## 全体

```js
{
  version: 1,
  player:   Player,
  tasks:    { [taskId]: Task },        // 全タスク（日付で絞り込む）
  templates: Template[],               // 定期タスク・決まった予定のひな形
  days:     { [dateKey]: Day },        // 'YYYY-MM-DD'
  weeks:    { [weekKey]: Week },       // 'YYYY-Www'
  mountains: { currentId: string|null, climbed: ClimbRecord[] },
  skills: { [id]: Skill },   // F12 修行の項目
  settings: { sound: true, haptics: true, dotLines: true }  // F10：stackKeepAwake?（修行中も画面を点けたまま。未定義＝OFF）  F11：voice?（ドットの声。未定義＝ON）
}
```

## Player
```js
{ xp: 0, level: 1, hp: 100, hpMax: 100, combo: 0,
  streak: 0, lastActiveDate: null, restTickets: 1, restTicketWeek: null,
  hpDate: null,        // F04：朝の判定をしたHPの日付（'YYYY-MM-DD'。config.HP_DAY_START_H 時で切り替え）
  sleepStartAt: null,  // F04：「寝る」を押した時刻（ISO。寝ている間だけ）
  lastSleep: null }    // F04：昨夜の睡眠 { start, end, hours, source: 'record'|'plan' }（plan＝1日マップの睡眠ブロックから見積り）
```
- `hpMax` はその日の上限。睡眠が `config.SLEEP_GOAL_H` 未満の翌日は `HP_MAX - HP_MAX_PENALTY`（減点ではなく上限の調整）

## Task
```js
{
  id: 't_xxxx',
  title: '週報を書く',
  weight: 'S' | 'M' | 'L',          // ポイントの重さ（config.POINTS）
  kind: 'quest' | 'recovery',        // recovery = 睡眠・休憩などの回復クエスト
  recoveryKind?: 'sleep' | 'rest' | 'meal',
  date: '2026-12-08',                // 実行予定日
  status: 'todo' | 'active' | 'done' | 'skipped',
  planned: false,                    // 1日マップに配置してから着手したら true（計画ボーナス）
  plannedStart?: '19:00',            // 1日マップ上の開始予定
  estimateMin?: 15,                  // 見積り（分）
  targetMin?: 15,                    // START時に選んだ目標タイム（分）
  startedAt?: ISO文字列,             // 最後に START（再開）した時刻
  pausedSec?: 754,                   // 中断前までに戦った秒数（中断中・再開後も保持。撃破時の経過＝pausedSec＋startedAt〜doneAt）
  pausedAt?: ISO文字列,              // 中断した時刻（中断中のみ）
  doneAt?: ISO文字列,
  inTime?: true,                     // 目標タイム内に撃破したか
  templateId?: 'tpl_xxxx',
  createdAt: ISO文字列,
  // F10 修行クエスト（時間を積み上げる型）
  mode?: 'sprint' | 'stack',         // 未定義は sprint（討伐。移行不要）
  // stack のとき：estimateMin＝積み上げ目標（1日マップのブロックの長さ）、targetMin＝START時の積み上げ目標（下限）
  stackedMin?: 72,                   // 撃破（修行完了）時に確定した積み上げ時間（分）
  weightPlanned?: 'L',               // 登録時の重さ（撃破時に weight を積んだ時間からの重さで上書きする前の値）
}
```
- stack の `inTime` は「目標まで積めたか」の意味で入れる（F05・F06 は無改修で動く）
- stack の `weight` は登録時は目標から、撃破時は実際に積んだ時間（おかわりは目標の +`STACK_OVERFLOW_CAP` まで）から決める（`config.stackWeight`）

## Template（定期タスク・決まった予定）
```js
{ id: 'tpl_xxxx', type: 'task' | 'block',
  title: '通勤', blockType?: BlockType, weight?: 'S'|'M'|'L',
  mode?: 'stack', estimateMin?: 60,   // F10：くり返しの修行クエスト（mode 未定義は討伐）
  start?: '07:00', end?: '08:00',
  days: [1,2,3,4,5]  // 曜日（0=日〜6=土）
}
```

## Day
```js
{
  date: '2026-12-08',
  blocks: Block[],      // 予定（1日マップ）
  log: LogEntry[],      // 実績（自動記録）
  closed: false,        // 夜のリザルトを確定したか
  result?: DayResult
}
```
- `Block`：`{ id, type: BlockType, start: 'HH:MM', end: 'HH:MM', taskId?, templateId?, label }`
  - `end` は `'24:00'` もあり。日をまたぐ予定は当日分と翌朝分に分けて置く
  - `blocks` が未定義の日は、F03 がテンプレートから生成する（他機能は blocks を入れずに Day を作ること）
  - タスクのブロック（`taskId` あり）は `task.plannedStart` と `estimateMin` から F03 が作り直す。回復クエストは type が rest/sleep/meal になる
- `BlockType`：`'sleep' | 'commute' | 'meal' | 'work' | 'family' | 'free' | 'task' | 'rest'`
  - `free` は「余白」。意図した時間として数える
- `LogEntry`：`{ type: BlockType, start: ISO, end: ISO | null, taskId? }`（`end: null` は戦闘中＝記録中）
- `DayResult`：`{ defeated, points, intendedRatio, planRate, recoveryScore, rank: 'S'|'A'|'B' }`

## Week
```js
{ weekKey: '2026-W50', mountainId: 'takao', targetPoints: 10,
  points: 0, campsReached: 0, summitedAt: null, recoveryPoints: 0 }
```

同じ週に登頂して次の山へ進んだとき（F06・2026-12-09 追加。未定義なら1座目として扱う。移行は不要）：
- `leg`：その週の何座目か（未定義＝1）
- `basePoints`：前の山までに使った週ポイント（未定義＝0）。`points` は「週ポイント − basePoints」＝今の山の進み
- `weekPoints`：その週の合計ポイント
- `mountainId`・`targetPoints`・`campsReached`・`summitedAt` は今登っている山のもの。前の山の登頂は `mountains.climbed` に残る

## ClimbRecord
```js
{ mountainId: 'takao', weekKey: '2026-W49', summitedAt: ISO文字列, leg?: 1 }   // leg：その週の何座目か（未定義＝1）
```

## 山データ（静的：`app/data/mountains.json`）
```js
{ id: 'fuji', name: '富士山', nameEn: 'Mount Fuji', country: 'JP', region: '山梨県・静岡県',
  elevation: 3776, tier: 4, lat: 35.3606, lng: 138.7274,
  verified: false,   // 標高・座標を公的情報で確認したら true
  cards: [ { camp: 1, tag: '歴史', title: '…', body: '3行以内（70字まで）' } ]  // camp: 1〜5（5=山頂）。tag は見出し（地形・歴史・植物・名所など）
  // 入手したカードは保存しない。weeks[*].campsReached・summitedAt と mountains.climbed から F07 が計算する
}
```

## 修行の項目（F12）
```js
Skill {
  id: 'sk_…',
  name: '統計検定',          // 30字まで
  color: 'cyan',             // config.SKILL_COLORS（cyan/violet/gold/hot/ok/warn）
  defaultMin: 30,            // ワンタップで始めるときの目標（分）
  weeklyGoalMin?: 180,       // 週の目標（なしなら項目なし）
  order: 0,
  archived?: true,           // 一覧から隠す（記録は残る）
  createdAt: '…',
}
Task { skillId?: 'sk_…' }    // 修行（mode:'stack'）のときだけ。項目からのワンタップ修行・クエスト登録での選択で付く
```
- 項目ごとの時間は保存しない。`status:'done'` かつ `mode:'stack'` のタスクの `stackedMin` を `skillId` ごとに毎回集計する
- `skillId` 付きのタスクは1日の登録上限（capCount）に数えない
