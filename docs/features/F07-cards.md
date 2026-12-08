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
- [ ] キャンプ到達でカードが出る（閉じても図鑑から読める）
- [ ] 「地図で見る」でGoogleマップが正しい場所で開く
- [ ] 10座すべて `verified: true`、カード各5枚
