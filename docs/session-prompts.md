# 各セッションの開始プロンプト

新しいセッション（Claude Code / Codex CLI）を `hibinobori` フォルダで開き、下のブロックをそのまま貼り付けて使う。
`Fxx` と機能名だけ差し替えればよい。

## 共通テンプレート

```
ヒビノボリの F02（バトル）を開発します。
1. CLAUDE.md を読み、書かれている順番で docs を読んでください
2. docs/features/F02-battle.md の範囲と受け入れ基準に沿って実装してください
3. 編集してよいのは app/js/features/battle/ と app/tests/battle.test.js と STATUS.md の自分の行だけです
   共有ファイル（core・tokens.css・data・イベント表）を変える必要があれば、先に理由を説明して確認を取ってください
4. 作業前に git で feature/F02-battle ブランチを作ってください
5. 終わったら tests/run.html で全テストが緑になることを確認し、STATUS.md を更新し、
   受け入れ基準のチェック結果を報告してください
```

## 機能ごとの差し替え表

| ID | 機能名 | フォルダ | テストファイル | ブランチ |
|---|---|---|---|---|
| F01 | クエスト登録 | `features/quest/` | `tests/quest.test.js` | `feature/F01-quest` |
| F02 | バトル | `features/battle/` | `tests/battle.test.js` | `feature/F02-battle` |
| F03 | 1日マップ | `features/daymap/` | `tests/daymap.test.js` | `feature/F03-daymap` |
| F04 | HPと回復クエスト | `features/hp/` | `tests/hp.test.js` | `feature/F04-hp` |
| F05 | 夜のリザルト | `features/result/` | `tests/result.test.js` | `feature/F05-result` |
| F06 | 週の山 | `features/mountain/` | `tests/mountain.test.js` | `feature/F06-mountain` |
| F07 | 見どころカード・地図 | `features/cards/` ＋ `data/mountains.json` | `tests/cards.test.js` | `feature/F07-cards` |
| F08 | ドット | `features/dot/` | `tests/dot.test.js` | `feature/F08-dot` |
| F09 | 公開・仕上げ | 全体 | — | `feature/F09-release` |

## 並行で進めるときの注意
- 同時に動かすセッションは、STATUS.md の依存関係で前提が「完了」になっている機能だけにする
- 並行セッションは `git worktree` で別フォルダに分けると安全
  ```
  git worktree add ../hibinobori-F02 -b feature/F02-battle
  ```
- マージは1本ずつ。マージ後に tests/run.html を再確認する
