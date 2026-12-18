# 第35工程　30日分のアーカイブ履歴照合

基準は2026年12月18日14時06分01秒（日本時間）生成の公開 streams.json。開始から30日以内を対象にした。掲載数はこの時刻の観測値で、公開時には期限・新規配信・再確認結果に応じて変動する。

## 入力と保存範囲

- main 0e5a3af までの30日内の73コミットを調査。data/streams.json と dist/streams.json の変更は11月23日の2コミットで、保存動画は0件。過去の配信は主にActionsキャッシュに保存されていた。
- main の stream-v6 キャッシュ752件（12月3日12時54分〜12月18日05時06分 UTC）。作業ブランチ限定の読み取りジョブ [1](https://github.com/elrain1999/gesen-live/actions/runs/50232926956)・[2](https://github.com/elrain1999/gesen-live/actions/runs/50233115335) で配信項目だけを抽出した。ジョブは撤去済み。取得状態やAPI関連のファイルは復元しない。
- 12月17〜18日の portal-dist 57件分。最新分は同じ生成時刻の公開JSONを使用。保存元名は成果物IDまたはキャッシュキー。収集ログは件数中心で、確認した実行50229561141のログに動画ID一覧はない。
- 入力809件、延べ441,204行。キャッシュの起点より古い配信も該当日に保持されていれば回収できる。全30日間の履歴が連続して残っていたわけではない。

## 動画ID単位の照合

| 区分 | 件数 | 処理 |
|---|---:|---|
| A 現行アーカイブ | 525 | 現行データを優先 |
| B 終了確認済みで欠落 | 286 | 復元版に追加 |
| C 終了未確認 | 36 | 現行のライブ2・予定21を維持。履歴だけの13件は追加しない |
| D 期限超過 | 135 | 対象外 |
| E 所有者を現台帳で確認できない | 2 | 採用終了のArcade_Replay。1br-jfjuQ-I、CYA2yT3Hrkw。期限より所有者チェックを優先 |
| F 外部のみ | 未確定 | 比較資料に動画IDがないため件数に加えない |

A〜Eは重複なしで984件。Bの全件で最終記録時には fetched_at から24時間以内、次の保存時には24時間超。旧鮮度制限による脱落と整合する。履歴だけで現在の公開可否までは断定できない。

## ミカド

元の比較時点の22件に加え、今回の基準データにはリスト外の12月18日配信が1件ある。23件に55件を追加し78件。No.20 [ガロスペ無差別級大会](https://www.youtube.com/watch?v=A-0wouWPGBE) は予定・ライブ・終了の3状態を同じIDで確認した。

Museの109本との比較ではNo.1〜76と78の計77本が対応候補（元22＋復元55）。No.77、79〜109の32本は照合できなかった。No.36は資料の英語版と履歴の「斬紅郎無双剣」で作品表記が異なり要確認。これを除くと76候補、33未確定。再使用タイトルや英訳を含むため、番号照合は参考値。復元には動画IDと終了記録のみを使い、タイトルによる統合や除外は行わない。

## 復元と検証

`node scripts/recover-archives.cjs current.json history-directory new-output-directory` で個別のJSONを照合する。生成時刻を基準とし、各入力名は一意にする。report.json が分類と根拠、batch.json がBの候補、restored.json がローカル復元版。出力済みのファイルは上書きしない。期限付き成果物の失効後もBの最終記録は data/archive-recovery.json で確認できる。

本番には古いスナップショットを上書きしない。通常の validate:api 実行で収集後に候補を再検証して追加し、既存の監査・ビルド・公開を通す。削除等で再確認されたIDは fetch-state.json の suppressedArchiveIds に記録し再投入を抑止する。この履歴はキャッシュ喪失時には引き継げない。サムネイルのない候補は標準の静的画像URLを使用。全候補の期限満了後は復元バッチと呼び出しを撤去できる。

復元版は811アーカイブ＋ライブ2＋予定21。所有者監査と店舗別合計は一致。公開用ビルドを前回データとして再読込し、取得失敗を模した10・20・40分後は811件、1日後は期限内798件、30日超は0件。既存の本番環境は未変更。

再発防止にはID別の最終確認時刻、終了確認、削除理由の履歴を30日間保存すると、期限切れと意図しない脱落を直接区別できる。今回は追加のYouTube APIを使用しない。履歴だけのCの13件を別途照会する場合は videos.list 1回（通常1単位）で確認可能だが未実施。

## C 終了未確認一覧

時刻は履歴上の開始または予定時刻（UTC）。現在のライブ・予定の再取得は通常の収集処理に任せる。

| 動画ID | 台帳ID | 状態 | 時刻 | 現行 |
|---|---|---|---|---|
| `DS8MmCZj9Yc` | CH-25-000002 | live | 2026-12-04T15:12:22Z | 履歴のみ |
| `v8sI-iXEr_4` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-06T04:45:00Z | 履歴のみ |
| `-Wv2QWaqVq8` | CH-33-000001 | live | 2026-12-06T10:15:59Z | 履歴のみ |
| `RfhnCKaex0E` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-07T01:45:00Z | 履歴のみ |
| `tApzm03iZbc` | CH-34-000001 | upcoming | 2026-12-07T11:30:00Z | 履歴のみ |
| `_X2UacR4HEU` | CH-34-000001 | upcoming | 2026-12-07T12:30:00Z | 履歴のみ |
| `a7Dqo16JgJQ` | CH-34-000001 | upcoming | 2026-12-09T12:00:00Z | 履歴のみ |
| `mgIi1t1o-9M` | CH-34-000001 | upcoming | 2026-12-10T12:00:00Z | 履歴のみ |
| `ft2b7BifH-s` | CH-13-000001 | upcoming | 2026-12-12T11:00:00Z | 履歴のみ |
| `y19EiR-9y0A` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-13T01:45:00Z | 履歴のみ |
| `wx9qrOmb8aQ` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-13T04:45:00Z | 履歴のみ |
| `a_w5eRdeObk` | CH-15-000002 | upcoming | 2026-12-13T07:00:00Z | 履歴のみ |
| `gLs7EdARTaU` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-14T01:45:00Z | 履歴のみ |
| `EtAiFh-2fpw` | CH-13-000005 | live | 2026-12-18T00:51:14Z | あり |
| `Fxyl1DW5doo` | CH-11-000006 | live | 2026-12-18T03:10:08Z | あり |
| `YdfHBH9CX2Y` | CH-23-000002 | upcoming | 2026-12-18T10:30:00Z | あり |
| `qov9SQGfeg0` | CH-11-000006 | upcoming | 2026-12-19T03:15:00Z | あり |
| `6b7A48_zYes` | CH-11-000006 | upcoming | 2026-12-19T03:30:00Z | あり |
| `wvm64jdV5eI` | CH-11-000006 | upcoming | 2026-12-19T04:00:00Z | あり |
| `jLs4nLmZ44Q` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-19T04:45:00Z | あり |
| `YH9jXbz_K6Q` | CH-34-000001 | upcoming | 2026-12-19T08:00:00Z | あり |
| `63ydn3OslfA` | CH-34-000001 | upcoming | 2026-12-19T10:00:00Z | あり |
| `UPu-4VuF2Xo` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-20T01:45:00Z | あり |
| `V2rcIoD6TLs` | CH-11-000006 | upcoming | 2026-12-20T03:15:00Z | あり |
| `qGlMPJZUy1o` | CH-11-000006 | upcoming | 2026-12-20T03:30:00Z | あり |
| `gGI80o5yaB4` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-20T03:45:00Z | あり |
| `AL7c1aL-3nM` | CH-11-000006 | upcoming | 2026-12-20T04:30:00Z | あり |
| `h3MijVyeJRY` | CH-34-000001 | upcoming | 2026-12-20T06:00:00Z | あり |
| `GCHRebHEkB0` | CH-34-000001 | upcoming | 2026-12-20T07:00:00Z | あり |
| `JXMkhUwTv8Y` | CH-34-000001 | upcoming | 2026-12-20T09:00:00Z | あり |
| `E-o62GjWaog` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-21T01:45:00Z | あり |
| `lh1Xt9YDLs4` | CH-34-000001 | upcoming | 2026-12-23T11:30:00Z | あり |
| `jsRa5lJw0_s` | CH-23-000002 | upcoming | 2026-12-25T10:30:00Z | あり |
| `vraoMlFV7IA` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-27T01:45:00Z | あり |
| `gdDY5YRrZnY` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-27T04:45:00Z | あり |
| `KxwvXD07ns0` | P13-YT-UC0TbfXCMEL9V_c_gA7TnqBA | upcoming | 2026-12-28T01:45:00Z | あり |
