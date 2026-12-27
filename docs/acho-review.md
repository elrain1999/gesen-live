# 京都 a-cho の非公開検収

閉店店舗資料（2026年12月25日、Muse）に記載された staff、battle movie、GAME の公開動画を対象にする。確認用のスナップショットで、LIVE のチャンネル台帳、収集処理、サイト公開物には追加しない。

## 実行

Python 3.11 以上の標準ライブラリで動く。API キーは収集時だけ環境変数 YOUTUBE_API_KEY で与える。作業パスはリポジトリ外の非公開領域を使う。

```sh
python3 -B scripts/acho.py "$PRIVATE_DIR/raw"
python3 -B scripts/acho_export.py "$PRIVATE_DIR/raw" "$PRIVATE_DIR/review"
PYTHONPATH=scripts python3 -B tests/test_acho.py
```

- channels.list で投稿リストを取得し、playlistItems.list と videos.list を50件単位で実行する。search.list は使わない。ページ単位で進捗を保存し、失敗時は即停止する。
- 同一収集の中断時のみ同じ raw を使用する。完了ページを再利用し、失敗したページから再開する。usage.json には失敗を含めた累積リクエスト数を保存し、1収集550回で停止する。日次割り当ての残量と LIVE 用の余裕は実行前に別途確認する。429発生時の自動再試行は行わない。
- 出力先は新規ディレクトリを指定する。終了コードが0の場合のみ確認用成果物とする。id が重複した動画は同一チャンネル内で1件にまとめ、所有チャンネル違いは停止する。非公開・取得不能・配信中・予定は確認用CSVに含めない。
- acho.csv はUTF-8 BOM付き。表計算ソフトで数式として認識されうる先頭文字にはアポストロフィを付ける。review.sqlite に元の値、descriptions.jsonl に説明文、summary.json に検収用の件数を保存する。照合キーは video_id。説明文には連絡先等が含まれ得るため外部公開しない。
- 投稿の公開日と開催日を区別する。開始・終了のある配信は開始日の日本時間を開催日欄に記録する。プレミア公開等を含み得る。投稿の開催日、大会名、選手名、ゲーム分類は独自資料から確認するための空欄。固定コメントは取得しない。

## 保持

[YouTube API 開発者ポリシー III.E.4](https://developers.google.com/youtube/terms/developer-policies) に従い、取得データは検収に必要な最小期間のみ保持。raw、CSV、DB、説明文、Drive共有分、比較用コピーを含め最初の取得から30日以内に削除または再取得する。再取得は新しいディレクトリを使い、古い成果物を残さない。今回の単発試験には自動更新・自動削除はない。2026年12月27日取得分の手動整理日は2027年1月25日とする。
