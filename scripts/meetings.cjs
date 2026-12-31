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
const defaultChecked='2026-12-24';
function prepare(rows,venues) {
  assert.equal(new Set(rows.map(e=>JSON.stringify(e.slice(0,5)))).size,rows.length);
  return rows.map(([day,title,cycle,start,id,type,evidence,source,date,checked=defaultChecked])=>{
    const v=venues.get(id);
    assert(v && days.includes(day) && !/移転|^閉店/.test(v.status));
    assert(type && evidence && /^(未確認|\d\d:\d\d(?:頃|〜\d\d:\d\d)?)$/.test(start));
    assert((cycle==='単発')===Boolean(date));
    assert(/^\d{4}-\d{2}-\d{2}$/.test(checked));
    assert(!source || /^https?:\/\//.test(source));
    return {day,title,series:series.find(([,pattern])=>pattern.test(title))?.[0]||null,
      cycle,start,type,venueId:id,venue:v.name,prefecture:v.area,region:region(v.area),
      checked,evidence,source:source||null,
      ...(date?{date}:{}),...(v.area==='米国'?{timeZone:id==='s36'?'America/Chicago':'America/Los_Angeles'}:{})};
  }).sort((a,b)=>days.indexOf(a.day)-days.indexOf(b.day) ||
    a.start.localeCompare(b.start,'ja') || a.title.localeCompare(b.title,'ja'));
}
function schedule(rows,escape,link) {
  const warning='<p class="detail meetup-notice">公式サイトや告知で確認した情報と、過去の配信記録から推定した情報が含まれます。次回の開催を保証するものではありません。ご参加・ご視聴の前に、必ず公式サイトやXの最新告知、配信状況をご確認ください。'+
    '<br>※掲載対象は、当サイトが配信チャンネルを把握している店舗のみです。配信を行っていない店舗の対戦会情報は把握していません。</p>';
  function item(e) {
    const [start,end]=e.start.split('〜');
    const venue=escape(e.prefecture)+(e.timeZone?'（現地時間）':'')+' · '+link(e.venueId+'.html',e.venue);
    return `<li data-day="${e.day}" data-area="${escape(e.region)}" data-game="${escape(e.title)}" data-series="${escape(e.series||'')}" data-venue="${e.venueId}">
      <strong>${escape(e.title)}</strong><span>${escape(e.cycle)}</span><span>${escape(e.type)}</span><span>${escape(start)}</span>
      <small>${venue}${end?' · '+escape(end)+'終了':''}</small></li>`;
  }
  const controls='<div id="filters" hidden></div><output aria-live="polite"></output>';
  return warning+controls+days.map(d=>{
    const group=rows.filter(e=>e.day===d);
    return !group.length?'':`<section class="schedule"><h3>${d==='不定'?'曜日不定':d+'曜日'}</h3>
      <div class="columns"><span>タイトル</span><span>周期</span><span>種別</span><span>開始</span></div>
      <ul>${group.map(item).join('')}</ul></section>`;
  }).join('');
}
module.exports={prepare,schedule};
