const assert = require('node:assert/strict');
module.exports = async (browser,root) => {
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const name of ['venues','games','tournaments','s29','eneins','meetups']){
    await page.goto(root+'guide/'+name+'.html');
    assert.ok(await page.locator('h1').isVisible());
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
  await page.goto(root+'guide/venues.html');
  await page.click('[data-scope="関西"]');
  assert.deepEqual(await page.locator('#places section:visible h2').allTextContents(),['大阪府','兵庫県']);
  await page.click('.pin[href="#near-s4"]');
  assert.ok(await page.locator('.near:target').isVisible());
  await page.click('.pin[href="s1.html"]');
  assert.ok(page.url().endsWith('/s1.html'));
  const plain=await browser.newPage({javaScriptEnabled:false});
  await plain.goto(root+'guide/meetups.html');
  assert.equal(await plain.locator('li:visible').count(),total);
  await plain.goto(root+'guide/s7.html');
  assert.equal(await plain.locator('.schedule h3').first().innerText(),'月曜日');
  await plain.close();
  await page.goto(root+'guide/s29.html');
  await page.locator('a[href*="state=archive"]').click();
  await page.waitForFunction(()=>!document.querySelector('#fetch-status').textContent.includes('読み込み中'));
  assert.equal(await page.locator('[data-group=kohatsu]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=live]').getAttribute('aria-pressed'),'false');
  await page.goto(root+'guide/eneins.html');
  await page.locator('a[href*="state=live"]').click();
  assert.equal(await page.locator('[data-game=eneins]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-state=archive]').getAttribute('aria-pressed'),'false');
  assert.deepEqual(errors,[]);
  await page.close();
};
