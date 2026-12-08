# F09 公開・仕上げ

## 範囲
- `app/` を GitHub Pages で公開（`github-deploy` スキルを利用可）
- PWA：ホーム画面に追加でき、オフラインで動く（`sw.js` のキャッシュ一覧を全ファイル分に更新、`CACHE_VERSION` を上げる）
- アイコン：`design/icon.svg` から 180/192/512px のPNGを作り `app/assets/` へ。manifest と apple-touch-icon を設定
- 起動画面：`design/logo-splash.svg`
- 全機能を通した動作確認（朝の登録→START→撃破→夜のリザルト→週の山）
- データのエクスポート／インポート（JSON）を設定画面に追加

## 受け入れ基準
- [ ] iPhoneのホーム画面に追加して起動できる（実機での確認待ち。manifest・アイコン・apple-touch-icon は設定済み）
- [x] 機内モードでも動く（ヘッドレスChromeでSW登録→オフラインで全画面を表示して確認。実機でも確認する）
- [x] 1日の流れを通しで操作して不具合がない（登録→START→撃破→今日を締める→週の山・見どころカードまで自動操作で確認）

## 実装メモ（12/8）
- 設定は `features/settings/`（logic.js：書き出し/読み込み、index.js：画面）。読み込みは確認カードを出してから置き換え、再読み込みで全機能を初期化し直す
- 書き出しは iPhone では共有シート（「ファイルに保存」）、使えない環境ではダウンロード
- 公開とiPhoneでの確認手順は `docs/release.md`
