# F02 バトル（START・撃破・制限時間・コンボ・XP）

## 目的
アプリの心臓部。**着手を速くし、撃破の手応えを返す**。

## 範囲（MVP）
- クエストを選んで START。目標タイムを選ぶ（候補：見積り／前回実績／5・15・25・45分）。「2分だけ」ボタン（ジャブ）もある
- 戦闘画面 `#/battle`：大きな残り時間、敵（タスク）のHPバーが時間とともに減る演出、「撃破」ボタン
- 残り3分で緊張演出。0分を過ぎたら **延長戦**（色が変わるだけ。減点なし）→ `task:overtime`
- 撃破：エフェクト＋効果音＋振動（設定OFF可）。XP加算、ポイント計算
  - XP = `config.XP[weight]` × （時間内なら `config.IN_TIME_MULT`）× コンボ倍率
  - ポイント = `config.POINTS[weight]` ＋（`task.planned` なら `config.PLAN_BONUS`）
- コンボ：撃破から `config.COMBO_WINDOW_MIN` 分以内に次をSTARTすると継続。倍率は `config.comboMult(count)`
- レベル：累計XPが `config.xpForLevel(level)` を超えたら `level:up`
- 撃破後、残りのクエストから次の1件を提示（「次の敵」）
- アプリを閉じても戦闘中の状態が復元される（`startedAt` から計算）

## 対象外
- HPの増減（F04がイベントで処理）、週の山の標高（F06）

## イベント
- 発行：`task:started` / `task:overtime` / `task:defeated` / `combo:changed` / `xp:gained` / `level:up`
- 購読：`task:updated`（戦闘中タスクの変更反映）

## 受け入れ基準
- [x] 一覧からSTARTまで2タップ以内
- [x] 目標タイム内の撃破でXPが2倍、超過でも通常XPがもらえる（減点なし）
- [x] 戦闘中にリロードしても残り時間が正しく続く
- [x] コンボがつながる／切れる
- [x] `task:defeated` の中身が architecture.md の通り
- [x] テスト：XP・ポイント・コンボ・レベルアップの計算（純粋関数に切り出してテスト）
