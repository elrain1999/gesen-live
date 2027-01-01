const assert = require('node:assert/strict');
module.exports = async (browser,root) => {
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const name of ['venues','games','tournaments','s29','okinaya','sannomiya-algo','eneins','meetups']){
    await page.goto(root+'guide/'+name+'.html');
    assert.ok(await page.locator('h1').isVisible());
    assert.equal(await page.locator('a[href="../guide.json"],a[href="../sitemap.xml"]').count(),0);
    if(name==='sannomiya-algo'){
      assert.deepEqual(await page.locator('main a[href*="youtube.com/channel/"]').allTextContents(),['YouTube · 三宮アルゴ','YouTube · 三宮アルゴ（小純）']);
    }
    if(name==='s29'){
      assert.equal(await page.locator('.meetup-notice,.schedule').count(),0);
      assert.equal(await page.getByText('対戦会を探す').getAttribute('href'),'meetups.html?venue=s29');
    }
    if(name==='meetups'){
      const notice=await page.locator('.meetup-notice').innerText();
      assert.match(notice,/配信記録から推定/);
      assert.match(notice,/※掲載対象/);
      assert.doesNotMatch(await page.locator('main').innerText(),/周期推定|継続未確認|調査時営業中/);
      const rows=page.locator('li[data-day]');
      assert.equal(await rows.locator('small a').count(),await rows.count());
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
  }
  assert.deepEqual(await page.locator('header nav a').allTextContents(),['店舗','ゲーム','対戦会検索','大会']);
  assert.equal(await page.locator('header .header-meta a').first().getAttribute('href'),'../index.html');
  assert.equal(await page.locator('header strong').evaluate(el=>getComputedStyle(el).textAlign),'center');
  assert.equal(await page.locator('.meetup-notice + #filters').count(),1);
  const total=await page.locator('li').count();
  assert.equal(await page.locator('select').count(),0);
  for(const [key,value] of Object.entries({day:'水曜日',area:'関西',venue:'KO-HATSU',game:'エヌアイン完全世界 Anastasis'})){
    await page.click('[aria-controls=options-'+key+']');
    if(key==='game')await page.getByRole('button',{name:'エヌアイン系の作品一覧'}).click();
    await page.locator('#options-'+key+' button[aria-pressed]').filter({hasText:value}).click();
  }
  assert.equal(await page.locator('li:visible').count(),1);
  await page.reload();
  assert.equal(await page.locator('li:visible').count(),1);
  const tags=page.locator('.filter-tags button');
  assert.deepEqual(await tags.allTextContents(),['水曜日 ×','関西 ×','KO-HATSU（コーハツ） ×','エヌアイン完全世界 Anastasis ×']);
  await tags.nth(2).click();
  assert.equal(await tags.count(),3);
  assert.ok(!new URL(page.url()).searchParams.has('venue'));
  const reset=page.getByText('すべて解除');
  await reset.click();
  assert.equal(await tags.count(),0);
  assert.equal(await page.locator('li:visible').count(),total);
  await page.click('[aria-controls=options-game]');
  const garou=page.locator('.branch > button[aria-pressed]').filter({hasText:'餓狼伝説シリーズ'});
  await garou.click();
  assert.equal(await page.locator('li:visible').count(),await page.locator('li[data-series="餓狼伝説シリーズ"]').count());
  await page.getByRole('button',{name:'餓狼伝説シリーズの作品一覧'}).click();
  await page.locator('.tree:visible button').first().click();
  assert.equal(await garou.getAttribute('aria-pressed'),'mixed');
  await reset.click();
  await page.goto(root+'guide/meetups.html?game=ストリートファイター6&game=ウルトラストリートファイターIV');
  assert.deepEqual(await tags.allTextContents(),['スト6 ×','ウル4 ×']);
  assert.equal(await page.locator('li:visible').count(),6);
  await tags.first().click();
  assert.deepEqual(new URL(page.url()).searchParams.getAll('game'),['ウルトラストリートファイターIV']);
  await page.goto(root+'guide/s19.html');
  assert.equal(await page.locator('h1').innerText(),'バイパスレジャーランド藤江本館');
  assert.match(await page.locator('a[href*="youtube.com"]').innerText(),/藤江本館/);
  for(const [id,name] of [['s24','名古屋餓狼会'],['P37-nanakuma','九州サード']]){
    await page.goto(root+'guide/'+id+'.html');
    const related=page.locator('a[href*="youtube.com"]').filter({hasText:name});
    assert.match(await related.innerText(),/関連コミュニティ/);
    assert.equal(await related.getAttribute('target'),'_blank');
  }
  await page.goto(root+'guide/venues.html');
  await page.getByRole('link',{name:'青森 いな@餓狼青森'}).click();
  assert.equal(await page.locator('h1').innerText(),'いな@餓狼青森（コミュニティ）');
  await page.locator('header a[href="../about.html"]').click();
  assert.equal(await page.locator('.about h1').evaluate(el=>getComputedStyle(el).textAlign),'center');
  await page.locator('a[href="guide/venues.html"]').click();
  assert.equal(await page.locator('a[href="s27.html"]').count(),0);
  assert.equal(await page.locator('[data-zoom="関西"] b').innerText(),'8');
  assert.equal(await page.locator('[data-zoom="関東"] b').innerText(),'13');
  assert.equal(await page.locator('.pin[href="s8.html"]').count(),0);
  assert.equal(await page.locator('.near a[href="#map"]').count(),0);
  assert.equal(await page.locator('.pin[href="okinaya.html"]').innerText(),'長野');
  assert.equal(await page.locator('#places a[href="okinaya.html"]').innerText(),'ゲームセンターおきなや');
  const scope=page.locator('.scope');
  const controlsY=(await scope.boundingBox()).y;
  const checkControls=async()=>{
    assert.deepEqual(await scope.locator('button:visible').allTextContents(),['全国','関東','東海','関西']);
    assert.equal((await scope.boundingBox()).y,controlsY);
    assert.equal(await page.evaluate(()=>scrollY),0);
  };
  await page.click('.pin[href="#near-s36"]');
  await checkControls();
  assert.equal(await page.locator('.near:visible .place').count(),4);
  assert.match(await page.locator('.near:visible').innerText(),/RETRO.HK/);
  await page.click('.pin[href="#near-P37-nanakuma"]');
  assert.match(await page.locator('.near:visible').innerText(),/九州サード.*（コミュニティ）/);
  await page.click('.pin[data-zoom="東海"]');
  await checkControls();
  assert.equal(await page.locator('.pin:visible').count(),6);
  assert.equal(await page.locator('#places .place:visible').count(),6);
  assert.match(await page.locator('#places').innerText(),/名古屋餓狼会（コミュニティ）/);
  await page.click('[data-scope="全国"]');
  await page.click('.pin[data-zoom="関東"]');
  await checkControls();
  assert.equal(await page.locator('.pin:visible').count(),11);
  assert.equal(await page.locator('#places .place:visible').count(),14);
  await page.click('.pin[href="#near-s14"]');
  await checkControls();
  assert.equal(await page.locator('.near:visible .place').count(),3);
  await page.click('[data-scope="関西"]');
  await checkControls();
  assert.deepEqual(await page.locator('#places section:visible h2').allTextContents(),['滋賀県','大阪府','兵庫県']);
  assert.equal(await page.locator('.pin:visible').count(),5);
  await page.goBack();
  await page.waitForSelector('.near.selected');
  await page.click('[data-scope="全国"]');
  await page.click('.pin[data-zoom="関西"]');
  await page.click('.pin[href="#near-s31"]');
  assert.equal(await page.locator('.near:visible .place').count(),3);
  assert.equal(await page.locator('.near:visible .place').getByText('三宮アルゴ',{exact:true}).count(),1);
  await page.click('[data-scope="全国"]');
  await page.click('.pin[href="#near-s17"]');
  await checkControls();
  assert.ok(await page.locator('.near:visible').isVisible());
  await page.click('[data-scope="全国"]');
  await page.click('.pin[href="s1.html"]');
  assert.ok(page.url().endsWith('/s1.html'));
  const plain=await browser.newPage({javaScriptEnabled:false});
  await plain.goto(root+'guide/meetups.html');
  assert.equal(await plain.locator('li:visible').count(),total);
  await plain.goto(root+'guide/s7.html');
  assert.equal(await plain.getByText('対戦会を探す').getAttribute('href'),'meetups.html?venue=s7');
  await plain.close();
  await page.goto(root+'guide/s4.html');
  assert.deepEqual(await page.locator('a[href*="youtube.com"]').allTextContents(),
    [1,2,3,4,5].map(n=>'YouTube · BIG-ONE2nd CH'+n));
  await page.goto(root+'guide/s21.html');
  await page.getByText('対戦会を探す').click();
  assert.equal(await page.locator('li:visible').count(),2);
  assert.equal(await page.locator('li[data-venue=s21]:visible').count(),2);
  await page.getByText('すべて解除').click();
  assert.equal(await page.locator('li:visible').count(),total);
  await page.goto(root+'guide/s29.html');
  await page.getByText('動画を探す').click();
  await page.waitForFunction(()=>!document.querySelector('#fetch-status').textContent.includes('読み込み中'));
  assert.equal(await page.locator('[data-group=kohatsu]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=live]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=upcoming]').getAttribute('aria-pressed'),'true');
  await page.goto(root+'guide/eneins.html');
  await page.getByText('動画を探す').click();
  assert.equal(await page.locator('[data-game=eneins]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state][aria-pressed=true]').count(),3);
  await page.goto(root+'about.html');
  await page.getByRole('link',{name:'店舗・対戦会 →'}).click();
  assert.ok(page.url().endsWith('/guide/venues.html'));
  await page.goto(root+'guide/games.html');
  assert.equal(await page.locator('.series-index a').count(),18);
  assert.equal(await page.locator('.series-index a[href*="#"]').count(),0);
  await page.locator('a[href="savior.html"]').click();
  assert.ok(await page.getByRole('heading',{name:'ヴァンパイア ハンター',exact:true}).isVisible());
  await page.goto(root+'guide/third.html');
  await page.getByText('第15回 3rd九州大会').click();
  assert.match(await page.locator('article:target').innerText(),/第15回 3rd九州大会/);
  await page.goto(root+'guide/asuka120.html');
  assert.match(await page.locator('main').innerText(),/過去の開催実績[\s\S]*マックスプラザ/);
  await page.goto(root+'guide/meetups.html');
  assert.doesNotMatch(await page.locator('main').textContent(),/過去の単発|統合表254件|第15回 3rd九州大会/);
  await page.goto(root+'guide/games.html');
  await page.getByRole('link',{name:'パズル',exact:true}).click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('article h2').first().innerText(),'ときめきメモリアル対戦ぱずるだま');
  assert.match(await page.locator('article h2').nth(1).innerText(),/ビッグテトリス/);
  const now=new Date().toISOString();
  const streams=['ビグテト WBC大会','ストリートファイターII'].map((title,i)=>({
    title,id:'puzzle0000'+i,channel_id:'CH-01-000001',status:'archive',starts_at:now,fetched_at:now,
    url:'https://www.youtube.com/watch?v=puzzle0000'+i
  }));
  await page.route('**/streams.json',route=>route.fulfill({json:{
    schema_version:1,generated_at:now,providers:{YouTube:{status:'ok'}},streams,checks:[]
  }}));
  await page.getByText('動画を探す').click();
  await page.getByText('ビグテト WBC大会',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-game=puzzle]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#archive-count').textContent(),'1件');
  const samples=['ワールドヒーローズ2JET','アクセルシティ２ 店内対戦','月華の剣士Ⅱ',
    'あすか120％エクサレント','バーチャファイター3tb','MBAACC'];
  for(const [i,id] of ['worldheroes','axelcity','lastblade','asuka120','virtua','melty'].entries()){
    streams[0].title=samples[i];
    await page.goto(root+'guide/'+id+'.html');
    await page.getByText('動画を探す').click();
    await page.getByText(samples[i],{exact:true}).waitFor();
    assert.equal(await page.locator('.card').count(),1);
    assert.equal(await page.locator('[data-state][aria-pressed=true]').count(),3);
    await page.click('#series-clear');
    assert.equal(await page.locator('.card').count(),2);
  }
  streams[0].channel_id='CH-23-000002';
  streams[1].channel_id='grgrpon3713';
  streams[1].title='261226名古屋 GAMEBOXQ3 3rd配信';
  streams.push({...streams[0],id:'other000001',channel_id:'CH-01-000001',url:'https://www.youtube.com/watch?v=other000001'});
  for(const [id,title] of [['q3local0001','【カプエス2】名古屋BOX.Q3対戦会'],['q3steam0001','Q3告知 カプエス2 Steamランクマ']]){
    streams.push({...streams[0],id,title,channel_id:'q3-sachansan',url:'https://www.youtube.com/watch?v='+id});
  }
  await page.goto(root+'guide/s23.html');
  assert.equal(await page.locator('a[href="https://www.youtube.com/@grgrpon3713"]').getAttribute('target'),'_blank');
  await page.getByText('動画を探す').click();
  await page.getByText(streams[1].title,{exact:true}).waitFor();
  assert.equal(await page.locator('.card').count(),3);
  assert.equal(await page.getByText('【カプエス2】名古屋BOX.Q3対戦会',{exact:true}).count(),1);
  assert.equal(await page.getByText(/Steamランクマ/).count(),0);
  assert.equal(await page.locator('[data-group="CH-23-000002"]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
  await page.close();
};
