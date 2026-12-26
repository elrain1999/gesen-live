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
  const target=/^https:\/\/(www\.)?youtube\.com\//.test(url)?' target="_blank" rel="noopener noreferrer"':'';
  return '<a href="'+escape(url)+'"'+target+'>'+escape(label)+'</a>';
};
const venueLink = v => link(v.id+'.html',v.name);
const gameNames = new Map(model.games.map(([id,name])=>[id,name]));
const gameLink = id => link(id+'.html',gameNames.get(id));
const list = items => '<div class="directory">'+items.join('')+'</div>';
const byId = new Map(venues.map(v=>[v.id,v]));
const {prepare,schedule}=require('./meetings.cjs');
const {directory}=require('./venue-map.cjs');
const records=prepare(meetings,byId);
const names = ['venues','games','meetups','tournaments',...byId.keys(),...gameNames.keys()];
const pages = names.map(n=>n+'.html');
const nav = ['配信一覧','店舗','ゲーム','対戦会検索','大会'].map((label,i)=>link(i?pages[i-1]:'../index.html',label)).join('');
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
<body><header><strong>ゲーセン対戦台LIVE</strong><nav>${nav}</nav></header>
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
        link(c.channel_url,(related.includes(c)?'関連コミュニティ · ':'')+c.platform+' · '+c.display_name)))+
      (channels.some(c=>c.platform==='YouTube')?list([link('../index.html?state=archive&'+groups.map(g=>'group='+encodeURIComponent(g)).join('&'),'同じ配信グループのアーカイブ（30日）')]):'')+
      (v.broadcasts?'<h2>配信実績のあるゲーム</h2>'+list(v.broadcasts.map(gameLink)):'')+
      (events.length?'<h2>対戦会・大会の記録</h2>'+schedule(events,escape,link):''));
  }
  page('games','ゲーム紹介','対戦ゲームをシリーズと代表作から探せます。',list([...gameNames.keys()].map(gameLink)));
  for(const [id,label] of gameNames) {
    const [title,alias,series,year,maker,summary] = games[id];
    const stores = venues.filter(v=>v.broadcasts?.includes(id));
    page(id,label,title+'の紹介。'+summary,
      '<p class="detail">'+escape(series+' ／ '+alias)+'</p><h2>'+escape(title)+'</h2><p>'+escape(year+'年稼働 · '+maker)+'</p><p>'+escape(summary)+'</p>'+
      list(['live','archive'].map((state,i)=>link('../index.html?game='+id+'&state='+state,i?'アーカイブ（30日）':'ライブを探す')))+
      '<h2>配信実績のある店舗・グループ</h2><p>2026年12月26日時点の直近30日間。検索分類単位の記録です。</p>'+list(stores.map(venueLink)));
  }
  page('meetups','対戦会検索','曜日、地域、店舗、シリーズやゲーム別に開催記録を検索できます。',
    '<div id="filters" hidden></div><output aria-live="polite"></output>'+schedule(records,escape,link,true));
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const events=tournaments.map(([start,end,name,place,game,source,video,label])=>{
    assert(start<=end && /^\d{4}-\d{2}-\d{2}$/.test(start));
    return {start,end,name,place,game,source,sourceLabel:label||'公式情報',video:video||null,
      status:end<today?'過去':start>today?'開催予定':'開催期間中'};
  });
  page('tournaments','全国大会・大型イベント','格闘ゲームなどの大会日程、会場、種目、公式情報と映像。',
    '<p class="detail">資料確認日 2026-12-24～26。日程や配信先の変更は公式情報をご確認ください。</p>'+
    ['開催予定・開催中','過去の大会'].map((label,i)=>{
      const group=events.filter(e=>(e.status==='過去')===Boolean(i));
      if(!i)group.reverse();
      return '<h2>'+label+'</h2>'+(group.length?group.map(e=>
        '<article><strong>'+escape(e.name)+'</strong><p><time>'+e.start+'</time>'+(e.end===e.start?'':' 〜 <time>'+e.end+'</time>')+
        ' ／ '+escape(e.place)+'<br>'+escape(e.game)+'</p>'+link(e.source,e.sourceLabel)+(e.video?'　'+link(e.video,'配信・映像情報'):'')+'</article>').join(''):'<p>掲載情報はありません。</p>');
    }).join(''));
  const url=id=>base+'guide/'+id+'.html';
  // Explicit public fields only. The master registry and research files stay private.
  const data={generatedDateJST:today,meetupSource:'対戦会統合表・曜日別索引・店舗別資料および県別調査',
    venues:venues.map(({id,name,area,address,status,web,x,channels,relatedCommunityIds})=>({
      id,name,area,address,status,web,x,relatedCommunityIds,url:url(id),channels:channels.map(key=>channelsById.get(key).channel_url)
    })),
    games:[...gameNames].map(([id,name])=>{
      const [title,alias,series,year,maker,summary]=games[id];
      return {id,name,title,alias,series,year,maker,summary,url:url(id)};
    }),
    meetups:records.map(e=>({...e,venueUrl:url(e.venueId)})),tournaments:events};
  fs.writeFileSync('dist/guide.json',JSON.stringify(data)+'\n');
  fs.writeFileSync('dist/llms.txt',[
    '# ゲーセン対戦台LIVE','', '> ゲームセンターの配信案内。対戦会は過去の記録と推定を含み、次回開催の保証はありません。日時は日本時間。','',
    '## 公開ガイド','',...['venues','games','meetups','tournaments'].map((id,i)=>'- ['+['店舗','ゲーム','対戦会検索','全国大会'][i]+']('+url(id)+')'),
    '- [公開データ]('+base+'guide.json) 対戦会の checked は資料確認日、evidence は根拠・確度。source が空の場合は店舗ページから公式情報を確認してください。',
    '- [サイトマップ]('+base+'sitemap.xml)',''].join('\n'));
  const urls=['index.html','about.html',...pages.map(p=>'guide/'+p)];
  fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(p=>'<url><loc>'+base+p+'</loc></url>').join('\n')+'\n</urlset>\n');
}
module.exports={build,pages};
