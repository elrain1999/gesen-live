# ゲーセン対戦台LIVE
YouTube 66チャンネルのライブ・配信予定・アーカイブと、Twitch 9チャンネルのライブを一覧表示します。ゲームと配信状態を複数選択できます。

## ローカルで確認
Node.js 22で `npm run build`、`npm test` を実行し、`python3 -m http.server 8000 --directory dist` で開きます。PlaywrightとChromiumがある環境では `npm run test:browser` でスマートフォン幅を検証できます。

## 取得と公開
自動取得はCloudflare Worker経由で起動します。日本時間00〜17時台は毎時05分（土日の10〜17時台のみ05・35分）、18〜23時台は05分から10分ごとです。GitHubの定期cronは使用せず、手動実行とmainへのpush起動は維持します。ブラウザは同じサイトの静的な配信JSONを読み込みます。更新に失敗した場合は取得済みの有効なデータを期限内で表示します。[設定手順](docs/api-setup.md)

## チャンネル台帳
本番チャンネル登録には表示・取得に使う情報を収録しています。ビルドは登録ファイルのSHA-256、サービス別件数、YouTube IDの重複を確認します。実API取得とテスト用の模擬データは分けて扱います。

[非公開アーカイブの差分巡回と再生数更新](docs/archive-sync.md)
