# F07 見どころカード・地図リンク

## 目的
登るほど **教養が増える**。本物の景色はGoogleマップで見る。

## 範囲（MVP）
- `mountain:camp` / `mountain:summit` でその山のカードを表示（3行以内。開くかは自由）
- カードに「地図で見る」：`https://www.google.com/maps/search/?api=1&query=緯度,経度` を新しいタブで開く
- 山の図鑑（簡易）：登った山と開いたカードの一覧
- **山データの整備**：`data/mountains.json` の10座について、標高・座標を公的情報（国土地理院など）で確認して `verified: true` にし、各山5枚のカード本文を書く（事実は出典を確認。出典メモは `docs/mountain-sources.md` に残す）

## 対象外
- Google Earth の登頂演出、世界の山100座（Phase 2）
- 写真のアプリ内表示（権利の問題があるため使わない）

## イベント
- 購読：`mountain:camp` / `mountain:summit` / `week:progress`

## 受け入れ基準
- [x] キャンプ到達でカードが出る（閉じても図鑑から読める）
- [x] 「地図で見る」でGoogleマップが正しい場所で開く
- [x] 10座すべて `verified: true`、カード各5枚

## 実装メモ（12/8）
- カード番号：`mountain:camp` の campIndex 0〜3 → カード1〜4、`mountain:summit` → カード5（山頂）
- 表示：F06 の演出と重ならないよう、キャンプは2.4秒後・登頂は8.2秒後にチップを出す。タップでシート、×か9秒で消える。ドットが「見どころが開いたよ」と1行
- 図鑑 `#/zukan`：段階→標高の順。手に入れたカードはタップで読める。各山に「地図で見る」
- 入手判定は保存データを増やさず、`weeks[*].campsReached`・`summitedAt` と `mountains.climbed` から計算（logic.js の `unlockedCards`）
- 山データの点検：`checkMountain()`（`?debug` で起動時にコンソールへ）。テストでも10座を点検
