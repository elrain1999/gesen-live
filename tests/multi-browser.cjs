const assert = require('node:assert/strict');
module.exports = async function testMulti(browser, base, projectPath, fixture) {
  for (const prefix of ['/', projectPath]) {
    const context = await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
    const page = await context.newPage(), errors = [], requests = [];
    page.setDefaultTimeout(10000);
    await page.clock.install();
    let snapshot = structuredClone(fixture), fail = false;
    page.on('pageerror', error => errors.push(String(error)));
    page.on('request', req => requests.push(req.url()));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.fulfill({status:200,contentType:'text/html',body:''});
      if (url.pathname.endsWith('/streams.json')) return route.fulfill({status:fail ? 500 : 200,json:snapshot});
      return route.continue();
    });
    await page.addInitScript(() => {
      window.testPlayers = [];
      window.YT = {Player: class {
        constructor(frame, options) {
          this.frame = frame; this.options = options; this.muted = true; this.volume = 100;
          window.testPlayers.push(this);
          setTimeout(() => options.events.onReady({target:this}),0);
        }
        setVolume(value) { this.volume=value; }
        mute() { this.muted=true; }
        unMute() { this.muted=false; }
        setOption(module, key, value) { this.caption={module,key,value}; }
        playVideo() { this.playing=true; }
        pauseVideo() { this.playing=false; }
        destroy() { this.destroyed=true; this.frame.remove(); }
      }};
    });
    await page.goto(base+prefix);
    const launch = page.getByRole('button',{name:'Multi Live',exact:true});
    const [popup] = await Promise.all([page.waitForEvent('popup'),launch.click()]);
    await popup.waitForURL('**/multi.html');
    assert.equal(new URL(popup.url()).pathname,prefix+'multi.html');
    await popup.close();
    await page.bringToFront();
    await page.goto(base+prefix+'multi.html');
    await page.waitForFunction(() => document.querySelector('#multi-status').textContent === '');
    const slots = page.locator('.slot');
    assert.equal(await slots.count(),4);
    const rects = await slots.evaluateAll(nodes => nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
    assert.equal(rects[0].y,rects[1].y); assert.equal(rects[2].y,rects[3].y);
    assert.ok(rects[2].y>rects[0].y);
    assert.ok(Math.abs(rects[0].w/rects[0].h-16/9)<.02);
    await slots.nth(0).getByRole('button',{name:'画面1：ライブを選択'}).click();
    assert.equal(await page.locator('.live-option').count(),3);
    assert.match(await page.locator('.live-option').first().innerText(),/北斗/);
    assert.equal(await page.locator('.live-option img').count(),1);
    await page.locator('.live-option').first().click();
    await page.waitForFunction(() => window.testPlayers[0]?.playing);
    assert.match(await slots.nth(0).locator('iframe').getAttribute('src'),/^https:\/\/www.youtube.com\/embed\/aaa00000003\?/);
    assert.match(await slots.nth(0).locator('iframe').getAttribute('src'),/cc_load_policy=0/);
    await slots.nth(1).getByRole('button',{name:'画面2：ライブを選択'}).click();
    await page.locator('.live-option').nth(1).click();
    await page.waitForFunction(() => window.testPlayers[1]?.playing);
    for (let n=0;n<2;n++) await slots.nth(n).getByRole('button',{name:`画面${n+1}のミュート`}).click();
    assert.deepEqual(await page.evaluate(()=>window.testPlayers.map(p=>p.muted)),[false,false]);
    await slots.nth(0).getByRole('slider').fill('35');
    assert.deepEqual(await page.evaluate(()=>window.testPlayers.map(p=>p.volume)),[35,100]);
    assert.deepEqual(await page.evaluate(()=>window.testPlayers.map(p=>p.caption.value)),[{},{}]);
    const toggle = page.getByRole('button',{name:'操作を隠す',exact:true});
    await toggle.click();
    assert.equal(await slots.nth(0).locator('.slot-overlay').isVisible(),false);
    assert.equal(await slots.nth(1).locator('.slot-overlay').isVisible(),false);
    await page.getByRole('button',{name:'操作を表示',exact:true}).click();
    assert.equal(await slots.nth(0).locator('.slot-overlay').isVisible(),true);
    assert.equal(await slots.nth(1).locator('.slot-overlay').isVisible(),true);
    // Refreshing the static snapshot must not recreate a selected player.
    snapshot.streams=[];
    await page.clock.runFor(300000);
    await page.waitForFunction(()=>document.querySelectorAll('.live-option').length===0);
    assert.equal(await slots.locator('iframe').count(),2);
    assert.equal(await page.evaluate(()=>window.testPlayers.length),2);
    await slots.nth(0).getByRole('button',{name:'変更',exact:true}).click();
    assert.match(await page.locator('#picker-empty').innerText(),/ありません/);
    await page.locator('#clear-slot').click();
    assert.equal(await slots.locator('iframe').count(),1);
    assert.equal(await page.evaluate(()=>window.testPlayers[0].destroyed),true);
    // Failed and malformed refreshes retain the current list and players.
    snapshot=structuredClone(fixture);
    await page.clock.runFor(300000);
    await page.waitForFunction(()=>document.querySelectorAll('.live-option').length===3);
    fail=true; await page.clock.runFor(300000);
    await page.waitForFunction(()=>document.querySelector('#multi-status').textContent.includes('読み込めません'));
    assert.equal(await page.locator('.live-option').count(),3);
    fail=false; snapshot={schema_version:1}; await page.clock.runFor(300000);
    assert.equal(await page.locator('.live-option').count(),3);
    // Fourth player is paused when its slot becomes hidden on a phone.
    snapshot=structuredClone(fixture); await page.clock.runFor(300000);
    await slots.nth(3).getByRole('button',{name:'画面4：ライブを選択'}).click();
    await page.locator('.live-option').first().click();
    await page.waitForFunction(()=>window.testPlayers[2]?.playing);
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>!window.testPlayers[2].playing);
    assert.equal(await slots.nth(3).isVisible(),false);
    const phone = await slots.evaluateAll(nodes=>nodes.slice(0,3).map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
    assert.equal(phone[0].x,phone[1].x); assert.ok(phone[2].y>phone[1].y && phone[1].y>phone[0].y);
    assert.ok(Math.abs(phone[0].w/phone[0].h-16/9)<.02);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if (prefix === '/') await page.screenshot({path:'artifacts/multi-mobile.png',fullPage:true});
    await page.setViewportSize({width:320,height:740});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Keyboard selection/escape and safe text rendering.
    await slots.nth(0).getByRole('button',{name:'画面1：ライブを選択'}).focus();
    await page.keyboard.press('Enter'); assert.equal(await page.locator('#picker').isVisible(),true);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('#picker').isVisible(),false);
    assert.equal(await page.locator('#live-options img[src="x"]').count(),0);
    // All three portrait players share a single control outside the embedded region.
    for (const n of [0,2]) {
      await slots.nth(n).getByRole('button',{name:`画面${n+1}：ライブを選択`}).click();
      await page.locator('.live-option').first().click();
    }
    await page.waitForFunction(()=>window.testPlayers.length===5&&window.testPlayers[4].playing);
    const playerState = () => page.evaluate(()=>window.testPlayers.map(p=>({src:p.frame.src,muted:p.muted,volume:p.volume,playing:p.playing,destroyed:!!p.destroyed})));
    const beforeToggle = await playerState();
    const common = page.locator('#controls-toggle');
    assert.equal(await page.locator('.reveal-controls').count(),0);
    assert.equal(await page.getByRole('button',{name:'操作を隠す',exact:true}).count(),1);
    assert.equal(await page.evaluate(()=>document.querySelector('#controls-toggle').getBoundingClientRect().bottom<=document.querySelector('.slot').getBoundingClientRect().top),true);
    for (let n=0;n<3;n++) assert.equal(await slots.nth(n).locator('.slot-overlay').isVisible(),true);
    await common.click();
    assert.equal(await common.innerText(),'操作を表示');assert.equal(await common.getAttribute('aria-expanded'),'false');
    for (let n=0;n<3;n++) assert.equal(await slots.nth(n).locator('.slot-overlay').isVisible(),false);
    await slots.nth(0).dispatchEvent('pointermove');
    await page.clock.runFor(5000);
    assert.equal(await slots.nth(0).locator('.slot-overlay').isVisible(),false);
    assert.deepEqual(await playerState(),beforeToggle);
    await common.click();
    assert.equal(await common.innerText(),'操作を隠す');assert.equal(await common.getAttribute('aria-expanded'),'true');
    for (let n=0;n<3;n++) assert.equal(await slots.nth(n).locator('.slot-overlay').isVisible(),true);
    assert.deepEqual(await playerState(),beforeToggle);
    // Fresh load with no usable data reports an error, never inventing live options.
    fail=true; await page.reload();
    await page.waitForFunction(()=>document.querySelector('#multi-status').textContent.includes('読み込めません'));
    assert.equal(await page.locator('.live-option').count(),0);
    assert.deepEqual(errors,[]);
    assert.equal(requests.some(url=>/googleapis\.com/.test(url)),false);
    await context.close();
  }
  console.log('PASS Multi Live: both paths, layouts, picker, independent players/audio, captions, shared overlay toggle, refresh preservation, errors, keyboard and no Data API requests');
};
