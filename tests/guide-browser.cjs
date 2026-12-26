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
  for(const [key,value] of Object.entries({day:'水',area:'大阪府',venue:'KO-HATSU（コーハツ）',game:'エヌアイン完全世界 Anastasis'}))
    await page.selectOption('[name='+key+']',{label:value});
  assert.equal(await page.locator('li:visible').count(),1);
  await page.click('[type=reset]');
  assert.equal(await page.locator('li:visible').count(),total);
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
