# ヒビノボリ（HIBINOBORI）

日々、登る。— タスクをゲーム感覚でこなし、週ごとに日本・世界の実在の山を登っていくタスク管理アプリ。

## すぐ動かす

```bash
cd app
python3 -m http.server 8000
```
- アプリ：http://localhost:8000/
- テスト：http://localhost:8000/tests/run.html

## 開発の進め方
- ルール：`CLAUDE.md`（Codex は `AGENTS.md`、同じ内容）
- 進み具合：`docs/STATUS.md`
- 新しいセッションの始め方：`docs/session-prompts.md`
- 公開とiPhoneへのインストール：`docs/release.md`

## フォルダ
- `app/` アプリ本体（GitHub Pages の公開ルート）
- `docs/` 企画書・設計・機能ごとの仕様書
- `design/` アイコン・ロゴ（SVG）
