# 第39工程：search.list 429・使用量監査

調査基点main `33aaf36`、第38工程反映済み。**429のGoogle側の根本原因と、Google Console約100回との差は未特定です。本PRで根治・100回以内の実績を達成したとは報告しません。** 更新頻度、1更新1検索、予定12機会、日次80、夜間60秒、台帳は変更しません。

## 取得範囲と実測

既存Actionsログ91実行をZIPで取得・再利用し、実取得ステップ `Run npm run validate:api` のtelemetryだけを集計しました。step別ログと結合ログの両形式を扱います。`Run npm run build && npm test` のモックtelemetry/429文字列は除外しています。

[実行別CSV](evidence/stage39-search-runs.csv)には実行URL、集計日、検索回数、累積、予約、失敗対象、取得判定、根拠ログのSHA-256を保存しています。生ログ・APIキー・応答本文はリポジトリに保存しません。

| 集計区間 | Actions実行 | search.list試行 | 成功 | 実429 | 検索再試行 |
|---|---:|---:|---:|---:|---:|
| PT 12/2 全日（JST12/2 17:00〜12/3 16:59） | 47 | 47 | 46 | 1 | 0 |
| PT 12/3 00:00〜08:03頃（JST12/3 17:00〜12/4 01:03起動分） | 44 | 44 | 27 | 17 | 0 |
| JST 12/3 全日 | 61 | 59 | 43 | 16 | 0 |

PTはAmerica/Los_Angeles。この期間のリセットはUTC08:00＝JST17:00で、夏時間はUTC07:00＝JST16:00です。CSVのJST日は実行作成日時、PT日は取得telemetry（取得のない予備枠のみ実行日時）に基づきます。12/2 JSTの17時以前と12/4 JSTの01:03より後は今回の取得範囲に含まれません。

PT12/2の47実行はCloudflare44、push2、GitHub schedule予備1。push2回の検索はともに0（同枠予約済み）、予備は `last_success_fresh, refresh=false` でcollectなしです。Cloudflare以外の起動が検索を増やした事例はありません。PT12/3の44実行はすべてCloudflare経由で、各1検索でした。

## 指定時刻と429条件

| JST起動 | 実行 | 当PT日ローカル累積 | 検索429 | 失敗対象 | 取得判定 |
|---|---|---:|---:|---|---|
| 12/3 19:43 | [47088959723](https://github.com/elrain1999/gesen-live/actions/runs/47088959723) | 17 | 1 | CH-28-000001 live | PARTIAL |
| 19:53 | [47090609762](https://github.com/elrain1999/gesen-live/actions/runs/47090609762) | 18 | 0 | — | SUCCESS |
| 20:03 | [47092238303](https://github.com/elrain1999/gesen-live/actions/runs/47092238303) | 19 | 0 | — | SUCCESS |
| 21:03 | [47101921568](https://github.com/elrain1999/gesen-live/actions/runs/47101921568) | 25 | **0** | — | SUCCESS |
| 23:53 | [47132019691](https://github.com/elrain1999/gesen-live/actions/runs/47132019691) | 42 | 1 | CH-13-000005 live | PARTIAL |
| 12/4 00:03 | [47133912403](https://github.com/elrain1999/gesen-live/actions/runs/47133912403) | 43 | 1 | CH-25-000001 upcoming | PARTIAL |
| 01:03 | [47145984087](https://github.com/elrain1999/gesen-live/actions/runs/47145984087) | 44 | 1 | CH-11-000002 live | PARTIAL |

このPT日の検索失敗は17件すべて `HTTP 429 / rateLimitExceeded`。Retry-Afterは全17件で未提示です。quotaExceeded、検索403/5xx/通信失敗は記録されていません。既存ログには応答ヘッダー値・Google ErrorInfo・正確なHTTP開始時刻がなく、後から復元できません。

21:03実行の実取得telemetryは検索成功1・429=0でした。直前20:53実行は429=1です。画面が前回の警告を表示していた可能性や、テスト文字列を拾った可能性はありますが、当時の画面や観測方法の証拠がないため原因は断定しません。

17回目の429後に18・19回目が成功しており、同じPT日中の固定的な100回日次上限だけではこの推移を説明できません。短時間・ユーザー/プロジェクト別・動的制限、Google側の集計対象の違いなどは候補であり、確定原因ではありません。

## 60秒制御とキャッシュ

`collectorAPI` は夜間の検索開始時刻をprivate fetch-stateの `last_search_started_at` と照合して60秒以上待ち、通常APIにはその待ちを適用しません。今回PT12/3の連続43組はすべて直前の実行のキャッシュを復元していました。

正確なHTTP開始時刻は旧ログにありませんが、次の取得ステップ開始は次のHTTP開始より前、前のtelemetry出力は前のHTTP完了より後です。この両時刻で求めた検索間隔の**下界**は、PT12/3の最短でも537,594ms（8分57.594秒、23:53→00:03）でした。今回の経路で60秒未満の連続呼出はありません。正確な開始時刻と推定値は混同しません。

この60秒制御はprivate cacheの開始時刻に依存します。キャッシュ消失時やリポジトリ外のキー利用まで含むグローバルな開始間隔は保証しません。調査対象期間にはその消失・近接呼出の証拠はなく、今回の429原因とする根拠もありません。

## 全search.list経路と予算

- 実呼出は `scripts/providers/youtube.cjs` の `api('search', ...)` 1箇所。`collectorAPI` → `http.request` → fetchを通り、live/upcomingを切り替えます。
- `.github/workflows/update.yml` の通常Cloudflare・GitHub主枠/予備・手動・pushは、同じ予約→validate:api→update.main→collectを通ります。1更新最大1検索、検索同一実行内リトライ0です。通常APIの既存再試行は検索枠と別です。
- `npm run update` / `validate:api` を実APIで直接実行する場合も、既定では予約のallowance/day/slot環境変数がなければ検索0。これらをリポジトリ外で手動設定してキーを使う経路までは監査できません。
- `probe:auth` はAPIキーを送らないchannels.listの負例確認で、search.listを呼びません。
- npm testはfetchを注入したモックかキー未設定で、公開APIを呼ぶ検索テストはありません。CI/ブラウザチェックには本番キーを渡していません。テストには429文字列・同名telemetryがあるため全文grepの件数は実使用ではありません。
- WorkerはPages JSONとGitHub dispatchだけを呼びます。YouTube APIキーを渡さず、YouTube APIの直接呼出もありません。Worker配備・Pages配備にもData API検索はありません。公開ページも本番Data APIキーを持ちません。

共有台帳 `youtube-quota-state/search-budget.json` はContents SHAのCASで先に1試行を予約します。usedは**予約累積**で、HTTP成功による確定カウンターではありません。失敗・未使用・途中停止でも返却しません。競合は再読込、同枠は追加0、日付/枠が変わった予約での検索は禁止、日次80で停止します。台帳消失時は不明な当日消費を80扱いで閉じます。

PT12/2末は実試行47・ローカル累積47・予約55で、予約後の検索見送り8回の差です。予約値を実使用として足し直してはいけません。PT12/3の44実行は全て実試行合計・ローカル累積・共有予約が1から44まで一致しています。キャッシュの巻き戻りによる累積欠落はこの範囲では見つかりませんでした。

JST12/3全日は59試行です。Google側は「約100回」という観測情報しか今回直接確認できておらず、同じプロジェクト・同じ期間・同じ指標の正確な値ではないため「差41回」等とは断定しません。過去11/29の108対73も今回の別期間の結果で説明したとは扱いません。

第33工程で保存した[11/29の51実行CSV](evidence/stage33-nov29-search-reused.csv)も再利用しました（ログ再取得なし）。73試行の内訳はPT11/28が17、PT11/29が56です。したがって、Googleの108がPT日使用量なら、JST日合計73との単純差35は同一区間比較ではありません。ただし、Google側の当時の集計区間・表示条件を直接確認できていないため、タイムゾーンだけで差が解消したとは結論しません。Google108に対応する区間を先に確定する必要があります。

## 実装した修正

取得精度や検索回数を推測で変える修正はしていません。今回修正するのは、原因判別に不足していた監査情報と取得判定の防御です。

1. `http-diagnostics.cjs` / `http.cjs`：実HTTP status、応答観測時刻、redirected、Date/Retry-After/数値のrate-limitヘッダーを安全な型に正規化。Google status/domain/ErrorInfo reasonは許可値、quota limit IDは既知値だけを記録し、日/分スコープはメタデータのヒントとして記録します。本文・URL・任意ヘッダー・consumer/project・キーは記録しません。未知の情報はnull/unconfirmedです。
2. `youtube.cjs`：実際に開始する検索に限って、対象チャンネル/種別、PT日・枠・ローカル試行番号、開始/完了、直前開始との間隔、待ち時間、実HTTP結果・安全な応答情報を `search.attempts` に記録します。キャッシュ・クールダウン・予約0で省略した検索を429として数えません。default/injected fetchも識別します。
3. `check-acquisition.cjs`：search.failed>0なのにチャンネルcheckが利用可能という矛盾した入力でSUCCESSになり得た判定を、防御としてPARTIAL/FAILUREへ変更。静的な再現テストを追加しました。調査した実42917件は変更前から全てPARTIALであり、この防御不足を本番429の原因とは扱いません。Summaryにも検索試行/成功/失敗/実429を明示します。
4. `audit-search-logs.cjs`：保存済み・展開済みログから実取得だけを抽出し、PT/JST別JSON・CSVと開始間隔の下界を再計算します。ネットワークなし、Node標準機能のみ。欠測・壊れたtelemetryは0と捏造せずunavailableにします。

## 再発防止・未解明事項と次の確認

本PRでGoogleの429そのものが止まる保証はありません。検索1回、共有80、既存60秒、既知LIVE確認を維持し、追加検索・キー変更・頻度削減はしません。PARTIALはActions終了0でもwarningとSummaryで失敗を明示し、完全失敗・配備失敗は引き続きFAILUREです。

次に人間がGoogle Consoleで確認する情報は以下です（APIキーの値を共有する必要はありません）。

1. 同一のGoogle CloudプロジェクトとYouTube Data APIを選び、Search Queries/dayの正確なusage値・対象日・表示タイムゾーン・指標名をエクスポート。まずPT12/3 00:00〜08:03頃（UTC12/3 08:00〜16:04、JST12/3 17:00〜12/4 01:04）と本CSV44試行を比較します。
2. 対象メソッドsearch.list相当・HTTP応答コード別・認証情報別のリクエスト件数を確認し、別APIキー/別アプリ/別リポジトリ等が同一プロジェクトを使っていないか調べます。本リポジトリ内に隠れた実検索経路は確認できませんでしたが、外部利用の不存在は証明できません。
3. 429時刻付近のday/minute/per-user/projectの割り当て指標と対応する失敗数を照合します。ローカルの1分あたり検索だけを見て、Googleのどの制限が拒否したかを断定しないでください。
4. マージ後の実取得 `search.attempts` からUTC時刻・対象・HTTP status・Google reason・安全なresponse情報・開始間隔を取得。明示的なquota metadataがなければ、Console側の指標と併せてGoogleへの問い合わせに使用します。任意の生応答本文やキーはログに出しません。

Googleの使用量を直接読む権限は本環境になく、現時点で根本原因は未解明です。Consoleの条件と外部の同プロジェクト利用を確認しないまま、429を単なる日次上限到達や特定チャンネル障害と断定しません。

## LIVE・既存動作への影響と検証

検索429のPT12/3全17回で通常APIの失敗は0でした（当PT日全44実行でも通常API失敗0）。検索前の既知ID videos.list、終了判定、失敗時に旧確認時刻を保持するmerge、65分で古いLIVEを隠す表示は変更していません。検索失敗中でも既知動画の終了を反映する既存回帰テストを維持します。

通常の検索は修正前後とも59機会/日、ライブ47＋予定12、各更新1、同一実行再試行0です。新しい監査・Summary・ログ読取スクリプトによるAPI呼出追加は0です。Google側の使用量や429改善率は未測定です。

テストはモックのみ。日次上限・同枠排他・CAS競合・予約失敗/日境界・60秒・429・キャッシュ保護・LIVE終了・予定配分・Actions SUCCESS/PARTIAL/FAILUREの既存一式に、応答秘匿・実時刻/対象記録・モック混入排除・欠測・開始間隔下界のテストを追加しています。`npm test`は全123件中119成功・既知のTwitch凍結4スキップ・失敗0、`npm run build`と`npm run test:browser`も成功しました。承認済み台帳の固定SHAチェックと、公開データに差分がないことも確認しています。

## 保存ログからの再集計手順

GitHubから取得済みの各run ZIPを、同じ親ディレクトリのrun ID名サブディレクトリに展開します。例：`/tmp/search-logs/47133912403/2_collect.txt` または同ディレクトリ配下の `collect/10_Run npm run validateapi.txt`。GitHubのworkflow runs APIのレスポンス（workflow_runs配列）をmanifestとして保存します。本スクリプト自体はログを再取得しません。

```
node scripts/audit-search-logs.cjs /tmp/search-logs /tmp/runs.json /tmp/search-evidence.json
```

JSONと同名のCSVを出力します。入力ログのvalidateステップのSHA-256はコミットしたCSVと照合できます。実APIを使った再現や手動取得起動は不要です。


## 変更ファイル

- `scripts/providers/http-diagnostics.cjs`、`http.cjs`：応答の安全な正規化
- `scripts/providers/youtube.cjs`：検索試行の対象・時刻・間隔・HTTP結果
- `scripts/check-acquisition.cjs`：検索失敗の判定防御とSummary件数
- `scripts/audit-search-logs.cjs`：保存ログの再集計（通信なし）
- `tests/search-observability.test.cjs`、`tests/acquisition-status.test.cjs`、`package.json`：追加検証と既存suiteへの登録
- `docs/evidence/stage39-search-runs.csv`、再利用した`stage33-nov29-search-reused.csv`、本書、`docs/api-setup.md`：91実行の証拠と運用上の区別

本番へのマージ・デプロイは実施していません。Google側の根本原因を特定するまで、今回の監査修正を429解消の運用実績と扱わないでください。
