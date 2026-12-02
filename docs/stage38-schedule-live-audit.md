# 第38工程：本番更新間隔とLIVE終了判定の監査

調査は2026-12-03 JST（ツールUTC日付は12/2）。基点main `21fe081`。本書はPR段階のコード検証記録であり、本番の03分基点への移行完了報告ではありません。

## 15分周期が残った根拠

- [PR #15](https://github.com/elrain1999/gesen-live/pull/15) は12/2 19:38:38 JSTにマージ済み。
- [Deploy scheduler Worker](https://github.com/elrain1999/gesen-live/actions/workflows/deploy-scheduler.yml) は変更前に `workflow_dispatch` のみでした。mainのコードをマージしてもCloudflareへの配備は起動しません。
- GitHubで確認できた最終Worker配備は [45910897514](https://github.com/elrain1999/gesen-live/actions/runs/45910897514)、11/27 08:25:51 JST起動、SHA `05b4a92`。ジョブログは11/27 08:26:20に `10 0-7,15-23 * * *` と `4,19,34,49 8-14 * * *` を登録し、Cloudflare APIのCron検証も成功しています。
- PR #15以後のこの配備ワークフロー実行は確認できませんでした。12/2夜の取得は新main SHA `21fe081` なのに、起動要求は旧Workerと一致する15分周期でした。これは取得コードと配備済みスケジューラーが別々に更新される構造と、配備実行履歴の不一致です。

最終記録以後にCloudflareダッシュボードで別途変更された可能性は否定できません。現在のCloudflare API値を直接照会する認証情報は本環境にありません。GitHubのSecretメタデータ照会も403でした。現在値を直接確認したとは報告しません。

## 実際に確認した本番時刻

| 起動要求（JST） | 根拠 |
|---|---|
| 12/2 21:49:25 | [46884984271](https://github.com/elrain1999/gesen-live/actions/runs/46884984271) |
| 22:04:25 | [46887604444](https://github.com/elrain1999/gesen-live/actions/runs/46887604444) |
| 22:19:26 | [46890242264](https://github.com/elrain1999/gesen-live/actions/runs/46890242264) |
| 22:34:25 | [46892925537](https://github.com/elrain1999/gesen-live/actions/runs/46892925537) |
| 22:49:26 | [46895629885](https://github.com/elrain1999/gesen-live/actions/runs/46895629885) |
| 23:04:25 | [46898404834](https://github.com/elrain1999/gesen-live/actions/runs/46898404834) |
| 12/3 00:10:48 | [46911411486](https://github.com/elrain1999/gesen-live/actions/runs/46911411486) |

23:04実行のジョブAPIではcollectが23:04:29〜23:05:37、Pages deployが23:05:42〜23:05:51、取得判定ジョブが23:06:02完了でした。「23:05に22:49の表示」は配備完了前の観測だった可能性があります。画面はJSONを5分ごと・タブ再表示時に再読込するため、配備後にも待ち時間があり得ます。秒単位の画面観測がないため、この事例を公開不具合とは断定しません。

23:04の詳細ログはGitHubの502で取得できず、公開用artifactのダウンロードも403でした。00:10実行の実取得ステップのtelemetryはsearch.list 1回、実HTTP429 0件、videos.list 24回（成功24）。同名のテスト出力は除外しました。

12/3 00:33:27 JSTにキャッシュ回避用クエリ付きで照会した公開JSONはgenerated_at/last_success_atとも00:11:08.211、YouTube ok、LIVE1・予定27・アーカイブ524、HTTP Age 0でした。唯一のLIVEは開始00:02:45・確認00:11:08で、このデータから終了済みとする根拠はありません。過去の画面や、終了残留が疑われた特定動画のYouTube応答は保存されていないため未確認です。

## 修正内容

| JST | Worker基点 | GitHub補完基点 |
|---|---|---|
| 00〜16時台 | 毎時03分 | 毎時05分 |
| 17〜23時台 | 03/13/23/33/43/53分 | 05/15/25/35/45/55分 |

UTC CronはWorkerが `3 0-7,15-23 * * *` / `3,13,23,33,43,53 8-14 * * *`、GitHubが `5 0-7,15-23 * * *` / `5,15,25,35,45,55 8-14 * * *` です。希望は起動基点であり、runner開始・公開完了の時刻を保証しません。

- 共有更新枠は03分基点。00:03では23時台のキャッシュや00:03より前の別枠成功を再利用しません。05分の正常取得重複は抑制します。
- 日中/夜間の判定も基点を3分引いた時刻で行い、00:00/17:00の途中で余分な別枠を作りません。PT日リセットが同一枠内に落ちた場合も前PT日の予約を尊重します。
- 毎時32分のGitHub予備は維持。昼60分・夜10分経過または部分取得等で正常性を確認できない場合に取得します。同枠の正常キャッシュ・共有検索予約を引き続き使います。
- 偶数時の予定12機会を維持し、通常はライブ47＋予定12＝59試行。03分に合わせて予定の開始条件を移動し、次の夜間13分枠はライブに戻します。1更新1検索、PT日上限80、夜間検索開始60秒以上、通常API・台帳・デザインは変更しません。
- Worker・共有枠・配備ワークフローに関するmainへのpushで既存配備ワークフローを自動起動します。手動起動も残し、既存の `--keep-vars`、事前確認、Cloudflare APIによる配備後Cron検証を維持します。PRでは本番配備せず、ユーザーのマージ承認が反映の契機になります。

## LIVE終了判定の監査

- `youtube.cjs` は検索前に既知・予定動画IDをvideos.listで確認します。正常な同一枠結果を再利用した回だけはAPIを省略します。失敗やPARTIALを正常キャッシュにはしません。
- `liveStreamingDetails.actualEndTime` があればarchiveへ移行。actualStartTimeがあっても `snippet.liveBroadcastContent !== 'live'` ならLIVEを生成しません。終了時刻未反映のIDは最大2時間追加追跡し、終了情報が後から返ればarchiveを生成します。
- `update.merge` は確認済みIDの古いLIVEを除去するため、検索失敗があっても確認できた終了を打ち消しません。
- videos.list自体の失敗時は以前のデータと確認時刻を保持し、成功時刻で塗り直しません。画面は要再確認を表示し、確認から65分でLIVEカードを隠します。サーバー側の未確認行保持にもモデルの24時間上限があります。
- `app.js` の最終取得試行は読み込んだJSONのgenerated_atをJST表示します。部分失敗時の最終成功はlast_success_atを別表示します。古いJSONでの巻き戻りを拒否します。

これらの経路はモック・既存テストで検証できましたが、特定の本番動画の残留原因は未特定です。YouTubeが実際には終了後もliveフラグを返した可能性と、未更新ページの可能性は区別できません。推測で終了判定・表示保持時間を変えていません。個別照合には動画URL/ID、終了確認時刻とサイト確認時刻が必要です。

## テスト

`npm run build`成功（承認済み台帳の固定SHA確認を含む）、`npm test`全113件中109成功・既知のTwitch凍結4スキップ・失敗0、`npm run test:browser`成功、Wrangler 4.167.0の`deploy --dry-run`成功です。本番配備はしていません。既存テストに加え、以下を検証しています。

- Worker59枠/JST日、日中60分・夜10分、00:03、Actions :05補完、32分予備、起動順によらない同枠再利用。
- 03分より前の古い結果を新しい枠で再利用しないこと、16〜17時・日付境界、PTリセットを跨いだ同枠予約の重複防止。
- 各更新最大1検索、冬夏PT日47ライブ+12予定、共有上限80・429・失敗時のデータ保護。頻繁な手動起動はPT日端の端数枠も含み得るため、理論59と実績は区別します。
- LIVEフラグ消失時に検索失敗があっても古いLIVEを除去し、IDの追跡を続け、後からactualEndTimeが返ればarchiveへ移行する複数取得のテスト。
- ブラウザで公開JSONのgenerated_atと画面のJST最終取得試行が一致すること。既存の警告・古いJSON拒否・65分経過・表示・操作回帰も実行。
- mainの関連変更のみ自動Worker配備を起動し、手動復旧、Secret保持と配備前後の検証が残ること。
- 実YouTube APIはテストで利用しません。本番の承認済み台帳と公開データの変更はありません。

## ユーザーのマージ後に必要な操作と本番確認

1. PRを検収してmainへマージします。この時点で **Deploy scheduler Worker** が自動実行されます。古いSHAの待機・実行中ジョブが残っていないかも確認します。
2. [Deploy scheduler Worker](https://github.com/elrain1999/gesen-live/actions/workflows/deploy-scheduler.yml) を開き、今回のmerge SHAの実行が成功したことを確認します。最後のverifyが成功しない限り本番Cron反映確認済みとは扱いません。
3. 自動起動がない/失敗した場合は同ページの **Run workflow → Branch: main → Run workflow** で再実行します。既存Worker `gesen-live-scheduler` のSecretは保持されます。認証エラーなら既存のCloudflare APIトークンとアカウント設定を人間が確認してください。
4. Cloudflareで **Workers & Pages → gesen-live-scheduler → Settings → Triggers/Cron Triggers** を開き、Worker用のUTC Cron2本が上表と一致し、旧 `4,19,34,49` が残っていないことを確認します。Cron伝播には最大15分程度かかる場合があります。
5. Cron Events/ObservabilityとActions履歴で、17時台は03/13/23分付近、昼間は毎時03分、特に00:03付近の自然起動を確認します。GitHub補完は05分付近です。JSONのgenerated_at、成功時刻、deploy完了、画面の最終取得時刻も照合します。

本環境ではCloudflare直接照会用の認証情報がなく、新コードも未マージのため、本番Cronを変更していません。現時点で確認できた実起動は旧15分・昼間10分基点です。新Cronの自然起動と公開反映は未解決の検収項目です。

## 変更ファイル

- `.github/workflows/update.yml`：03分Workerを補完する05分Cron
- `.github/workflows/deploy-scheduler.yml`：関連main変更時の自動配備と既存手動起動
- `cloudflare/{worker.mjs,wrangler.toml,check-deployment.mjs}`：03分Cron、共通枠を使う鮮度、配備確認
- `scripts/{collection-schedule.cjs,collection-mode.mjs,search-budget.cjs}`：03分共通枠・再利用・PT日途中枠の重複予約防止
- `scripts/providers/youtube.cjs`：予定枠の基点だけを03分へ整合
- `tests/{cloudflare.test.mjs,collection-spacing.test.mjs,budget-guard.test.cjs,integration.test.cjs,upcoming-frequency.test.cjs}`、`test.cjs`：必須検証・終了監査・表示時刻
- `docs/{api-setup,cloudflare-setup,cloudflare-operations,stage38-schedule-live-audit}.md`：現行運用・監査・具体的な反映手順
