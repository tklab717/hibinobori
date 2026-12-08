# F09 公開・仕上げ

## 範囲
- `app/` を GitHub Pages で公開（`github-deploy` スキルを利用可）
- PWA：ホーム画面に追加でき、オフラインで動く（`sw.js` のキャッシュ一覧を全ファイル分に更新、`CACHE_VERSION` を上げる）
- アイコン：`design/icon.svg` から 180/192/512px のPNGを作り `app/assets/` へ。manifest と apple-touch-icon を設定
- 起動画面：`design/logo-splash.svg`
- 全機能を通した動作確認（朝の登録→START→撃破→夜のリザルト→週の山）
- データのエクスポート／インポート（JSON）を設定画面に追加

## 受け入れ基準
- [ ] iPhoneのホーム画面に追加して起動できる
- [ ] 機内モードでも動く
- [ ] 1日の流れを通しで操作して不具合がない
