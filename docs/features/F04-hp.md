# F04 HPと回復クエスト

## 目的
休むことを「サボり」ではなく **次の敵を倒すための回復** にする。

## 範囲（MVP）
- HP：タスク撃破で `config.HP_COST[weight]` 減る（下限0。0でも作業はできる＝罰にしない）
- 回復クエスト（`kind:'recovery'`）の撃破で回復：休憩 `config.HP_REST`、食事 `config.HP_MEAL`
- 睡眠：前夜の睡眠が `config.SLEEP_GOAL_H` 時間以上なら朝にHP満タン。足りなければ翌日の `hpMax` が少し下がる（`config.HP_MAX_PENALTY`、減点ではなく上限調整）
- 睡眠の記録：MVPは「寝る」「起きた」ボタン（または1日マップの睡眠ブロックをそのまま採用）
- HPゲージの表示部品 `features/hp/gauge.js` の `mountHpGauge(el)` を提供（ヘッダーなどに置ける）

## イベント
- 発行：`hp:changed` / `recovery:done`
- 購読：`task:defeated`、`app:ready`（朝の回復判定）

## 受け入れ基準
- [x] 撃破でHPが減り、休憩クエストで戻る
- [x] 7時間以上寝た翌朝は満タン
- [x] HPが0でもSTARTできる（警告だけ。ドットが「少し休もう」）
- [x] テスト：HP計算・睡眠判定

## 実装メモ（12/8）
- ファイル：`logic.js`（計算・純粋関数）／`gauge.js`（ゲージとHPシート）／`index.js`（イベント）／`hp.css`
- 睡眠の記録：①HPシートの「寝る」「起きた」 ②睡眠の回復クエストを撃破 ③どちらもなければ1日マップの睡眠ブロックで見積り（①②が優先）
- 3時間未満の睡眠は仮眠（休憩と同じ +HP_REST）。HPの日付は4時で切り替え（config.HP_DAY_START_H）
- 「寝る」のまま朝にアプリを開くと、HPシートが自動で開く
