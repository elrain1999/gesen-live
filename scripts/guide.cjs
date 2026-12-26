const fs = require('node:fs');
const assert = require('node:assert/strict');
const model = require('../dist/model.js');
const venues = require('../data/venues.json');
const games = require('../data/games.json');
const meetings = require('../data/meetups.json');
const tournaments = require('../data/tournaments.json');
const base = 'https://elrain1999.github.io/gesen-live/';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link = (url,label) => {
  assert(/^(https?:\/\/|\.\.\/index\.html|[\w-]+\.html)/.test(url));
  return '<a href="'+escape(url)+'">'+escape(label)+'</a>';
};
const venueLink = v => link(v.id+'.html',v.name);
const gameNames = new Map(model.games.map(([id,name])=>[id,name]));
const gameLink = id => link(id+'.html',gameNames.get(id));
const list = items => '<div class="directory">'+items.join('')+'</div>';
const days = [...'月火水木金土日'];
const byId = new Map(venues.map(v=>[v.id,v]));
const meetingText = ([d,g,p,t,,source,url])=>escape(d+'曜 · '+p+' · '+(t==='未確認'?'時間未確認':t)+'　'+g)+(url?' · '+link(url,source):'');
const warning = '資料確認日 2026年12月24日。過去の記録から整理した目安で、周期には推定を含みます。次回の開催や時間は店舗の告知をご確認ください。';
const names = ['venues','games','meetups','tournaments',...byId.keys(),...gameNames.keys()];
const pages = names.map(n=>n+'.html');
const nav = ['配信一覧','店舗','ゲーム','対戦会','大会'].map((label,i)=>link(i?pages[i-1]:'../index.html',label)).join('');
function page(id,title,description,body) {
  assert(names.includes(id) && /^[\w-]+$/.test(id));
  fs.writeFileSync('dist/guide/'+id+'.html',`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} | ゲーセン対戦台LIVE</title>
<meta name="description" content="${escape(description)}"><link rel="canonical" href="${base}guide/${id}.html">
<link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="../guide.css">
<script defer src="../analytics-config.js"></script><script defer src="../analytics.js"></script>
${id==='meetups'?'<script defer src="../meetups.js"></script>':''}</head>
<body><header><strong>ゲーセン対戦台LIVE</strong><nav>${nav}</nav></header>
<main><h1>${escape(title)}</h1>${body}</main></body></html>\n`);
}
function build(active) {
  fs.mkdirSync('dist/guide',{recursive:true});
  const records = new Map(active.map(c=>[c.record_id,c]));
  assert.deepEqual(venues.flatMap(v=>v.channels).sort(),[...records.keys()].sort());
  const catalog = model.archiveCatalog(active);
  const areas = [...new Set(venues.map(v=>v.area))];
  page('venues','配信店舗・コミュニティ','地域別に配信元や主なゲーム、対戦会の記録を探せます。',
    areas.map(area=>'<h2>'+escape(area)+'</h2>'+list(venues.filter(v=>v.area===area).map(venueLink))).join(''));
  for (const v of venues) {
    const channels = v.channels.map(id=>records.get(id));
    const groups = [...new Set(v.channels.map(id=>catalog.groups.get(id)))];
    const events = meetings.filter(e=>e[4]===v.id);
    const titles = [...new Set(events.map(e=>e[1]))];
    const links = [];
    if(v.web)links.push(link(v.web,'公式サイト'));
    if(v.x)links.push(link(v.x,'公式X'));
    if(v.address && v.address!==v.area && !/閉店|移転|個人/.test(v.status))
      links.push(link('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(v.address+' '+v.name),'Google Maps'));
    const note = v.note || (titles.length ? titles.slice(0,3).join('、')+'などの定例イベントの記録があります。' :
      v.broadcasts?.length ? v.broadcasts.slice(0,3).map(id=>gameNames.get(id)).join('、')+'の配信記録があります。' :
      v.area+'の「'+channels[0].display_name+'」の配信記録を探せます。');
    page(v.id,v.name,v.area+'・'+v.status+'。'+note,
      '<p class="detail">'+escape(v.area+' ／ '+v.status)+'（2026年12月調査）</p><p>'+escape(note)+'</p>'+
      (v.address?'<p>'+escape(v.address)+'</p>':'')+list(links)+
      '<h2>配信チャンネル</h2>'+list(channels.map(c=>link(c.channel_url,c.platform+' · '+c.display_name)))+
      (channels.some(c=>c.platform==='YouTube')?list([link('../index.html?state=archive&'+groups.map(g=>'group='+encodeURIComponent(g)).join('&'),'同じ配信グループのアーカイブ（30日）')]):'')+
      (v.broadcasts?'<h2>配信実績のあるゲーム</h2>'+list(v.broadcasts.map(gameLink)):'')+
      (events.length?'<h2>定期対戦会・大会</h2><p>'+warning+'</p><ul>'+events.map(e=>'<li>'+meetingText(e)+'</li>').join('')+'</ul>':''));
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
  assert.equal(new Set(meetings.map(e=>JSON.stringify(e.slice(0,5)))).size,meetings.length);
  const rows = meetings.map(e=>{
    const v=byId.get(e[4]);
    assert(days.includes(e[0]) && !/移転|^閉店/.test(v.status));
    return '<li data-day="'+e[0]+'" data-game="'+escape(e[1])+'" data-area="'+escape(v.area)+'" data-venue="'+escape(v.name)+'">'+
      meetingText(e)+'<br>'+escape(v.area)+' · '+venueLink(v)+'</li>';
  });
  page('meetups','曜日別対戦会・定例大会','曜日、地域、店舗、タイトルで定例イベントの開催記録を絞り込めます。',
    '<p>'+warning+'</p><form hidden><button type="reset">解除</button></form><output aria-live="polite"></output>'+
    days.map(d=>'<section><h2>'+d+'曜日</h2><ul>'+rows.filter((_,i)=>meetings[i][0]===d).join('')+'</ul></section>').join(''));
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  page('tournaments','全国大会・大型イベント','国内の対戦ゲーム大会の開催地、種目、公式情報と映像。',
    '<p>2026年12月24日調査。日程や配信先の変更は公式情報をご確認ください。</p>'+
    ['開催予定・開催中','過去の大会'].map((label,i)=>{
      const events=tournaments.filter(([,end])=>(end<today.slice(0,end.length))===Boolean(i));
      return '<h2>'+label+'</h2>'+(events.length?events.map(([start,end,name,place,game,url,video])=>
        '<article><strong>'+escape(name)+'</strong><p>'+escape(start+(end===start?'':' 〜 '+end)+' ／ '+place)+'<br>'+escape(game)+'</p>'+
        link(url,'公式情報')+(video?'　'+link(video,'配信・映像情報'):'')+'</article>').join(''):'<p>掲載情報はありません。</p>');
    }).join(''));
  const urls=['index.html','about.html',...pages.map(p=>'guide/'+p)];
  fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(p=>'<url><loc>'+base+p+'</loc></url>').join('\n')+'\n</urlset>\n');
}
module.exports={build,pages};
