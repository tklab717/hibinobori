# F03 1日マップ

## 目的
1日を1本のタイムラインで見せ、**予定と実績を比べられる**ようにする。

## 範囲（MVP）
- 画面 `#/today`（メイン画面）：縦長の24時間タイムライン（今の時刻に線、起動時はそこへスクロール）
- 決まった予定（睡眠・通勤・食事など）をテンプレートから自動配置
- F01の `mountQuestPanel` を画面内に表示し、クエストをタイムラインの空き枠へドラッグ（スマホはタップ→時刻選択でも可）
  - 配置したタスクは `planned: true`, `plannedStart` を設定し `task:updated`
- 空き時間の提案：次の空き枠を見つけて `dot:say`（例「19時に30分空いてるよ」）
- 実績の自動記録：`task:started`〜`task:defeated` の区間を `days[date].log` に追加
- 「余白（free）」ブロックを置ける
- 予定と実績の2列表示（リザルト用に `features/daymap/timeline.js` の `renderTimeline(el, { date, mode:'compare' })` を提供）

## 対象外
- 指標の計算（F05）

## イベント
- 発行：`task:updated`（配置時）、`dot:say`
- 購読：`task:created` / `task:deleted` / `task:started` / `task:defeated` / `recovery:done`

## 受け入れ基準
- [ ] 起動すると今の時刻付近が見える
- [ ] クエストを時間枠に置け、置いたものは `planned: true` になる
- [ ] START〜撃破の時間が実績列に自動で出る
- [ ] 390px幅で文字が重ならない
- [ ] テスト：空き枠の検出、ブロック重なりの判定、ログ追加
