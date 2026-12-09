# F06 週の山

## 目的
**1週間でどれだけ多くのタスクを意識してこなせたか** を、山の標高で見せる。

## 範囲（MVP）
- 週の開始（月曜）に今週の山を決める。直近の実績から「少し上」を提案（`config.suggestTier()`）し、同じ段階の山から選べる
- 週ポイント＝撃破ポイントの合計（回復は週 `config.RECOVERY_POINT_CAP` まで）
- 標高 = 山の標高 × min(1, points / targetPoints)。目標は `config.WEEK_TARGET[tier]`
- キャンプ（5段階：20/40/60/80/100%）到達で `mountain:camp`、100%で `mountain:summit`
- 画面 `#/mountain`：山のシルエット（自作SVG）とドットの現在位置、標高の数字、残りポイント
- 未達の週もランクは下がらない（同じ段階に再挑戦）
- 登頂記録 `mountains.climbed`
- 山データは `data/mountains.json`（MVPは日本の10座）

## イベント
- 発行：`week:progress` / `mountain:camp` / `mountain:summit`
- 購読：`task:defeated`、`recovery:done`、`app:ready`（週の切り替え）

## 受け入れ基準
- [x] 撃破するたびに標高が上がる
- [x] キャンプ到達・登頂で演出とイベント
- [x] 週が変わると新しい山を選べる。未達でも段階は下がらない
- [x] 登頂したら同じ週のうちに「次の山へ」進める（おすすめは一段上、段階タブでどの段階からも選べる・目標を超えたptは持ち越し。2026-12-09 追加）
- [x] テスト：標高計算、キャンプ判定、週切り替え、段階の提案
