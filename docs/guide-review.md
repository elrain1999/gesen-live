# 公開ガイドの確認方法

2026年12月26日。公開後は [案内](https://elrain1999.github.io/gesen-live/llms.txt) と [公開JSON](https://elrain1999.github.io/gesen-live/guide.json) から参照できる。配信状況は別途トップ画面で確認する。JSONの generatedDateJST は生成日であり、開催の確認日ではない。

## Museで照合する項目

- meetups は開催枠ごとの記録。venueId で venues に結合し、venueUrl から掲載ページを開く。checked は資料確認日。evidence と cycle を組み合わせて、周期推定・単発・継続未確認を確定日程と区別する。source が空の行には個別の外部リンクがない。店舗の公式告知を優先する。
- 例として北海道の木曜日にエヌアイン完全世界 Anastasis の配信実績がある。開始時刻と次回開催は確定できない。福岡の第15回九州大会を毎週の対戦会に含めない。
- tournaments は大会単位。start と end は日本時間基準の掲載日付、status は生成時点の区分。大会と対戦会検索に同じ大会が掲載される場合があり、件数は合算しない。
- 作品の検索はシリーズ単位と作品単位を区別する。対戦会のタイトルにはゲーム紹介未掲載の作品も含む。
- 静的HTML、公開JSON、サイトマップの対応は npm run build で検査する。llms.txt の自動検出や検索エンジンの登録は保証されない。

## 収録範囲

12月24日の県別調査・統合表・曜日別索引・店舗別資料を照合した。札幌はマキシムヒーロー名でも検索可能。熊本は秋までの記録、福岡は過去の単発を含む。資料にある配信実績だけで定期開催を確定しない。店舗地図は Natural Earth の日本の輪郭を簡略化し、地域ごとの概略位置を示す。旧店舗を含むため訪問前に営業状況を確認する。

全国大会資料のほか大会告知を参照。第19回クーペレーションカップは[公式発表](https://www.cooperationcup.com/newsite/announcement-of-the-19th-cooperation-cup/)で2025年。2026年は[3rd MANIAX 夏の陣](https://www.cooperationcup.com/newsite/about-natsunojin-2026/)を別大会として掲載した。2026年のクーペ本戦は開催日を裏付ける告知が未確認。掲載大会は網羅的な一覧ではない。
