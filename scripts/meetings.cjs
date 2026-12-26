const assert = require('node:assert/strict');
const {region} = require('./venue-map.cjs');
const days = [...'月火水木金土日','不定'];
const series = [
  ['餓狼伝説シリーズ',/^餓狼|リアルバウト/],
  ['KOFシリーズ',/^KOF/],
  ['サムライスピリッツシリーズ',/サムライスピリッツ/],
  ['ストリートファイターシリーズ',/^(?:ストIII|ストZERO|スパ2X|(?:ウルトラ)?ストリートファイター)/],
  ['ギルティギアシリーズ',/^(GG|GUILTY GEAR)/],
  ['ヴァンパイアシリーズ',/^ヴァンパイア/],
  ['エヌアイン系',/^(エヌアイン|アカツキ)/],
  ['バーチャファイターシリーズ',/^(バーチャファイター|VF4)/],
  ['デモンブライドシリーズ',/^デモンブライド/],
  ['カオスコードシリーズ',/^カオスコード/],
  ['あすか120%シリーズ',/^(あすか|ASUKA) *120%/],
  ['パズル',/ぱずるだま|ぷよぷよ|パズルファイター|クレオパトラ|マジカルドロップ/]
];
const checked='2026-12-24';
function prepare(rows,venues) {
  assert.equal(new Set(rows.map(e=>JSON.stringify(e.slice(0,5)))).size,rows.length);
  return rows.map(([day,title,cycle,start,id,type,evidence,source])=>{
    const v=venues.get(id);
    assert(v && days.includes(day) && !/移転|^閉店/.test(v.status));
    assert(type && evidence && /^(未確認|\d\d:\d\d頃?)$/.test(start));
    return {day,title,series:series.find(([,pattern])=>pattern.test(title))?.[0]||null,
      cycle,start,type,venueId:id,venue:v.name,prefecture:v.area,region:region(v.area),
      checked,evidence,source:source||null};
  }).sort((a,b)=>days.indexOf(a.day)-days.indexOf(b.day) ||
    a.start.localeCompare(b.start,'ja') || a.title.localeCompare(b.title,'ja'));
}
function schedule(rows,escape,link,withVenues=false) {
  const warning='<p class="detail">資料確認日 <time>'+checked+'</time>。過去の記録を含みます。次回の日時は各店舗の告知をご確認ください。</p>';
  function item(e) {
    const venue=withVenues?escape(e.prefecture)+' · '+link(e.venueId+'.html',e.venue):'';
    const note=e.source?link(e.source,e.evidence):escape(e.evidence);
    return `<li data-day="${e.day}" data-area="${escape(e.region)}" data-game="${escape(e.title)}" data-series="${escape(e.series||'')}" data-venue="${e.venueId}">
      <strong>${escape(e.title)}</strong><span>${escape(e.cycle)}</span><span>${escape(e.type)}</span><span>${escape(e.start)}</span>
      <small>${venue}${venue?' · ':''}${note}</small></li>`;
  }
  return warning+days.map(d=>{
    const group=rows.filter(e=>e.day===d);
    return !group.length?'':`<section class="schedule"><h3>${d==='不定'?'曜日不定':d+'曜日'}</h3>
      <div class="columns"><span>タイトル</span><span>周期</span><span>種別</span><span>開始</span></div>
      <ul>${group.map(item).join('')}</ul></section>`;
  }).join('');
}
module.exports={prepare,schedule};
