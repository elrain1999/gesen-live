# 37A 採用差分と除外台帳

2026-12-26。main 14008a5 の採用は YouTube 58、Twitch 8。YouTube は下表の先頭8件をハンドルで追加し66。既存10件と同じ channels.list(forHandle) の完全一致確認後のみ取得。ハンドル重複なし。YouTube直接接続不可・API認証なしのため新規UC重複照合は未完了。公開前に下記の照合を行う。店舗枠の公式性は裏付けがあるものだけ明記。

グループ | ハンドル・ID | 種別 | 全国台帳対応
---|---|---|---
マックスプラザ善通寺 | @maxplaza_event | 店舗イベント | 補完候補
G-stage七隈 | @g-stage9965 | 店舗 | NEW-40-0001
難波AXE | @関西カプエス2 | 店舗関連コミュニティ | 補完候補
宇都宮アミューズメントヒカリ | @Utsunomiya_AM_Hikari | 店舗 | 補完候補
アップルグランリバー大井川店 | @kowakowa7635 | 店舗関連個人 | FAC-TMP-0014 本登録確認
徳島ゲーセンリバース | @Reversal55 | 店舗公式 | 補完候補
九州サード（イノカルチュア） | @inoueoro | コミュニティ | 店舗追加なし
高円寺CUBE | @arakisf3rdstrike | 店舗関連個人 | NEW-13-0012
いな@餓狼青森 | https://www.youtube.com/channel/UCu0k14jjyUBr8S1UtdtIg0w | 主催者個人 | CH-02-000001 既存。旧ゲームフェスタミタマと弘前市内の会場を区別

## 対象外

- https://www.youtube.com/@InitialDarcadeofficial/streams 頭文字D専用
- https://www.youtube.com/@gigo3877 頭文字D専用

## 公開前の手動照合

既存の YOUTUBE_API_KEY を環境変数に設定した環境で node scripts/verify-handles.cjs を実行。未固定18件を各1回、動画取得・検索・書込なし。エラーや重複時は停止。収集ワークフローには接続しない。
