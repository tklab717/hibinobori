# アーキテクチャ

## フォルダ構成

```
hibinobori/
├─ CLAUDE.md / AGENTS.md     開発ルール（同じ内容。Claude Code用とCodex用）
├─ README.md
├─ docs/
│   ├─ app-proposal.md       企画書
│   ├─ proposal-slides.html  提案スライド
│   ├─ architecture.md       このファイル
│   ├─ data-model.md         保存データの形
│   ├─ STATUS.md             機能ごとの進み具合
│   ├─ decisions.md          共有ファイル（契約）の変更記録
│   ├─ session-prompts.md    各セッションの開始用プロンプト
│   └─ features/Fxx-*.md     機能ごとの仕様書
├─ design/                   アイコン・ロゴ（SVG）
└─ app/                      ← 公開ルート（GitHub Pages）
    ├─ index.html
    ├─ manifest.webmanifest
    ├─ sw.js                 Service Worker（オフライン対応）
    ├─ css/
    │   ├─ tokens.css        色・余白・フォントの変数（契約）
    │   └─ base.css          共通レイアウト
    ├─ assets/               アイコン画像など
    ├─ data/
    │   └─ mountains.json    山のデータ（契約）
    ├─ js/
    │   ├─ main.js           起動処理。各機能の init を呼ぶ
    │   ├─ core/             共通部品（契約）
    │   │   ├─ store.js      状態の読み書き・保存
    │   │   ├─ bus.js        イベントバス
    │   │   ├─ time.js       日付・週・時刻の計算
    │   │   ├─ router.js     画面の切り替え（#/today など）
    │   │   ├─ config.js     ゲームバランスの数値
    │   │   ├─ ui.js         小さな共通UI部品（トースト・振動・効果音）
    │   │   └─ dev-fixtures.js 開発用のサンプルデータ
    │   └─ features/         機能ごとのフォルダ（担当セッションだけが編集）
    │       ├─ quest/        F01 クエスト登録
    │       ├─ battle/       F02 START・撃破・制限時間・コンボ
    │       ├─ daymap/       F03 1日マップ
    │       ├─ hp/           F04 HPと回復クエスト
    │       ├─ result/       F05 夜のリザルト・連続記録
    │       ├─ mountain/     F06 週の山
    │       ├─ cards/        F07 見どころカード・地図リンク
    │       ├─ dot/          F08 相棒キャラ「ドット」
    │       ├─ voice/        F11 ドットの声（音声のお知らせ）
    │       ├─ skills/       F12 修行の項目（スキルアップ時間の見える化）
    │       └─ settings/     F09 設定・データの書き出し／読み込み
    └─ tests/
        ├─ run.html          テストランナー（ブラウザで開く）
        ├─ harness.js        小さなテスト関数（test / assert）
        └─ *.test.js         テスト（機能ごとにファイルを分ける）
```

## 機能の組み込み方

各機能は `app/js/features/<名前>/index.js` で `init(ctx)` を export する。`main.js` がすべての機能を順番に呼ぶ。

```js
// app/js/features/battle/index.js
export function init({ store, bus, router, time, config, ui }) {
  router.register('battle', { title: 'バトル', icon: '⚔', render: (el) => { /* 画面を描く */ } });
  bus.on('task:defeated', ({ task }) => { /* … */ });
}
```

- 画面を持つ機能は `router.register(name, { title, icon, render(el), order })` で登録する（下のタブに並ぶ）
- 画面を持たない機能（例：ドット）は `document.getElementById('overlay')` に要素を置く
- `render(el)` は画面に入るたびに呼ばれる。`el` の中身は毎回作り直してよい
- 状態が変わったら画面を描き直したいときは `store.subscribe(fn)` を使い、戻り値の解除関数を画面離脱時に呼ぶ（`render` が返した関数は画面離脱時に呼ばれる）

## コアAPI（契約）

### store（`core/store.js`）
| 関数 | 説明 |
|---|---|
| `store.get()` | 現在の状態（読み取り専用として扱う） |
| `store.update(draft => { … })` | 状態を変更して保存。下書きを直接書き換える |
| `store.subscribe(fn)` | 変更を購読。解除関数を返す |
| `store.reset()` | 初期状態に戻す（開発用） |

### bus（`core/bus.js`）
| 関数 | 説明 |
|---|---|
| `bus.on(type, fn)` | 購読。解除関数を返す |
| `bus.emit(type, payload)` | 発行 |

### time（`core/time.js`）
| 関数 | 説明 |
|---|---|
| `time.now()` | 現在時刻（Date）。テストでは `time.setNow()` で固定できる |
| `time.dateKey(d?)` | `'YYYY-MM-DD'`（端末のローカル日付） |
| `time.weekKey(d?)` | `'YYYY-Www'`（月曜始まりのISO週） |
| `time.hm(d?)` / `time.minutesOf('HH:MM')` | 時刻⇔分の変換 |

### ui（`core/ui.js`）
`ui.toast(text)`、`ui.vibrate(pattern)`、`ui.sound(name)`（設定がOFFなら何もしない）、`ui.h(tag, attrs, ...children)`（要素を作る小さな関数）

## イベント契約

他の機能とは、次のイベントだけでつながる。**発行元**だけがそのイベントを出す。

| イベント | 発行元 | 中身 | 主な購読先 |
|---|---|---|---|
| `task:created` | F01 quest / F12 skills（ワンタップ修行） | `{ task }` | daymap, dot |
| `task:updated` | F01 quest / F03 daymap | `{ task }` | daymap, battle |
| `task:deleted` | F01 quest | `{ taskId }` | daymap |
| `task:started` | F02 battle | `{ task, targetMinutes, resumed? }`（resumed=true は中断からの再開） | daymap（実績記録）, dot, hp |
| `task:overtime` | F02 battle | `{ task }` | dot |
| `task:defeated` | F02 battle | `{ task, xp, points, combo, inTime, planned, mode, stackedMin? }`（F10：mode は 'sprint'/'stack'。stack の inTime＝目標まで積めた、stackedMin＝積んだ分） | mountain, hp, result, dot |
| `task:paused` | F02 battle | `{ task, pausedAt, elapsedSec }`（status は todo に戻り、task.pausedSec に経過を残す） | daymap（そこまでの実績を区切って残す）, dot |
| `task:retreated` | F02 battle | `{ task }`（status は todo に戻る） | daymap（記録中の実績を取り消す）, dot |
| `combo:changed` | F02 battle | `{ count }` | dot |
| `xp:gained` | F02 battle | `{ amount, total }` | dot |
| `level:up` | F02 battle | `{ level }` | dot, quest（上限の更新） |
| `hp:changed` | F04 hp | `{ hp, hpMax, delta, reason }` | dot |
| `recovery:done` | F04 hp | `{ task, kind }` | mountain, result |
| `day:closed` | F05 result | `{ date, result }` | mountain, dot |
| `week:progress` | F06 mountain | `{ weekKey, points, targetPoints, altitude, mountainId }` | cards, dot |
| `mountain:camp` | F06 mountain | `{ mountainId, campIndex }`（0始まり。0〜3＝キャンプ1〜4。山頂は summit のみ） | cards, dot |
| `mountain:summit` | F06 mountain | `{ mountainId, weekKey }` | cards, dot |
| `dot:say` | だれでも | `{ text, mood?, ms? }` | dot |

（F11 voice は新しいイベントを出さない。`task:started`・`task:defeated`・`task:paused`・`task:retreated`・`level:up`・`settings:changed`・`app:ready` を購読し、時刻の知らせに合わせて `dot:say` を出す）
| `settings:changed` | F09 settings | `{ key, value }`（設定画面でスイッチを切り替えたとき。保存は済んでいる） | （今は購読なし。store を見ればよい） |
| `app:ready` | main.js | `{}` | 全機能 |

イベントを足すときはこの表に追記し、`docs/decisions.md` に1行残す。

## 画面（タブ）

| ルート | 担当 | 内容 |
|---|---|---|
| `#/today` | F03 daymap（F01のクエスト一覧を内包） | 1日マップと今日のクエスト |
| `#/battle` | F02 battle | 出撃（敵の一覧→目標タイムでSTART）・戦闘中のタイマー・撃破リザルト。`#/battle?task=<id>` でその敵の目標タイム選択を開いて表示。`&start=1` を付けると目標選択を飛ばしてすぐSTART（F12） |
| `#/skills` | F12 skills | 修行の項目（今週の合計・項目カード。タップで修行開始）。`#/skills?id=<id>` で項目の詳細（累計・段位・週の棒グラフ・日のマス目・最近の記録） |
| `#/mountain` | F06 mountain | 今週の山と標高 |
| `#/result` | F05 result | 夜のリザルト・記録 |
| `#/zukan` | F07 cards | 山の図鑑（手に入れた見どころカード・地図で見る） |
| `#/settings` | F09 settings | 設定（タブには出さない。ヘッダー右の ⚙ から）。`hidden: true` で登録 |

F03の予定と実績のタイムラインは `features/daymap/timeline.js` の `renderTimeline(el, { date, mode: 'compare' })` で他の画面（F05）にも置ける（解除関数を返す）。

F04のHPゲージは `features/hp/gauge.js` の `mountHpGauge(el)`（解除関数を返す）。F04がヘッダー（#header-slot）の左端に置く。タップでHPシート（HP・上限・昨夜の睡眠・「寝る／起きた」）が開く。

F01のクエスト登録UIは、F03の画面から呼ばれる部品（`features/quest/ui.js` の `mountQuestPanel(el)`）として提供する。F03が未完成の間は、F01が仮の `#/quests` 画面を登録して動作確認してよい。
