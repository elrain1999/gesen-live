const assert = require('node:assert/strict');
module.exports = async (browser,root) => {
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const name of ['venues','games','tournaments','s29','eneins','meetups']){
    await page.goto(root+'guide/'+name+'.html');
    assert.ok(await page.locator('h1').isVisible());
    assert.equal(await page.locator('a[href="../guide.json"],a[href="../sitemap.xml"]').count(),0);
    if(name==='s29'||name==='meetups'){
      const notice=await page.locator('.meetup-notice').innerText();
      assert.match(notice,/配信記録から推定/);
      assert.match(notice,/配信を行っていない店舗の対戦会情報は把握していません/);
      assert.doesNotMatch(await page.locator('main').innerText(),/周期推定|継続未確認|調査時営業中/);
      const rows=page.locator('li[data-day]');
      assert.equal(await rows.locator('small a').count(),name==='meetups'?await rows.count():0);
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
  }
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
  const reset=page.getByText('すべて解除');
  await reset.click();
  assert.equal(await page.locator('li:visible').count(),total);
  await page.click('[aria-controls=options-game]');
  const garou=page.locator('.branch > button[aria-pressed]').filter({hasText:'餓狼伝説シリーズ'});
  await garou.click();
  assert.equal(await page.locator('li:visible').count(),await page.locator('li[data-series="餓狼伝説シリーズ"]').count());
  await page.getByRole('button',{name:'餓狼伝説シリーズの作品一覧'}).click();
  await page.locator('.tree:visible button').first().click();
  assert.equal(await garou.getAttribute('aria-pressed'),'mixed');
  await reset.click();
  for(const [id,name] of [['s24','名古屋餓狼会'],['P37-nanakuma','九州サード']]){
    await page.goto(root+'guide/'+id+'.html');
    const related=page.locator('a[href*="youtube.com"]').filter({hasText:name});
    assert.match(await related.innerText(),/関連コミュニティ/);
    assert.equal(await related.getAttribute('target'),'_blank');
  }
  await page.goto(root+'guide/venues.html');
  assert.equal(await page.locator('a[href="s27.html"]').count(),0);
  assert.equal(await page.locator('[data-zoom="関西"] b').innerText(),'7');
  assert.equal(await page.locator('[data-zoom="関東"] b').innerText(),'13');
  assert.equal(await page.locator('.pin[href="s8.html"]').count(),0);
  const scope=page.locator('.scope');
  const controlsY=(await scope.boundingBox()).y;
  const checkControls=async()=>{
    assert.equal(await scope.locator('button:visible').count(),5);
    assert.equal((await scope.boundingBox()).y,controlsY);
    assert.equal(await page.evaluate(()=>scrollY),0);
  };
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
  assert.equal(await page.locator('.near:visible .place').count(),2);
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
  assert.equal(await plain.locator('.schedule h3').first().innerText(),'月曜日');
  await plain.close();
  await page.goto(root+'guide/s29.html');
  await page.getByText('このチャンネルの配信').click();
  await page.waitForFunction(()=>!document.querySelector('#fetch-status').textContent.includes('読み込み中'));
  assert.equal(await page.locator('[data-group=kohatsu]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=live]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=upcoming]').getAttribute('aria-pressed'),'true');
  await page.goto(root+'guide/eneins.html');
  await page.locator('a[href*="state=live"]').click();
  assert.equal(await page.locator('[data-game=eneins]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=archive]').getAttribute('aria-pressed'),'false');
  await page.goto(root+'about.html');
  await page.getByRole('link',{name:'店舗・対戦会 →'}).click();
  assert.ok(page.url().endsWith('/guide/venues.html'));
  await page.goto(root+'guide/games.html');
  assert.equal(await page.locator('.game-section a[href^="fatalfury.html#"]').filter({hasText:'餓狼伝説SPECIAL'}).count(),1);
  await page.getByRole('link',{name:'ヴァンパイア ハンター',exact:true}).click();
  assert.equal(await page.locator('article:target h2').innerText(),'ヴァンパイア ハンター');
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
  await page.locator('a[href*="state=archive"]').click();
  await page.getByText('ビグテト WBC大会',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-game=puzzle]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#archive-count').textContent(),'1件');
  assert.deepEqual(errors,[]);
  await page.close();
};
