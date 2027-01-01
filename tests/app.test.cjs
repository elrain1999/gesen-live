const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const M=require('../dist/model.js');
const {production,now,stream}=require('./helpers.cjs');
const source=production(), registered=M.channels(source), channel=registered[0];
test('production population and excluded IDs; multiple channels stay separate',()=>{
  assert.equal(registered.length,88);
  assert.equal(registered.filter(c=>c.platform==='YouTube').length,75);
  assert.equal(registered.filter(c=>c.platform==='Twitch').length,13);
  assert.equal(registered.filter(c=>c.platform==='YouTube'&&!c.youtube_channel_id).length,21);
  assert.equal(M.channels({...source,channels:[...source.channels,{...channel,record_id:'hold',status:'on_hold'},{...channel,record_id:'reject',status:'excluded'}]}).length,88);
  assert.equal(source.channels.find(c=>c.youtube_handle==='@nen0211').status,'excluded');
  assert.ok(!registered.some(c=>c.youtube_handle==='@nen0211'));
  const will=registered.filter(c=>c.display_name.includes('WILL'));assert.ok(will.length>=2);
  assert.equal(new Set(will.map(c=>c.record_id)).size,will.length);
});
test('generated data contains only production display and identity fields',()=>{
  const context={window:{}};vm.runInNewContext(fs.readFileSync('dist/data.js','utf8'),context);
  const generated=JSON.parse(JSON.stringify(context.window.CHANNEL_DATA));
  assert.deepEqual(generated.channels.map(c=>c.record_id),M.activeChannels(registered).map(c=>c.record_id));
  const publicKeys=['record_id','status','platform','display_name','channel_name','channel_url','youtube_handle','youtube_channel_id','twitch_user_id','twitch_login'];
  assert.deepEqual(generated.channels,M.activeChannels(registered).map(c=>Object.fromEntries(publicKeys.filter(k=>k in c).map(k=>[k,c[k]]))));
  assert.doesNotMatch(fs.readFileSync('dist/index.html','utf8'),/SAMPLE_DATA|サンプルデータ/);
});
test('Real Bout Special aliases never count as Garou Special',()=>{
  for(const title of [
    'REAL BOUT 餓狼伝説SPECIAL', 'リアルバウト餓狼伝説SPECIAL',
    'リアルバウト餓狼伝説スペシャル', 'Real Bout Fatal Fury Special',
    'REAL BOUT SPECIAL', 'RB SPECIAL', 'RBSP', 'ＲＢＳＰ（餓狼伝説ＳＰＥＣＩＡＬ）',
    'RB-SPECIAL: Fatal Fury Special', 'リアルバウト餓狼伝説2', '餓狼伝説3'
  ]) assert.deepEqual(M.classify(title),['fatalfury'],title);
  assert.deepEqual(M.classify('Fatal Fury Special'),['garousp','fatalfury']);
  assert.deepEqual(M.classify('RBSP / 餓狼伝説SPECIAL'),['garousp','fatalfury']);
  assert.deepEqual(M.classify('REAL BOUT 餓狼伝説SPECIAL / 3rd STRIKE'),['third','fatalfury']);
  assert.deepEqual(M.classify('REAL BOUT 餓狼伝説SP'),['fatalfury']);
  const streamTitle = 'REAL BOUT 餓狼伝説SPECIAL 対戦会';
  assert.deepEqual(M.streams({streams:[stream(channel,{title:streamTitle})]},registered,Date.parse(now))[0].game,['fatalfury']);
});
test('conservative game classification accepts unknown and does not mix similar games',()=>{
  for(const [title,id] of [['ガロスペ','garousp'],['餓狼伝説SPECIAL','garousp'],['真サム対戦','shinsam'],['3rd STRIKE','third'],['カプエス2','cvs2'],['ヴァンパイアセイヴァー','savior'],['スパⅡX','sf2'],['北斗の拳','hokuto']])assert.ok(M.classify(title).includes(id),title);
  for(const title of ['SF6','X ST GG 98','GG BOYZ','ラスト2試合','ロックマンゼロ3','KOFAX'])assert.deepEqual(M.classify(title),[],title);
});
test('Vampire series titles share the existing savior category',()=>{
  for (const title of [
    'ヴァンパイア', '初代ヴァンパイア', '【ヴァンパイア】フリープレイ', 'ミカド】ヴァンパイア対戦会',
    'ヴァンパイア ハンターⅡ', 'ヴァンパイアハンター', 'ヴァンパイアセイヴァー',
    'ヴァンパイアセイヴァー２', 'バンパイアセイバー', 'セイヴァー対戦会', 'Darkstalkers',
    'DARKSTALKERS3', 'Night Warriors', 'Vampire Hunter 2', 'Vampire Savior II', 'ＶＳＡＶ', 'VSAV2'
  ]) assert.deepEqual(M.classify(title), ['savior'], title);
  for (const title of ['Vampire', 'Vampire Survivors', 'ヴァンパイア サバイバーズ', 'ヴァンパイアの解説', 'VSAV200', 'XVSAV'])
    assert.deepEqual(M.classify(title), [], title);
  assert.deepEqual(M.classify('VSAV2 / 3rd STRIKE'), ['third','savior']);
  assert.ok(M.matches({...channel,games:[{title:'Darkstalkers'}]},'savior','',''));
});
test('independent titles and series can coexist as unique tags',()=>{
  for(const [title,tags] of [
    ['ガロスペ・KOF98対戦会',['garousp','kof','fatalfury']],
    ['真サム・3rd大会',['shinsam','third','samuraispirits']],
    ['ガロスペ / スパ2X',['garousp','sf2','fatalfury']],
    ['餓狼MOW',['fatalfury']],
    ['Street Fighter Alpha 3 / GGXrd REV2',['sfzero','guiltygear']],
    ['サムライスピリッツ零SP / ＫＯＦ２００２ＵＭ',['kof','samuraispirits']],
    ['ガロスペ / Fatal Fury Special',['garousp','fatalfury']]
  ])assert.deepEqual(M.classify(title),tags,title);
  assert.deepEqual(M.games.map(([id])=>id),['garousp','shinsam','third','cvs2','savior','sf2','hokuto','sfzero','kof','guiltygear','fatalfury','samuraispirits','eneins','puzzle']);
});
test('URL allowlists reject injected or unrelated links and thumbnails',()=>{
  for(const value of ['javascript:alert(1)','http://youtube.com/','https://youtube.com.evil.test/',new URL('/', 'https://' + ['user:pass', 'youtube.com'].join('@')).href,'https://example.com/'])assert.equal(M.safeUrl(value,'YouTube'),null);
  assert.ok(M.safeUrl(channel.channel_url,'YouTube'));
  assert.equal(M.safeUrl('https://example.com/img','YouTube',true),null);
});
test('stream validation: dedup, approval gate, malformed records, stale and expiry',()=>{
  const s=stream(channel);const get=a=>M.streams({streams:a},registered,Date.parse(now));
  assert.equal(get([s,s,null,{}, {...s,id:'excluded',channel_id:'unknown'}]).length,1);
  assert.equal(get([{...s,fetched_at:'2026-11-17T08:58:00Z'}])[0].stale,true);
  assert.equal(get([{...s,fetched_at:'2026-11-15T00:00:00Z'}]).length,0);
  assert.equal(get([{...s,starts_at:'broken'}]).length,0);
  assert.equal(get([{...s,status:'upcoming',starts_at:'2026-11-16T09:00:00Z'}]).length,0);
  assert.equal(get([{...s,status:'archive',starts_at:'2026-09-01T00:00:00Z'}]).length,0);
  assert.equal(get([{...s,fetched_at:'2026-11-18T00:00:00Z'}]).length,0);
});
test('combined filters search channel associations without changing input',()=>{
  const before=JSON.stringify(registered);
  assert.ok(registered.filter(c=>M.matches(c,'','Twitch','')).every(c=>c.platform==='Twitch'));
  const fixture={...channel,venues:['対戦会場'],games:[{title:'スパ2X'}]};
  assert.ok(M.matches(fixture,'sf2','',''));
  const mixed={...fixture,games:[{title:'真サム・3rd大会'}]};
  assert.ok(M.matches(mixed,'third','',''));
  assert.ok(M.matches(mixed,'samuraispirits','',''));
  assert.equal(M.matches(mixed,'other','',''),false);
  assert.ok(M.matches(fixture,'',fixture.platform,'対戦会場'));
  assert.equal(M.matches(channel,'','Twitch',''),false);
  assert.equal(JSON.stringify(registered),before);
});

test('published period wording matches the existing archive/expiry logic; future schedules have no 14-day bound',()=>{
  const at=Date.parse(now),day=86400000;
  const archive=starts=>stream(channel,{status:'archive',starts_at:new Date(starts).toISOString(),ends_at:now});
  assert.equal(M.streams({streams:[archive(at-30*day)]},registered,at).length,1);
  assert.equal(M.streams({streams:[archive(at-30*day-1)]},registered,at).length,0);
  assert.equal(M.streams({streams:[stream(channel,{status:'upcoming',starts_at:new Date(at+15*day).toISOString()})]},registered,at).length,1);
  assert.equal(M.streams({streams:[archive(at-day)]},registered,at+day+1).length,1);
  const future=stream(channel,{status:'upcoming',starts_at:new Date(at+7*day).toISOString()});
  assert.equal(M.streams({streams:[future]},registered,at+day).length,1);
  assert.equal(M.streams({streams:[future]},registered,at+day+1).length,0);
  assert.equal(M.streams({streams:[archive(at-day)]},registered,at-300001).length,0);
  const about=fs.readFileSync('dist/about.html','utf8');
  assert.match(about,/00:00〜17:59：毎時05分（60分間隔）/);assert.match(about,/18:00〜23:59：毎時05分・15分・25分・35分・45分・55分（10分間隔）/);assert.match(about,/土曜日・日曜日の10:00〜17:59.*毎時05分・35分（30分間隔）/);assert.match(about,/配信開始から過去30日/);assert.doesNotMatch(about,/14日/);
});
test('approved channels retain all game titles without a blanket exclusion filter',()=>{
  const rows=['麻雀','シューティング','パズル','ガンダムEXVS','英傑大戦'].map((title,i)=>stream(channel,{id:'allowed-'+i,title}));
  assert.equal(M.streams({streams:rows},registered,Date.parse(now)).length,rows.length);
});
test('archive groups cover distinct active channels and preserve the new handle',()=>{
  const active=M.activeChannels(registered);
  const members=M.archiveGroups.flatMap(([, ,ids])=>ids);
  assert.equal(new Set(members).size,members.length);
  assert.ok(members.every(id=>active.some(c=>c.record_id===id)));
  const names=key=>M.archiveGroups.find(([id])=>id===key)[2].map(id=>active.find(c=>c.record_id===id).display_name);
  assert.deepEqual(names('sporan'),['Honkan Ssl','新宿スポーツランド本館（よこ卯）',"Arcade King's Battle"]);
  assert.deepEqual(names('athena'),['ATHENA_NIPPONBASHI CHANNEL','アテナ日本橋（れみちゅわん）','アテナ日本橋（てりーまん）','アテナ日本橋セイヴァー','アテナ日本橋（JIN）','アテナ日本橋（Matsu_YS）','アテナ日本橋（当て身投げに惚れた男）','アテナ日本橋（PJぴーじぇー）']);
  assert.deepEqual(names('port24'),['Port24 Yagoto','スパ2xポート24浜松']);
  assert.deepEqual(names('robot'),['Video Games Robot ビデオゲームミュージアム ロボット 深谷店','good-san']);
  assert.deepEqual(names('CH-23-000002'),['ゲームセンターBOX.Q3','ゲームセンターBOX.Q3（grgrpon）','ゲームセンターBOX.Q3（さっちゃんさん）']);
  assert.deepEqual(M.classify('261226名古屋 GAMEBOXQ3 3rd配信'),['third']);
  assert.deepEqual(names('P37-nanakuma'),['G-stage七隈','G-stage七隈サブチャンネル','G-stage七隈（激浅甘えちゃんねる）']);
  assert.deepEqual(names('kohatsu'),['やまぞー','コーハツ 第1配信','コーハツ 第2配信','コーハツ 第3配信','コーハツ 第5配信','コーハツ 第6配信']);
  assert.deepEqual(names('newton'),['ゲーム ニュートンGAME-NEWTON','大山ニュートン（大型大会用）','大山ニュートン（店舗大会用）']);
  assert.deepEqual(names('fantasista'),['ジスタチャンネル','ファンタジスタ岡山']);
  assert.deepEqual(names('waiwai'),['ゲームセンター富士見台ワイワイ','sab1nuk1']);
  assert.deepEqual(names('ace'),['玄']);
  assert.deepEqual(names('ikebukuro-gigo'),['立花〈RICCA〉']);
  assert.ok(!members.includes('CH-27-000020') && !members.includes('OVR-0014'));
  assert.deepEqual(names('big-one').map(name=>name.slice(-1)),['1','2','3','4','5']);
  for (const tag of ['SFIII3rd','SFⅢ3rd']) {
    assert.deepEqual(M.classify('【'+tag+'】新宿スポラン 水曜日配信【20261216】'),['third']);
  }
  const matches=source.channels.filter(c=>c.youtube_handle==='@よこう-m8g');
  assert.equal(matches.length,1);
  assert.equal(matches[0].channel_url,'https://www.youtube.com/@よこう-m8g');
  assert.ok(M.classify('新宿スポラン ストリートファイターIII 3rd STRIKE').includes('third'));
});

test('published archives reconcile record and YouTube IDs, including verified handles',()=>{
  const active=M.activeChannels(registered).map(c=>({...c,display_name:'renamed'}));
  const catalog=M.archiveCatalog(active);
  const owner=(id)=>active.find(c=>c.record_id===id);
  const mikado=owner('CH-34-000001'),versus=owner('CH-13-000001');
  assert.equal(mikado.youtube_channel_id,'UCPrifqgoJmq7UgmRkZUKTJQ');
  assert.equal(versus.youtube_channel_id,'UCeaMczZyb4sYITzWnevlt9w');
  const yoko=owner('CH-13-000020'),uc='UC'+'x'.repeat(22);
  const resolutions=[{status:'verified',handle:yoko.youtube_handle,channel_id:yoko.record_id,youtube_channel_id:uc,verified_at:now}];
  const archive=(id,c,source_channel_id)=>stream(c,{id,source_channel_id,status:'archive'});
  const rows=[archive('a',mikado,mikado.youtube_channel_id),archive('b',{record_id:'old'},versus.youtube_channel_id),
    archive('c',yoko,uc),archive('d',owner('CH-13-000016')),archive('e',mikado,versus.youtube_channel_id),
    archive('f',{record_id:'unknown'})];
  const view=M.publicStreams({streams:[...rows,rows[0]],resolutions},active,Date.parse(now));
  assert.deepEqual(view.issues.map(i=>i.reason),['recovered_by_youtube_id','owner_mismatch','unknown_channel','duplicate_video_id']);
  const result=M.archiveSummary(view.rows,catalog);
  assert.deepEqual(Object.fromEntries(result.counts),{'CH-34-000001':1,'CH-13-000001':1,sporan:2,unclassified:2});
  assert.equal(result.sum,6);
  assert.equal(result.assignments.size,result.items.length);
  assert.ok(result.consistent);
  assert.deepEqual(result.issues.map(i=>i.id),['e','f']);
});

test('archive totals follow each snapshot, expiry, duplicate removal and empty data',()=>{
  const active=M.activeChannels(registered),catalog=M.archiveCatalog(active),at=Date.parse(now);
  const a=stream(active[0],{id:'a',status:'archive',starts_at:new Date(at-30*86400000).toISOString()});
  const b=stream(active[1],{id:'b',status:'archive'});
  for(const [streams,time,total] of [[[],at,0],[[a],at,1],[[a,b,a],at,2],[[a,b],at+1,1],[[a],at+1,0]]){
    const result=M.archiveSummary(M.publicStreams({streams},active,time).rows,catalog);
    assert.equal(result.items.length,total);
    assert.equal(result.sum,total);
    assert.ok(result.consistent);
  }
});

test('one EN-EINS filter covers the three titles and aliases',()=>{
  for(const title of ['アカツキ','アカツキ電光戦記 Ausf.Achse','Akatsuki Blitzkampf','エヌアイン','EN-EINS','ＥＮ－ＥＩＮＳ','エヌアイン完全世界','エヌアイン完全世界 Anastasis','Anastasis','アナスタシス'])
    assert.deepEqual(M.classify(title),['eneins']);
  assert.deepEqual(M.classify('KOF98 / EN-EINS'),['kof','eneins']);
  assert.deepEqual(M.classify('Anastasia'),[]);
  const handles=registered.map(c=>c.youtube_handle?.toLowerCase()).filter(Boolean);
  assert.equal(new Set(handles).size,handles.length);
  assert.equal(registered.filter(c=>c.youtube_channel_id==='UCu0k14jjyUBr8S1UtdtIg0w').length,1);
});

test('puzzle titles and tournament aliases share a single filter',()=>{
  for(const title of [
    'テトリス','Tetris: The Grand Master','ぷよぷよ通','Puyo Puyo','対戦ぱずるだま','ときメモパズルダマ',
    'パズルボブル２大会','Puzzle Bobble 2','Bust-A-Move','ストリートファイターパズル',
    'スーパーパズルファイターⅡＸ','Puzzle Fighter Tournament #8','Super Puzzle Fighter II Turbo','SPF2X',
    '【馬場】クレオパトラフォーチュン＋ 大会','池袋ゲーセンミカド ビグテト WBC大会',
    'マジカルドロップ３対戦会','めざせ！戦球王！大会','ソルダム大会','マネーアイドルエクスチェンジャー',
    'Magical Drop III','マジドロ＆ソルダム','ﾊﾟｽﾞﾙﾎﾞﾌﾞﾙ'
  ]) assert.deepEqual(M.classify(title),['puzzle'],title);
  for(const title of ['バブルボブル','パズルの話','WBC大会','Soldamian','マジカル'])assert.deepEqual(M.classify(title),[],title);
  assert.deepEqual(M.classify('ストリートファイターII'),['sf2']);
  assert.deepEqual(M.classify('スパ2X / パズルファイター'),['sf2','puzzle']);
});

test('CUBE uses Wednesday in Japan and the normalized venue name, only for Hekky',()=>{
  const hekky=registered.find(c=>c.record_id==='hekky');
  const cube=registered.find(c=>c.record_id==='P37-cube');
  const visible=(starts_at,title='高 円寺 ＣｕＢＥ',status='live',owner=hekky)=>{
    const item=stream(owner,{starts_at,title,status,fetched_at:starts_at});
    return M.streams({streams:[item]},registered,Date.parse(starts_at)).length;
  };
  assert.equal(visible('2026-11-17T14:59:59Z'),0);
  assert.equal(visible('2026-11-17T15:00:00Z'),1);
  assert.equal(visible('2026-11-18T14:59:59Z','高円寺CUBE 定額対戦会','archive'),1);
  assert.equal(visible('2026-11-18T15:00:00Z','高円寺CUBE','archive'),0);
  assert.equal(visible('2026-11-18T10:00:00Z','高円寺cube','upcoming'),1);
  assert.equal(visible('2026-11-18T10:00:00Z','セイヴァー','upcoming'),0);
  assert.equal(visible('2026-11-19T10:00:00Z','セイヴァー','live',cube),1);
  assert.equal(M.archiveCatalog(registered).groups.get('hekky'),cube.record_id);
  assert.ok(M.matches(hekky,null,null,'へっきーちゃんねる'));
  assert.ok(M.matches(registered.find(c=>c.record_id==='zan1dot'),null,null,'激浅甘え'));
});

test('RETRO.HK requires both a tournament and a supported game',()=>{
  const hk=registered.find(c=>c.record_id==='retrohk');
  const titles=['2026 復古盃 街霸 3.3 挑戰賽','復古盃 Super Street Fighter II Turbo',"RetroCup KOF'98",
    'RetroCup 復古盃 Little Fighter 2','復古盃 KOF 分享會','KOF 98','Hong Kong Game Creators Talk'];
  const streams=titles.map((title,i)=>stream(hk,{id:'test'+i,title}));
  assert.deepEqual(M.publicStreams({streams},registered,Date.parse(now)).rows.map(s=>s.game),[['third'],['sf2'],['kof']]);
});

test('三宮アルゴ shares one venue and limits only 小純 to GGXX at アルゴ',()=>{
  const store=registered.find(c=>c.record_id==='sannomiya-algo');
  const personal=registered.find(c=>c.record_id==='algo-kojun');
  const catalog=M.archiveCatalog(registered);
  for(const c of [store,personal]) {
    assert.equal(catalog.groups.get(c.record_id),store.record_id);
    assert.equal(catalog.labels.get(catalog.groups.get(c.record_id)),'三宮アルゴ');
  }
  for(const status of ['live','upcoming','archive']){
    const visible=(c,title)=>M.streams({streams:[stream(c,{starts_at:now,status,title})]},registered,Date.parse(now));
    assert.equal(visible(store,'三宮アルゴ：スパ2X対戦会').length,1);
    assert.equal(visible(personal,'ＧＧＸＸＡＣ　アルゴ三宮　毎週土曜日対戦会')[0].channel.display_name,'三宮アルゴ（小純）');
    assert.equal(visible(personal,'三宮 ｱﾙｺﾞ ggxx').length,1);
    for(const title of ['海釣り','GGXXAC 自宅','アルゴ三宮','GGXX 別店舗','アルゴ GGXrd'])assert.equal(visible(personal,title).length,0);
  }
});

test('おきなや is unrestricted and only Q3 on-site CvS2 is listed for さっちゃんさん',()=>{
  const visible=(id,title,status)=>M.streams({streams:[stream(registered.find(c=>c.record_id===id),{title,status,starts_at:now})]},registered,Date.parse(now));
  for(const status of ['live','upcoming','archive']){
    assert.equal(visible('okinaya','機動戦士ガンダム 店内対戦',status).length,1);
    assert.equal(visible('CH-23-000002','スパ2X',status).length,1);
    for(const title of ['【カプエス２】ファイコレの強豪をＱ３に迎えて対戦会','BOX.Q3 CVS2 arcade','カプエス2家庭用発売21周年記念対戦会＠BOX Q3','オンライン化で注目のカプエス2対戦会＠Q3']){
      assert.deepEqual(visible('q3-sachansan',title,status)[0].game,['cvs2']);
    }
    for(const title of ['明日のQ3宣伝 カプエス２ steam版ランクマ','CVS2 オンライン大会 Q3','CVS2 Q3 ランクマ','Q3 3rd','カプエス2 名古屋','Q30 CVS2','CVS2 Q3 Steam','CVS2 Q3 家庭用対戦']){
      assert.equal(visible('q3-sachansan',title,status).length,0,title);
    }
  }
});
