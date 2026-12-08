# ヒビノボリ（HIBINOBORI）開発ガイド

> このファイルは CLAUDE.md と同じ内容です（Codex CLI 用）。編集するときは両方そろえてください。

タスクをゲーム感覚でこなし、週ごとに日本・世界の実在の山を登っていくタスク管理アプリ。
キャッチコピー：日々、登る。

このファイルは、機能ごとに別々のセッション（Claude Code / Codex CLI）で開発を進めるための共通ルールです。
**作業を始める前に必ず全部読むこと。**

## 最初に読む順番

1. このファイル
2. `docs/STATUS.md` … 各機能の進み具合と担当
3. `docs/architecture.md` … フォルダ構成・コアAPI・イベント契約
4. `docs/data-model.md` … 保存データの形
5. 担当機能の仕様書 `docs/features/Fxx-*.md`
6. 必要に応じて `docs/app-proposal.md`（企画書。仕様の背景）

## 技術ルール

- **ビルド不要の静的サイト**。素のHTML/CSS/JavaScript（ES Modules）。npm・バンドラ・フレームワークは使わない
- 外部ライブラリ・外部CDNは使わない（オフラインPWAとして動かすため）
- 保存は `localStorage`（コアの `store` 経由のみ。直接触らない）
- 公開先は GitHub Pages。`app/` フォルダがそのまま公開ルート
- 対象はスマホ（iPhone Safari）優先。片手操作・縦画面
- UIの文言は日本語。コードのコメントも日本語でよい
- 色・余白・フォントは `app/css/tokens.css` の変数だけを使う（直書きしない）
- 公開ルート `app/` にファイルを足したら `app/sw.js` の ASSETS に追加し、`CACHE_VERSION` を上げる（`tests/sw.test.js` が漏れを検出する）

## 起動とテスト

```bash
cd app
python3 -m http.server 8000
```

- アプリ：http://localhost:8000/
- テスト：http://localhost:8000/tests/run.html（全テストが緑になること）
- 開発中に保存データを消す：ブラウザのコンソールで `localStorage.removeItem('hibinobori:v1')`

## 並行開発のルール（重要）

1. **自分の機能フォルダだけを編集する**：`app/js/features/<機能名>/` と、自分の仕様書・テスト
2. **共有ファイルは「契約」**。次のファイルを変えるときは、変更内容と理由を `docs/decisions.md` に追記してから変える
   - `app/js/core/*`（store・bus・time・router・config）
   - `docs/data-model.md`・`docs/architecture.md` のイベント表
   - `app/css/tokens.css`・`app/data/*.json`
3. **他の機能とはイベントでつながる**。他の機能のファイルを `import` しない。必要な情報はイベントか `store` から受け取る
4. 新しいイベントを足すときは `docs/architecture.md` のイベント表に追記する（既存イベントの形は変えない。変えるなら decisions.md に記録）
5. ゲームバランスの数値（XP・ポイント・上限など）は `app/js/core/config.js` に集約。機能側に数字を直書きしない
6. 作業の最初と最後に `docs/STATUS.md` の自分の行を更新する

## Git の進め方

- ブランチ：`feature/Fxx-<名前>`（例：`feature/F02-battle`）
- 小さくコミット。メッセージは日本語でよい（例：`F02: 目標タイム選択を追加`）
- `main` へは、テストが全部緑・受け入れ基準を満たしてからマージ

## 完了の定義（Definition of Done）

- 仕様書の「受け入れ基準」をすべて満たす
- `app/tests/` に自分の機能のテストを追加し、`run.html` で全テストが緑
- スマホ幅（390px）で表示が崩れない
- `docs/STATUS.md` を「完了」にし、残課題があれば書く

## デザインの原則（全機能共通）

- **責めない**：時間超過・未達成・休んだ日を失敗として扱わない。減点しない
- **入力は最小**：1件3秒で登録できること。操作は「START」と「撃破」が主役
- **手応えを返す**：撃破時はエフェクト・効果音・振動（設定でOFF可）
- **かっこよく**：ダーク背景＋ネオン（tokens.css）。大きな数字
- **ドットは邪魔しない**：セリフは1行・2秒で消え、操作をふさがない

## 困ったとき

- 仕様があいまい → 企画書 `docs/app-proposal.md` に沿って最も自然な解釈で進め、`docs/decisions.md` に記録
- 他の機能が未完成で必要なデータがない → `app/js/core/dev-fixtures.js` のサンプルデータを使って進める
