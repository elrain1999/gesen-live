# YouTube アーカイブの差分巡回

LIVE の収集、公開サイト、Twitch、検索予約とは別の非公開処理。YouTube の通常投稿と終了した公開配信を検収用に追加する。既知の投稿元を巡回するため、別投稿者が追加した再生リストや新しい公式チャンネルは別途調査する。取得数と掲載数は区別する。

## 実行の流れ

- 既存の25列CSVから動画IDと投稿者ID、初回確認時刻、最終確認時刻を取り込む。初期データの再生数欄は初回の再取得から埋まる。重複IDは一件にまとめ、所有者が異なる場合は停止。
- 太平洋時間（夏時間対応）で日計を管理。毎日、既存動画の約1/7を50本ずつ videos.list で再取得する。再生数の欠損と0を区別する。初回の優先分は日次上限の75%以内かつ300回以内。残りは巡回、未処理の取得、再検証に回す。
- channels.list で投稿一覧を解決して保存。通常7日、閉店・長期休止指定は28日間隔。playlistItems.list を50件ずつ読み、既知の動画1本では停止しない。初回確認以降の未知IDのないページまで進み、複数ページなら最後に先頭を再確認する。約28日ごとに末尾まで再走査する。未完時はページ単位で再開。新規動画の詳細照会を別キューに保存し、途中で予算を超えないようにする。
- 予定・配信中は日次再確認。配信は実開始と実終了が揃ったら収録。非公開化や正常応答で欠落したIDは台帳から削除する。通信失敗時に消さない。403・429で当日停止。search.list は使わない。
- ZIP 内の archive.sqlite が継続用台帳。review/new.csv は分類待ちの累積25列CSV。review/descriptions.jsonl は説明全文、review/views.csv は検証済みの再生数と確認日時、summary.json は集計。new は初期確認以降、backfill は旧動画、seed は初期データ。アーカイブ由来の可能性がある動画を幅広く検収待ちに入れるため、個人投稿、家庭用、編集版や別ID転載も含む。Museで確認するまで自動掲載しない。
- review を分類済み台帳に取り込んだ後は、巡回を止めた状態でその採用CSVを再インポートして known に移す。元CSVや公開検索には直接書き込まない。

## GitHub Actions の初期設定

既定は無効。main に反映後、管理者が以下を設定する。Google Drive のファイルIDや非公開データをリポジトリやActionsログに書かない。

1. 専用の Google サービスアカウントを用意する。Drive API、IAM Credentials API、Workload Identity Federation を有効化する。GitHub OIDC の発行元は https://token.actions.githubusercontent.com 。プロバイダの条件でリポジトリID・所有者ID・refs/heads/main・対象 workflow_ref（.github/workflows/archive-sync.yml@refs/heads/main）に限定し、対象のみにサービスアカウントの roles/iam.workloadIdentityUser を付与する。[Google の設定手順](https://github.com/google-github-actions/auth#setup)。長期秘密鍵は不要。
2. 巡回専用ZIP一つだけをこのアカウントに編集者として共有する。フォルダ全体や元の分類資料は共有しない。リンク公開は禁止。サービスアカウントは既存のファイルを上書きする。共有権限が確認できない場合や他の編集を検知した場合は中止する。実行中の同時編集は禁止。
3. GitHub の Actions Variables に ARCHIVE_WIF_PROVIDER（projects/番号/locations/global/workloadIdentityPools/プール/providers/プロバイダ）、ARCHIVE_SERVICE_ACCOUNT（サービスアカウントのメールアドレス）を設定。Actions Secrets に ARCHIVE_FILE_ID（ZIPのID）を設定。既存の YOUTUBE_API_KEY を使う。
4. Private archive sync を collect オフで手動実行して台帳の読み書きを確認する。期限切れデータはこの時点で削除される。初期化後の実測は既存ライブと調査の使用量を確認し、ARCHIVE_DAILY_UNITS に残り予算を設定して collect オンで開始する。未設定時は0。上限1,000。現行の調査と同じ1,000回を使うなら、例えば巡回400回の日は他の調査に最大600回。別ジョブの消費は自動合算しない。既に使い切った日は0にする。
5. 動作確認後 ARCHIVE_ENABLED を true にすると毎日日本時間04:17に起動。Actions の遅延・停止はあり得る。先頭20件ずつのLIVE収集とは独立している。103,435本は既存分だけで1日約296回。大量追加や再走査では未処理が残るので summary の due と Actions の失敗を確認する。予算不足時に7日更新は保証しない。Drive への保存失敗時は当日消費の記録も戻るため、消費を確認するまで再実行しない。
6. 29日で未検証データを破棄する。停止時・認証障害時は自動削除も動かない。Drive の旧版、ダウンロード済みコピー、元の検収資料も各期限までに更新・削除する。新しいZIPの作成で過去便の期限は延長されない。

## ローカルでの準備と検証

Python 3.11 以上。PRIVATE_DIR はリポジトリ外で非公開。monthly.txt は28日間隔にするチャンネルIDを1行1件。--limit を省くと通信なし。CLI と Actions で同じ台帳を並行運用しない。

```sh
PYTHONPATH=scripts python3 -B tests/test_archive_sync.py
python3 -B scripts/archive_sync.py "$PRIVATE_DIR" --import-csv "$BASE" "$DELTA" --monthly "$MONTHLY"
python3 -B scripts/archive_sync.py "$PRIVATE_DIR" --limit 400 --export "$PRIVATE_DIR/review-NEW"
```

新しい台帳を用意する場合は archive.sqlite をZIP直下に置く。定期処理はこのZIPを読み、最新の検収表を再生成して同じファイルへ保存する。手作業で改変された外部のSQLiteファイルを入力に使わない。
