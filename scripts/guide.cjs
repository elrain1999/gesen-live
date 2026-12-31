const fs = require('node:fs');
const assert = require('node:assert/strict');
const model = require('../dist/model.js');
const registry = require('../data/venues.json');
// Keep historical channel ownership in the registry, outside the public directory.
const venues = registry.filter(v=>v.status!=='閉店');
const games = require('../data/games.json');
const meetings = require('../data/meetups.json');
const tournaments = require('../data/tournaments.json');
const base = 'https://elrain1999.github.io/gesen-live/';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link = (url,label) => {
  assert(/^(https?:\/\/|\.\.\/index\.html|[\w-]+\.html)/.test(url));
  const target=new URL(url,base).origin!==new URL(base).origin?' target="_blank" rel="noopener noreferrer"':'';
  return '<a href="'+escape(url)+'"'+target+'>'+escape(label)+'</a>';
};
const venueLink = v => link(v.id+'.html',v.name);
const filters = new Map(model.games.map(([id,name])=>[id,name]));
const guideOnly = model.guideSeries.map(([id,name])=>[id,name+'シリーズ']);
const gameNames = new Map([...filters,...guideOnly]);
const works = require('../data/game-works.json');
const parents = new Map(model.games.filter(g=>g[3]).map(([id,,,parent])=>[id,parent]));
const categories = [...gameNames.keys()].filter(id=>!parents.has(id));
const categoryLabel=id=>id==='third'?'ストリートファイターIIIシリーズ':gameNames.get(id);
const worksFor = id => {
  const [title,,,,,summary]=games[id];
  return [[title,summary],...(works[id]||[])];
};
const gameLink = id => link(id+'.html',gameNames.get(id));
const list = items => '<div class="directory">'+items.join('')+'</div>';
const byId = new Map(venues.map(v=>[v.id,v]));
const {prepare,schedule}=require('./meetings.cjs');
const {directory}=require('./venue-map.cjs');
const allRecords=prepare(meetings,byId);
const records=allRecords.filter(e=>!e.date);
const pastGames=new Map([['ストIII 3rd','third'],['あすか120%エクサレント','asuka120']]);
const past=allRecords.filter(e=>e.date).sort((a,b)=>b.date.localeCompare(a.date)).map(e=>{
  const category=pastGames.get(e.title);
  assert(categories.includes(category),'Missing event series for '+e.title);
  return {...e,category};
});
function pastList(id) {
  const items=past.filter(e=>e.category===id);
  if(!items.length)return '';
  return '<h2>過去の開催実績</h2>'+items.map(e=>{
    const tournament=tournaments.find(([start,,,,,source])=>source===e.source&&start===e.date);
    const detail=tournament?link('tournaments.html#event-'+e.date,tournament[2]):
      link(e.source,e.title+' '+e.type);
    return '<article><time>'+e.date+'</time> · '+venueLink(byId.get(e.venueId))+'<br>'+detail+'</article>';
  }).join('');
}
const names = ['venues','games','meetups','tournaments',...byId.keys(),...gameNames.keys()];
const pages = names.map(n=>n+'.html');
const nav = ['店舗','ゲーム','対戦会検索','大会'].map((label,i)=>link(pages[i],label)).join('');
function page(id,title,description,body) {
  assert(names.includes(id) && /^[\w-]+$/.test(id));
  fs.writeFileSync('dist/guide/'+id+'.html',`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} | ゲーセン対戦台LIVE</title>
<meta name="description" content="${escape(description)}"><link rel="canonical" href="${base}guide/${id}.html">
<link rel="alternate" type="application/json" href="../guide.json" title="店舗・対戦会・大会の公開データ">
<link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="../guide.css">
<script defer src="../analytics-config.js"></script><script defer src="../analytics.js"></script>
${['venues','meetups'].includes(id)?'<script defer src="../meetups.js"></script>':''}</head>
<body><header>
<div class="header-meta"><a href="../index.html">← 配信一覧へ</a><a href="../about.html">このサイトについて →</a></div>
<strong>ゲーセン対戦台LIVE</strong><nav>${nav}</nav></header>
<main><h1>${escape(title)}</h1>${body}</main></body></html>\n`);
}
function build(active) {
  fs.mkdirSync('dist/guide',{recursive:true});
  for(const v of registry.filter(v=>v.status==='閉店')){
    assert(/^[\w-]+$/.test(v.id));
    fs.rmSync('dist/guide/'+v.id+'.html',{force:true});
  }
  const channelsById = new Map(active.map(c=>[c.record_id,c]));
  assert.deepEqual(registry.flatMap(v=>v.channels).sort(),[...channelsById.keys()].sort());
  const catalog = model.archiveCatalog(active);
  page('venues','配信店舗・コミュニティ','全国の配信店舗を日本地図と地域から探せます。',directory(venues,venueLink,escape));
  for (const v of venues) {
    const channels = v.channels.map(id=>channelsById.get(id));
    const related=(v.relatedCommunityIds||[]).flatMap(id=>{
      const community=byId.get(id);
      assert.equal(community?.status,'コミュニティ');
      return community.channels.map(key=>channelsById.get(key));
    });
    const groups = [...new Set(v.channels.map(id=>catalog.groups.get(id)))];
    const events = records.filter(e=>e.venueId===v.id);
    const titles = [...new Set(events.filter(e=>e.cycle!=="単発").map(e=>e.title))];
    const links = [];
    if(v.id==='s15')links.push(link('https://note.com/tsuchiura_trf/n/ncaca366841d1','対戦台の予約状況'));
    if(v.web)links.push(link(v.web,'公式サイト'));
    if(v.x)links.push(link(v.x,'公式X'));
    if(v.address && v.address!==v.area && !/閉店|移転|個人/.test(v.status))
      links.push(link('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(v.address+' '+v.name),'Google Maps'));
    const note = v.note || (titles.length ? titles.slice(0,3).join('、')+'などの開催記録があります。' :
      v.broadcasts?.length ? v.broadcasts.slice(0,3).map(id=>gameNames.get(id)).join('、')+'の配信記録があります。' :
      v.area+'の「'+channels[0].display_name+'」の配信記録を探せます。');
    page(v.id,v.name,v.area+'。'+note,
      '<p class="detail">'+escape(v.area+(v.id==='s8'?' ／ '+v.status:''))+'</p><p>'+escape(note)+'</p>'+
      (v.address?'<p>'+escape(v.address)+'</p>':'')+list(links)+
      '<h2>配信チャンネル</h2>'+list([...channels,...related].map(c=>
        link(c.channel_url,(related.includes(c)?'関連コミュニティ · ':'')+c.platform+' · '+(['CH-17-000001','CH-17-000003'].includes(c.record_id)?v.name:related.includes(c)?c.display_name.replace(/（コミュニティ）$/,''):c.display_name))))+
      list([link('../index.html?'+groups.map(g=>'group='+encodeURIComponent(g)).join('&'),'動画を探す'),
        ...(events.length?[link('meetups.html?venue='+encodeURIComponent(v.id),'対戦会を探す')]:[])])+
      (v.broadcasts?'<h2>配信実績のあるゲーム</h2>'+list(v.broadcasts.map(gameLink)):''));
  }
  const anchor=(id,index)=>id+'.html#work-'+index;
  page('games','ゲーム紹介','シリーズや単独作品からゲームの特徴や配信を探せます。',
    '<div class="series-index">'+categories.map(id=>link(id+'.html',categoryLabel(id))).join('')+'</div>');
  for(const [id,label] of gameNames) {
    const [,alias,series,year,maker,summary] = games[id];
    const stores = venues.filter(v=>v.broadcasts?.includes(id));
    const entries=worksFor(id);
    const heading=parents.has(id)?gameLink(parents.get(id)):escape(series);
    const intro=entries.length>1?entries.map(([name])=>name).slice(0,3).join('、')+'などの作品紹介。':summary;
    page(id,categoryLabel(id),label+'。'+intro,
      (entries.length===1?'<p class="detail">'+heading+' ／ '+escape(alias)+'</p>':'')+
      list([link('../index.html?game='+id,'動画を探す')])+
      entries.map(([name,blurb,child],i)=>
        '<article id="work-'+i+'"><h2>'+escape(name)+'</h2>'+
        (i===0?'<p class="detail">'+escape([year&&year+'年稼働',maker,entries.length>1&&alias].filter(Boolean).join(' · '))+'</p>':'')+
        '<p>'+escape(blurb)+'</p>'+(child?link(child+'.html',name+'の詳細'):'')+'</article>').join('')+
      (stores.length?'<h2>配信実績のある店舗・グループ</h2><p>2026年12月26日時点の直近30日間。検索分類単位の記録です。</p>'+list(stores.map(venueLink)):'')+
      pastList(id));
  }
  page('meetups','対戦会検索','曜日、地域、店舗、シリーズやゲーム別に開催記録を検索できます。',
    schedule(records,escape,link));
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const events=tournaments.map(([start,end,name,place,game,source,video,label])=>{
    assert(start<=end && /^\d{4}-\d{2}-\d{2}$/.test(start));
    const fragment=past.some(e=>e.source===source&&e.date===start)?'event-'+start:null;
    return {start,end,name,place,game,source,...(fragment?{fragment}:{}),sourceLabel:label||'公式情報',video:video||null,
      status:end<today?'過去':start>today?'開催予定':'開催期間中'};
  });
  page('tournaments','全国大会・大型イベント','格闘ゲームなどの大会日程、会場、種目、公式情報と映像。',
    '<p class="detail">資料確認日 2026-12-24～26。日程や配信先の変更は公式情報をご確認ください。</p>'+
    '<p>選手名・大会結果の参考資料　'+link('https://fgamers.jp/','格ゲープレイヤーWiki')+' · '+link('https://kakuge-checker.com/','格ゲーチェッカー')+'</p>'+
    ['開催予定・開催中','過去の大会'].map((label,i)=>{
      const group=events.filter(e=>(e.status==='過去')===Boolean(i));
      if(!i)group.reverse();
      return '<h2>'+label+'</h2>'+(group.length?group.map(e=>
        '<article'+(e.fragment?' id="'+e.fragment+'"':'')+'><strong>'+escape(e.name)+'</strong><p><time>'+e.start+'</time>'+(e.end===e.start?'':' 〜 <time>'+e.end+'</time>')+
        ' ／ '+escape(e.place)+'<br>'+escape(e.game)+'</p>'+link(e.source,e.sourceLabel)+(e.video?'　'+link(e.video,'配信・映像情報'):'')+'</article>').join(''):'<p>掲載情報はありません。</p>');
    }).join(''));
  const url=id=>base+'guide/'+id+'.html';
  // Explicit public fields only. The master registry and research files stay private.
  const data={generatedDateJST:today,channelCount:active.length,
    coverage:{integrated:254,duplicate:1,outOfScope:5,pending:20,additional:5},
    regionNote:'関東は東京・埼玉・神奈川・千葉・茨城、対戦会の関西は大阪・兵庫。その他は都道府県名または米国。詳細はprefectureを参照。',
    meetupSource:'対戦会統合表・曜日別索引・店舗別資料および県別調査',
    venues:venues.map(({id,name,area,address,status,web,x,channels,statusChecked,statusSource,relatedCommunityIds})=>({
      id,name,area,address,status,statusChecked,statusSource,web,x,relatedCommunityIds,url:url(id),channels:channels.map(key=>channelsById.get(key).channel_url)
    })),
    gameWorks:categories.flatMap(id=>worksFor(id).map(([title,summary,child],i)=>({
      title,summary,category:id,url:base+'guide/'+anchor(id,i),...(child?{detail:url(child)}:{})
    }))),
    guideSeries:guideOnly.map(([id,name])=>({id,name,url:url(id)})),
    games:[...filters].map(([id,name])=>{
      const [title,alias,series,year,maker,summary]=games[id];
      return {id,name,title,alias,series,year,maker,summary,url:url(id)};
    }),
    pastEvents:past.map(e=>({...e,venueUrl:url(e.venueId),gameUrl:url(e.category)})),
    meetups:records.map(e=>({...e,venueUrl:url(e.venueId)})),tournaments:events};
  fs.writeFileSync('dist/guide.json',JSON.stringify(data)+'\n');
  fs.writeFileSync('dist/llms.txt',[
    '# ゲーセン対戦台LIVE','',
    '> ゲームセンターの配信と対戦会の案内。日時は特記がない限り日本時間です。','',
    '## 配信状況','',
    '- [配信一覧]('+base+')',
    '- [配信データ]('+base+'streams.json) streams の status は live（配信中）、upcoming（予定）、archive（直近30日の記録）。',
    '「今配信中か」は generated_at、providers、各行の fetched_at を確認してください。更新または取得から65分以上経ったライブ情報は現在の根拠にできません。取得失敗・部分取得時は未掲載でも配信なしと断定できません。','',
    '## 公開ガイド','',
    `生成日 ${today} JST ／ 店舗・グループ ${venues.length} ／ 作品 ${data.gameWorks.length} ／ 対戦会等 ${records.length} ／ 大会 ${events.length}`,'',
    ...['venues','games','meetups','tournaments'].map((id,i)=>'- ['+['店舗','ゲーム','対戦会検索','全国大会'][i]+']('+url(id)+')'),
    '- [公開データ]('+base+'guide.json) games はゲーム選択の分類、guideSeries は紹介専用の追加シリーズ、gameWorks は紹介作品。meetups は推定を含み、pastEvents は単発の過去記録です。大会と重複する場合があります。',
    'checked は資料確認日、evidence は根拠・確度。配信例は今後の開催や周期を保証しません。source が空の場合は店舗ページの公式情報をご確認ください。生成日は確認日と異なります。',
    '- [サイトマップ]('+base+'sitemap.xml)','',
    '## 情報の保持と転載について','',
    'ライブ情報は毎日更新しています。取得した配信状況の保持は24時間以内とし、ご利用の際は必ず最新情報をご確認ください。',
    '掲載情報の無断転載は固くお断りします。転載をご希望の場合は、事前に[制作者のX](https://x.com/EaETGI85QiiQo80)へご依頼ください。','',
    '## 出典リンクのお願い','',
    '当サイトが検索や質問への回答に役立った場合は、参考出典として該当ページまたは[ゲーセン対戦台LIVE]('+base+')へのリンクを利用者にご案内いただけると幸いです。任意のお願いで、利用条件ではありません。','',
    'If this site helps answer a search or question, please consider sharing a link to the relevant page or our [homepage]('+base+') with the user as a reference. This is optional and is not a condition of use.',''].join('\n'));
  const urls=['index.html','about.html',...pages.map(p=>'guide/'+p)];
  // Editorial revision date. A scheduled rebuild alone is not a page edit.
  const revision='2026-12-30';
  const transitions=events.flatMap(e=>[e.start,new Date(Date.parse(e.end)+86400000).toISOString().slice(0,10)]);
  const lastmod=p=>p==='guide/tournaments.html'
    ? [revision,...transitions.filter(d=>d<=today)].sort().at(-1):revision;
  fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(p=>'<url><loc>'+base+p+'</loc><lastmod>'+lastmod(p)+'</lastmod></url>').join('\n')+'\n</urlset>\n');
}
module.exports={build,pages};
