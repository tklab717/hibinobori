# 開発ステータス

各セッションは作業の最初に「進行中」、最後に「完了」へ更新する。

| ID | 機能 | 仕様書 | フォルダ | 依存 | 目安 | 状態 | メモ |
|---|---|---|---|---|---|---|---|
| F00 | 土台（コア・PWA・テスト） | architecture.md | `js/core/` ほか | なし | 12/8 | ✅ 完了 | 骨組みを用意済み |
| F01 | クエスト登録 | F01-quest.md | `features/quest/` | F00 | 12/9 | ✅ 完了 | `mountQuestPanel(el,{date})` 提供済み。仮画面 `#/quests` はF03組み込み後に削除。sw.js の ASSETS に quest の logic.js/ui.js/quest.css 追加はF09で |
| F02 | バトル（START・撃破・制限時間・コンボ・XP） | F02-battle.md | `features/battle/` | F01 | 12/10〜11 | ✅ 完了 | `#/battle?task=<id>` で出撃画面へ。撤退は `task:retreated`（F03は実績の取り消しに使う）。sw.js の ASSETS に battle の logic.js/ui.js/battle.css 追加はF09で |
| F03 | 1日マップ | F03-daymap.md | `features/daymap/` | F01 | 12/10〜11 | ✅ 完了 | 「今日」画面＝1日マップ＋クエスト（タブ切替で `mountQuestPanel` を内包）。F05向けに `timeline.js` の `renderTimeline(el,{date,mode:'compare'})`。sw.js の ASSETS に daymap の logic.js/timeline.js/ui.js/daymap.css 追加はF09で。F01の仮画面 `#/quests`（下のタブ「クエスト」）は不要になったので削除してよい。12/8 改善：撃破したクエストを予定の列に名前＋撃破時刻で表示（置かずにこなした分も「撃破の印」で表示） |
| F04 | HPと回復クエスト | F04-hp.md | `features/hp/` | F02 | 12/14 | ✅ 完了 | ヘッダー左端にHPゲージ（`mountHpGauge(el)`）。タップでHPシート（上限・昨夜の睡眠・「寝る／起きた」）。撃破で減り、回復クエスト撃破で戻して `recovery:done` を発行。朝の判定は4時切り替え・実測→なければ1日マップの睡眠ブロック。F05向け：昨夜の睡眠は `player.lastSleep`。sw.js の ASSETS に hp の logic.js/gauge.js/hp.css 追加はF09で |
| F05 | 夜のリザルト・連続記録 | F05-result.md | `features/result/` | F02, F03 | 12/15〜16 | ✅ 完了 | 画面 `#/result`：ランク（リング）・意図した時間・撃破/計画の達成率/回復スコア・連続記録と休息チケット・「今日を締める」・予定と実績のタイムライン（F03）・これまでの記録（タップでその日を表示）。4時前は前日を締める。締め忘れは起動時・画面復帰時に自動で締める（自動締めでは `day:closed` を出さずトーストのみ）。締めた後の撃破は結果に自動反映。sw.js の ASSETS に result の logic.js/ui.js/result.css 追加はF09で |
| F06 | 週の山 | F06-mountain.md | `features/mountain/` | F02 | 12/14〜15 | ✅ 完了 | 画面 `#/mountain`（山選び→今週の山：SVGの山・ドットの位置・標高・キャンプ・内訳・登頂記録）。登頂演出は全画面で重ねる。週ptは撃破タスクから再計算（回復は週5ptまで）。campIndex は0始まり・山頂は summit のみ。12/9：登頂後は同じ週に「次の山へ」（一段上・超過ptは持ち越し）。sw.js の ASSETS に mountain の logic.js/ui.js/mountain.css 追加はF09で |
| F07 | 見どころカード・地図リンク | F07-cards.md | `features/cards/` | F06 | 12/17 | ✅ 完了 | 10座の標高・位置を国土地理院で確認し `verified: true`、カード各5枚（出典は `docs/mountain-sources.md`）。キャンプ到着・登頂でカードのチップ→タップで読む（「地図で見る」でGoogleマップ）。画面 `#/zukan`（山の図鑑。入手カードは週の記録と登頂記録から計算し、保存データは増やしていない）。下のタブが6つになったので、F09でF01の仮タブ「クエスト」を外すと5つに戻る。sw.js の ASSETS に cards の logic.js/ui.js/cards.css 追加はF09で。山の画面から図鑑への導線はF06側で足すとよい |
| F08 | 相棒キャラ「ドット」 | F08-dot.md | `features/dot/` | F00（イベントのみ） | 12/10〜12 | ✅ 完了 | 右下に常駐（バトル画面では右上）。表情8種＋セリフ集 `lines.js`。他機能からは `dot:say {text, mood?, ms?}`（mood: normal/ready/joy/tense/sweat/sleep/guide/tired）。セリフは待ち行列で重ならない。設定 `settings.dotLines` のON/OFF画面はF09で。sw.js の ASSETS に dot の logic.js/lines.js/ui.js/dot.css 追加はF09で。成長パーツはPhase 2 |
| F09 | 公開（GitHub Pages）・仕上げ | F09-release.md | 全体（新規 `features/settings/`） | 全部 | 12/18 | ✅ 完了 | sw.js の ASSETS を全ファイル化（`tests/sw.test.js` が main.js からの読み込みを照合）・CACHE_VERSION v6。F01の仮タブ「クエスト」を削除（タブは5つ）。設定画面 `#/settings`（ヘッダー右の ⚙。効果音・振動・ドットのセリフ・修行中の画面点灯・データの書き出し/読み込み・最新版に更新）。起動画面（`assets/logo-splash.svg`、0.7秒）。幅400px以下ではヘッダーのロゴ文字を隠す。残り：iPhone実機でホーム画面追加・機内モード起動の確認（手順は docs/release.md） |
| F10 | 修行クエスト（時間を積み上げる型） | F10-stack.md | `features/quest/`・`features/battle/` | F01, F02 | — | ✅ 完了 | 登録欄の「⏳ 修行」＋目標30/60/90/120分。タイトル（`1時間`・`90分`・勉強/練習など）から自動提案（「自動提案 ✕」で外せる）。修行画面は積んだ時間／目標と下から満ちるゲージ、15分ごとの節目、目標到達の演出、おかわり（+50%まで）。重さは積んだ時間で決め直す（`task.weight` を上書き・元は `weightPlanned`）ので F04・F06 は無改修。ドットに修行用のセリフ（F08 の lines/logic に3場面追加）。画面スリープ防止は修行では既定OFF（画面のスイッチで `settings.stackKeepAwake`）。新しいファイルは tests/stack.test.js だけ（sw.js の変更なし。CACHE_VERSION の更新はF09で） |
| F11 | ドットの声（音声のお知らせ） | F11-voice.md | `features/voice/` | F02, F08, F10 | 12/9 | ✅ 完了 | クエスト中、半分・あと5分・あと1分・時間・延長（5/15/30分）を声で。修行は15分ごとの節目・目標5分前・達成・おかわり満タン。休憩はあと1分・終了、睡眠は無音。左下「🔊 残り」で今の時間を答える。設定 `settings.voice`（既定ON）。声がONなら修行中も画面を点けたまま（battle の wake を変更）。新しいイベントなし。残り：iPhone実機で声の高さ・聞き取りやすさの確認、マナーモード時に声が出るかの確認 |
| F12 | 修行の項目（スキルアップ時間の見える化） | F12-skills.md | 新規 `features/skills/`・`features/battle/`・`features/quest/` | F10 | 12/18 | ✅ 完了 | 下のタブ「⏳ 修行」`#/skills`（タブは6つ）。項目カードをタップ→`#/battle?task=<id>&start=1` ですぐ修行（中断中は再開）。今週の合計・先週差・項目別の内訳。詳細 `#/skills?id=<id>`：累計・段位（見習い〜極み）・始めて/積んだ日/週平均・12週の棒グラフ・日のマス目・最近の記録。クエスト登録の修行に項目チップ（項目名で自動選択）。ワンタップ修行は1日の上限に数えない。集計はタスクから計算。sw.js v11。残り：iPhone実機での見た目確認 |
| F13 | 修行の積み上がりグラフ | F13-skill-growth.md | `features/skills/` | F12 | 12/23 | ✅ 完了 | 修行タブ（全項目を色分け）と項目の詳細に、日ごとに積み上がる柱のグラフ。2週間／30日／全期間／週ごと、タップでその日・その週の値。週ごとは「この週」と「積算」の表つき。sw.js v14。残り：iPhone実機での見た目確認 |

## 節目
- **節目① 12/12 試せる版**：登録→START→撃破まで触れる（F01・F02・F03）
- **節目② 12/19 1日通して使える版**：朝の登録〜夜のリザルト・週の山まで
- 日程の全体像：`docs/schedule-slides.html`

## おすすめの進め方

```
F01 ─┬─ F02 ─┬─ F04
     │       ├─ F06 ── F07
     │       └─┐
     └─ F03 ───┴─ F05
F08（いつでも並行）        → 最後に F09
```

1. まず **F01**（他の多くが依存）
2. 次に **F02 と F03 と F08** を並行
3. その後 **F04・F05・F06** を並行
4. **F07**、最後に **F09**

状態の記号：⬜ 未着手 / 🟡 進行中 / ✅ 完了 / ⚠️ 要確認
