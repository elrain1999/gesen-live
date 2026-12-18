# 第33工程 アーカイブ監査

2026年12月18日 11時50分39秒（日本時間）生成の[公開データ](https://elrain1999.github.io/gesen-live/streams.json)を使用。以下は当時の観測値。表示やテストの期待値には使わない。

- SHA-256 `25d18e95cde6728f3a95a3b093e41b7e1a66e17b6b6d89dff07a288e4b594c92`
- 公開された model.js、app.js、data.js、style.css は main の c12e358 と一致。
- Chromium で時刻を生成時に固定し、ゲーム・タイトル指定なしで比較。動画IDは525種類。未分類、重複、所有者不一致はすべて0件。修正後は30グループを順番に選択し、各件数とカード数の一致、グループ間の重複なし、合計525件を確認。
- 幅390px、高さ844pxでミカドのボタン上端は高さ338pxの選択欄の上端から450px下。スクロール後に22件を選択可能。修正後は約210px下。利用者の端末で見つからなかった原因は未確認。
- ミカド CH-34-000001 は UCPrifqgoJmq7UgmRkZUKTJQ、バーサス CH-13-000001 は UCeaMczZyb4sYITzWnevlt9w。両者とも全アーカイブの source_channel_id と照合。バーサスは今回取得14件と前回以前の保持分1件。ミカドの予定6件は集計外。
- 既存取得は直近のアップロード最大20件と既知の配信などを確認する。配信開始30日以内に加えて取得から24時間以内という既存の表示条件がある。公開データだけではYouTube上の30日間の全配信を網羅しているかは判断できない。

## 再監査

最新データには `node scripts/audit-snapshot.cjs streams.json artifacts/archive-audit.json` を使う。保存済みデータの生成時点を再現する場合は次を実行する。

```sh
node -e "const s=require('./streams.json'); console.log(require('./scripts/audit-snapshot.cjs').audit(s,require('./data/channels.public.json'),{now:Date.parse(s.generated_at),requireOwnership:true}).archive_groups)"
```

total と sum を比較し、unclassified と issues を確認する。監査は入力中の異常と表示対象の未分類を区別する。0件のグループは修正後の選択欄から省略する。

| グループ | 修正前 | 修正後 |
|---|---:|---:|
| すべてのチャンネル | 525 | 525 |
| BIG-ONE 2nd | 93 | 93 |
| ゲームセンターWILL | 56 | 56 |
| 新宿スポラン | 30 | 30 |
| ポート24 | 27 | 27 |
| テクノポリス | 25 | 25 |
| 遊スペース マジカル | 24 | 24 |
| TINK ARCADE -gamer's room- | 23 | 23 |
| アテナ | 22 | 22 |
| ゲーセンミカド | 22 | 22 |
| 土浦ビデオゲームE201（旧中野TRF）公式チャンネル | 21 | 21 |
| ゲームセンター富士見台ワイワイ | 19 | 19 |
| 秋葉原Hey（3Fスパ2X配信） | 19 | 19 |
| ゲームセンターえくる | 18 | 18 |
| ゲームコーナー東部 | 16 | 16 |
| ジスタチャンネル | 16 | 16 |
| ロボット深谷 | 15 | 15 |
| 西日暮里 ゲームスポット バーサス | 15 | 15 |
| MAXIM HERO | 12 | 12 |
| レジャーランド藤江本店 Leisureland Fujie・Arcade/GameCenter | 11 | 11 |
| 大須ビデオゲーム専門店 名古屋ガロスペスタジアム | 11 | 11 |
| Duelling the KOF | 7 | 7 |
| ゲームセンターBOX.Q3 | 4 | 4 |
| ゲームディーノ彦根店の配信チャンネル | 4 | 4 |
| 2ND LOOP ARCADE | 3 | 3 |
| GAME 星狩物語 | 3 | 3 |
| 津田沼エース | 3 | 3 |
| DFW 3rd Strike | 2 | 2 |
| プレイハウスエリナ | 2 | 2 |
| いな@餓狼青森 | 1 | 1 |
| バイパスレジャーランド加賀店 メイン | 1 | 1 |
| riz0ne（superloreboys） | 0 | 0 |
| SAMURAISM ch | 0 | 0 |
| ゲーム ニュートンGAME-NEWTON | 0 | 0 |
| コーハツ | 0 | 0 |
| コミック広場甲西三雲店の配信チャンネル | 0 | 0 |
| 沖縄スパ2X対戦会 & 3rd対戦会 | 0 | 0 |
| 山形 名作アーケードゲーム俱楽部 | 0 | 0 |
| 池袋GiGO | 0 | 0 |
| 名古屋餓狼会【名狼会】 | 0 | 0 |
