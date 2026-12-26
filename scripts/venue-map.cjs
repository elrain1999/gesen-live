const assert = require('node:assert/strict');
const japan = require('../data/japan.json');

// Callouts point to an approximate locality, not an entrance or GPS directions.
// Dense areas link to an accessible shortlist instead of overlapping targets.
const pins = [
  // Label, label x/y, approximate longitude/latitude, venue IDs
  ['札幌',219,34,141.35,43.06,'s1'],
  ['寒河江',165,90,140.28,38.38,'s39'],
  ['仙台',295,111,140.94,38.25,'s3'],
  ['新潟',161,141,138.9,37.6,'s17 s18'],
  ['石川',110,180,136.5,36.45,'s19 s20'],
  ['宇都宮',290,163,139.88,36.56,'P37-hikari'],
  ['関東',289,217,139.75,35.75,'s4 s5 s6 s7 s8 s10 s11 s12 s13 s14 s15 s16 s38 P37-cube'],
  ['東海',213,285,137.6,34.9,'s21 s22 s23 s24 P37-apple'],
  ['近畿',135,235,135.5,34.75,'s26 s27 s28 s29 s30 s31 s32 P37-axe'],
  ['倉敷',53,218,133.68,34.56,'s33'],
  ['四国',133,306,134.1,34.04,'P37-maxplaza P37-reversal'],
  ['福岡',32,270,130.36,33.55,'P37-nanakuma'],
  ['熊本',48,326,130.72,32.8,'s34'],
  ['那覇',308,307,null,null,'s40']
];
const prefectures='北海道 青森県 宮城県 山形県 茨城県 栃木県 埼玉県 千葉県 東京都 神奈川県 新潟県 石川県 静岡県 愛知県 滋賀県 大阪府 兵庫県 岡山県 徳島県 香川県 福岡県 熊本県 沖縄県'.split(' ');
function region(area) {
  if (['東京都','埼玉県','神奈川県','千葉県','茨城県'].includes(area)) return '関東';
  if (['大阪府','兵庫県'].includes(area)) return '関西';
  return area;
}
function directory(venues,venueLink,escape) {
  const byId = new Map(venues.map(v=>[v.id,v]));
  const domestic = venues.filter(v=>prefectures.includes(v.area) && !/個人|コミュニティ/.test(v.status));
  assert.deepEqual(pins.flatMap(p=>p[5].split(' ')).sort(), domestic.map(v=>v.id).sort());
  const tile = v => '<div class="place">'+venueLink(v)+(v.id==='s8'?'<small>'+escape(v.status)+'</small>':'')+'</div>';
  const targets=[], clusters=[], leaders=[];
  for (const [label,x,y,lon,lat,ids] of pins) {
    const group=ids.split(' ').map(id=>byId.get(id));
    const id='near-'+group[0].id;
    const multiple=group.length>1;
    const px=lon?Math.round((lon-128)*18):308, py=lat?Math.round((46-lat)*22):278;
    leaders.push(`<path d="M${x} ${y}L${px} ${py}"/><circle cx="${px}" cy="${py}" r="3"/>`);
    targets.push(`<a class="pin" style="left:${x/3.6}%;top:${y/3.55}%" href="${multiple?'#'+id:group[0].id+'.html'}" aria-label="${label} ${multiple?group.length+'店舗':escape(group[0].name)}">${label}${multiple?' <b>'+group.length+'</b>':''}</a>`);
    if(multiple)clusters.push(`<section tabindex="-1" class="near" id="${id}"><h2>${label}周辺</h2>${group.map(tile).join('')}<a href="#map">地図に戻る ↑</a></section>`);
  }
  const map=`<div class="map" id="map"><svg viewBox="0 0 360 355" aria-hidden="true">
    <path fill="#537764" d="${japan.path}"/>
    <path stroke="#54736b" fill="none" stroke-dasharray="3 3" d="M264 337V265H348"/>
    <g stroke="#b8d795" fill="#e2ff86">${leaders.join('')}</g></svg>
    <div class="map-key">日本の配信店舗<br><small>数字は店舗数</small></div>${targets.join('')}</div>`;
  const areas=[...prefectures,'米国','コミュニティ'];
  const sections=areas.map(area=>{
    const group=venues.filter(v=>/個人|コミュニティ/.test(v.status)?area==='コミュニティ':v.area===area);
    if(!group.length)return '';
    return `<section data-region="${area==='米国'?'海外':region(area)}"><h2>${area}</h2>${group.map(tile).join('')}</section>`;
  }).join('');
  const controls=['全国','関東','関西','海外','コミュニティ'].map(r=>'<button data-scope="'+r+'">'+r+'</button>').join('');
  return map+clusters.join('')+'<p class="detail">所在地は概略です。旧店舗を含みます。<a href="https://www.naturalearthdata.com/">地図資料 Natural Earth（パブリックドメイン）</a></p>'+
    '<div class="scope" hidden>'+controls+'</div><div id="places">'+sections+'</div>';
}
module.exports={directory,region};
