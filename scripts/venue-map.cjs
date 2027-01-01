const assert = require('node:assert/strict');
const japan = require('../data/japan.json');

// Callouts point to an approximate locality, not an entrance or GPS directions.
// Dense areas link to an accessible shortlist instead of overlapping targets.
const pins = [
  // Label, label x/y, approximate longitude/latitude, venue IDs
  ['海外',52,44,null,null,'s36 s41 OVR-0014 retrohk'],
  ['北海道',219,34,141.35,43.06,'s1'],
  ['青森',304,56,140.47,40.60,'s2'], // 弘前市・主催者個人配信
  ['山形',165,90,140.28,38.38,'s39'],
  ['宮城',295,111,140.94,38.25,'s3'],
  ['新潟',161,141,138.9,37.6,'s17 s18'],
  ['長野',211,190,138.19,36.65,'okinaya'],
  ['石川',110,180,136.5,36.45,'s19 s20'],
  ['栃木',290,163,139.88,36.56,'P37-hikari'],
  ['関東',289,217,139.75,35.75,'s4 s5 s6 s7 s10 s11 s12 s13 s14 s15 s16 s38 P37-cube'],
  ['東海',213,285,137.6,34.9,'s21 s22 s23 s24 s25 P37-apple'],
  ['関西',135,235,135.5,34.75,'s26 s28 s29 s30 s31 s32 sannomiya-algo P37-axe'],
  ['岡山',53,218,133.68,34.56,'s33'],
  ['四国',133,306,134.1,34.04,'P37-maxplaza P37-reversal'],
  ['九州',48,298,130.55,33.1,'P37-nanakuma s34 P37-kyushu'],
  ['沖縄',308,307,null,null,'s40']
];
const outlines = require('../data/regions.json');
// Same viewBox as the national map. Coordinates are area markers, not entrances.
// Natural Earth clipped at (west, north), default 200 px/degree longitude, 245 latitude.
const regions = [
  {label:'関東',scope:'関東',land:outlines.kanto,west:138.86,north:36.41,points:[
    ['深谷',59,33,139.30,36.18,'s5'],
    ['南浦和',172,56,139.67,35.85,'s4'],
    ['土浦',302,40,140.20,36.08,'s15'],
    ['立川',47,132,139.41,35.70,'s12'],
    ['富士見台',75,84,139.63,35.74,'s10'],
    ['池袋・新宿',81,230,139.70,35.71,'s14 s38 s13'],
    ['高円寺',49,179,139.65,35.71,'P37-cube'],
    ['西日暮里',248,114,139.77,35.73,'s7'],
    ['秋葉原',225,219,139.77,35.70,'s11'],
    ['津田沼',303,179,140.02,35.69,'s6'],
    ['横浜',101,286,139.62,35.44,'s16']
  ]},
  {label:'東海',scope:'東海',land:outlines.tokai,west:136.47,north:35.64,scaleX:165,scaleY:202,points:[
    ['名駅',44,39,136.88,35.17,'s23'],
    ['名古屋',135,48,136.91,35.18,'s25'],
    ['大須',43,152,136.91,35.16,'s24'],
    ['八事',160,133,136.96,35.14,'s22'],
    ['浜松',183,253,137.65,34.69,'s21'],
    ['大井川',305,132,138.27,34.81,'P37-apple']
  ]},
  {label:'関西',scope:'関西',land:outlines.kinki,west:134.815,north:35.52,points:[
    ['彦根',288,34,136.26,35.26,'s26'],
    ['神戸',59,154,135.21,34.70,'s31 s32 sannomiya-algo'],
    ['南森町',148,152,135.51,34.70,'s29'],
    ['難波',220,239,135.50,34.66,'s28 P37-axe'],
    ['岸和田',104,300,135.38,34.46,'s30']
  ]}
];
const prefectures='北海道 青森県 宮城県 山形県 茨城県 栃木県 埼玉県 千葉県 東京都 神奈川県 新潟県 長野県 石川県 静岡県 愛知県 滋賀県 大阪府 兵庫県 岡山県 徳島県 香川県 九州 沖縄県'.split(' ');
function region(area) {
  if (['東京都','埼玉県','神奈川県','千葉県','茨城県'].includes(area)) return '関東';
  if (['大阪府','兵庫県'].includes(area)) return '関西';
  return area;
}
function directory(venues,venueLink,escape) {
  const byId = new Map(venues.map(v=>[v.id,v]));
  const mapped = venues.filter(v=>!v.mapExcluded);
  assert.deepEqual(pins.flatMap(p=>p[5].split(' ')).sort(), mapped.map(v=>v.id).sort());
  const tile = v => '<div class="place">'+venueLink(v)+(v.id==='s8'?'<small>'+escape(v.status)+'</small>':'')+'</div>';
  const clusters=[];
  function renderMap(detail) {
    const targets=[],leaders=[];
    for(const [label,x,y,lon,lat,ids] of detail?.points||pins){
      const group=ids.split(' ').map(id=>byId.get(id));
      const id='near-'+group[0].id;
      const multiple=group.length>1;
      const zoom=regions.find(r=>r.label===label);
      if(zoom)assert.deepEqual(zoom.points.flatMap(p=>p[5].split(' ')).sort(),ids.split(' ').sort());
      const px=detail?Math.round((lon-detail.west)*(detail.scaleX||200)):lon?Math.round((lon-128)*18):308;
      const py=detail?Math.round((detail.north-lat)*(detail.scaleY||245)):lat?Math.round((46-lat)*22):278;
      if(label!=='海外')leaders.push(`<path d="M${x} ${y}L${px} ${py}"/><circle cx="${px}" cy="${py}" r="3"/>`);
      const action=zoom?' data-zoom="'+zoom.scope+'"':'';
      targets.push(`<a class="pin"${action} style="left:${x/3.6}%;top:${y/3.55}%" href="${multiple?'#'+id:group[0].id+'.html'}" aria-label="${label} ${multiple?group.length+'件':escape(group[0].name)}">${label}${multiple?' <b>'+group.length+'</b>':''}</a>`);
      if(multiple)clusters.push(`<section class="near" id="${id}"><h2>${label}</h2>${group.map(tile).join('')}</section>`);
    }
    const land=detail?
      `<g stroke="#91b49e" stroke-width=".8" fill-rule="evenodd"><path fill="#304940" d="${detail.land[0]}"/><path fill="#537764" d="${detail.land[1]}"/></g><path fill="#192e2a" d="${detail.land[2]}"/>`:
      `<path fill="#537764" d="${japan.path}"/><path stroke="#54736b" fill="none" stroke-dasharray="3 3" d="M264 337V265H348"/>`;
    return `<div class="map" role="group" aria-label="${detail?.label||'全国'}の店舗地図" data-map="${detail?.scope||'全国'}" ${detail?'hidden':''}>
      <svg viewBox="0 0 360 355" aria-hidden="true">${land}<g stroke="#b8d795" fill="#e2ff86">${leaders.join('')}</g></svg>${targets.join('')}</div>`;
  }
  const map='<div id="map">'+renderMap()+regions.map(renderMap).join('')+'</div>';
  const areas=[...prefectures,'米国','香港'];
  const scopes={'米国':'海外','香港':'海外','滋賀県':'関西','静岡県':'東海','愛知県':'東海'};
  const sections=areas.map(area=>{
    const group=venues.filter(v=>area==='九州'?['福岡県','熊本県','九州'].includes(v.area):v.area===area);
    if(!group.length)return '';
    return `<section data-region="${scopes[area]||region(area)}"><h2>${area}</h2>${group.map(tile).join('')}</section>`;
  }).join('');
  const controls=['全国','関東','東海','関西'].map(r=>'<button data-scope="'+r+'">'+r+'</button>').join('');
  return map+'<div class="scope" hidden>'+controls+'</div>'+clusters.join('')+'<div id="places">'+sections+'</div>';
}
module.exports={directory,region};
