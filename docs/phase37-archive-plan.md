# 37C 全期間検索の設計案（未実装・未実行）

## 取得単位と境界

収集は別プロセス・別状態・別成果物。既存 Worker、Actions、検索予約、fetch-state、streams.json、archive-recovery.json には書き込まない。初回は手動開始、定期化は実測後に別途判断。Twitch は現行ライブのみ。YouTube は採用・本人確認済みの一意な UC ごとに処理し、ハンドル解決待ちや同一 UC の重複を隔離。チャンネルの閉店と動画の非公開は別の状態とする。

## 共通台帳案

- channels(record_id PK, youtube_channel_id UNIQUE, uploads_id, group_id, activity, verified_at)。record_id は channels.public.json の値。group_id は model.archiveCatalog のキー（未統合なら record_id）。紹介ページIDとは別に保持。移転・複数会場は出典付きの期間別対応表を優先し、不確かな帰属は未確定。
- videos(video_id PK, youtube_channel_id FK, record_id, group_id, title, published_at, starts_at nullable, ends_at nullable, url, kind, classification, fetched_at, refresh_due_at)。時刻は UTC、画面と年月は JST。公開日は snippet.publishedAt、開始・終了は liveStreamingDetails の actualStartTime / actualEndTime。公開かつ終了確認済みの配信だけ live_archive。通常投稿 upload、信頼できる明示情報があれば short、判定不能は unknown。尺だけでは断定しない。予定・ライブは履歴に入れない。
- video_games(video_id, game_id, series_id) の複合一意制約。複数タグと未分類（関連行なし）を許す。分類辞書の版を保存。3作品は eneins 共通検索。作品情報を持つ場合も Anastasis の完全一致を先に判定。シリーズしか分からないときは作品を補わない。
- runs(run_id, mode, UC, started_at, next_page_token, head_id, last_success_at, pages, seen, inserted, updated, unavailable, errors, units_by_method)。エラーは日時・処理段階・理由コードのみ。キー・リクエストURL・応答全文は残さない。

現行 streams の id → video_id、channel_id → record_id、source_channel_id → youtube_channel_id。live_archive の並びは starts_at、投稿は published_at。30日表示は現行の開始基準、表示ロジックと所有者照合を維持。全期間側は直近分も独立検証し同じIDで upsert。統合表示では ID で一度だけ数え、現在のライブ・予定を優先。直近との差を投稿、未確定終了、収集待ち、非公開、所有者不一致等で日次監査し、30日側を上書きしない。

## 初回・差分・再検証

1. channels.list(contentDetails) で最大50 UCずつ uploads を確定。playlistItems.list(contentDetails,maxResults=50) をページ送りし、videos.list(snippet,status,contentDetails,liveStreamingDetails) で最大50 IDずつ照合。search.list と動画統計 API は使わない。所有者違い、非公開、削除、正常応答からの欠落は掲載不可。通信エラーを削除と混同しない。
2. ページごとに台帳更新と次トークンを同時確定。再開時にトークンが無効なら先頭から一意キーで再走。取得中に増えた新着は完了後の先頭再読で拾う。単一実行ロック、チャンネル別件数とID重複数を照合し、完全な世代のみ公開。
3. 稼働中は毎日先頭から、既知IDが連続するページまで重複を含め再読。公開遅延や並べ替え対策に定期的な再走も分割する。閉店確認済みは初回後の新着巡回を省き、移転・再開時に再開。閉店分も既存メタデータの検証を省かない。
4. [開発者ポリシー III.E.4](https://developers.google.com/youtube/terms/developer-policies)（2026-12-26確認）は非認可データを必要最小限・最長30暦日で更新または削除。恒久複製や無制限の収集を前提にしない。25日で再確認を開始し、期限までに更新できないデータはID、派生索引、チェックポイント、バックアップを含め破棄。非公開判明時は即除去。公開世代にも期限を設け、配備停止時も期限切れを配信しない仕組みが必要。Git履歴には保存しない。静的配備先・キャッシュで削除保証ができない場合、または保存量の適合性が確認できない場合は公開しない。規約改訂と埋め込み・帰属表示要件は着手時に再確認。

## 予算ゲート

[公式割当表](https://developers.google.com/youtube/v3/determine_quota_cost)（2026-12-26確認）では search.list は別枠。画像に数値なし。通常枠の既定値10,000は実プロジェクトの許容量と断定しない。上記3メソッド各1単位、追加ページ・失敗・リトライも予算に計上。米国太平洋時間の午前0時（夏時間に注意）で日計を区切る。

- 初回の概算は UC 一括解決 ceil(C/50) ＋ 各チャンネルの max(1,ceil(動画数/50)) の合計 ＋ 各ページの詳細照会。ハンドル未解決分は各1。再検証は N 件なら少なくとも ceil(N/50) 単位を周期内に確保。
- 実行前に Cloud Console の通常枠・分単位制限・他用途と直近のライブ消費実績を確認。残量から当日残りのライブ最大見積、再検証、他用途、安全余裕を控除し、承認した日次上限との小さい方のみ使用。不明なら0。新規追加後の模擬負荷は通常枠で1更新66+27回（20件ずつ、既知分・再試行等別）、休日62更新なら5,766回。これは上限ではない。
- 単一並列度で定期取得時間と重ねない。ページ開始前に詳細照会まで予約し、不足・429・quotaExceeded・ライブ異常で停止。復帰は翌日以降の再確認後。既存の429制御は共有・変更しない。

## 静的検索案と公開条件

初期通信は小さな世代マニフェストと辞書のみ。年月別の圧縮分割ファイル（目標1片100KB以下）、店舗・チャンネル・作品・シリーズの転置索引、NFKC正規化した語の索引を必要時のみ読む。短い検索語は対象月のタイトルで再判定。新旧順に順次読み込み、20件で停止、続きは明示操作。並びの同時刻は video_id 順。URLに q/game/series/group/channel/year/month/order を保持し紹介ページから移動可能にする。累計は動画IDの distinct、作品別は重複あり、店舗別は未分類を含め総数と一致させる。

模擬データで途中停止・二重実行・非公開化・30日境界・期限切れ・同一ID統合を確認後、実枠と規約適合を確認してから小規模試行を別途承認。通信量と監査件数に合格した世代だけを切り替える。
