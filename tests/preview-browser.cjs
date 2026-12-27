// Exercise the production preview path even when the checkout has no collected streams.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const {root,production} = require('./helpers.cjs');
module.exports = async function testPreview(browser) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'multi-preview-'));
  let page;
  try {
    for (const name of ['dist','scripts','data']) fs.mkdirSync(path.join(directory,name));
    for (const name of ['index.html','about.html','style.css','model.js','data.js','app.js'])
      fs.copyFileSync(path.join(root,'dist',name),path.join(directory,'dist',name));
    for (const name of ['prepare-https-preview.cjs','export-preview.cjs','audit-snapshot.cjs'])
      fs.copyFileSync(path.join(root,'scripts',name),path.join(directory,'scripts',name));
    const registry = production(), M = require('../dist/model.js');
    const active = M.activeChannels(M.channels(registry));
    const owner = active.find(c=>c.youtube_channel_id);
    const now = new Date().toISOString();
    const snapshot = {schema_version:1,generated_at:now,providers:{YouTube:{status:'ok'}},
      checks:M.youtubeChannels(active).flatMap(c=>['live','upcoming','archive'].map(kind=>({channel_id:c.record_id,kind,status:'ok'}))),
      streams:[{id:'aaa00000001',channel_id:owner.record_id,source_channel_id:owner.youtube_channel_id,
        status:'live',title:'CSP検証用の配信',starts_at:now,fetched_at:now,url:'https://www.youtube.com/watch?v=aaa00000001'}]};
    const at = hours => new Date(Date.parse(now)+hours*3600000).toISOString();
    // The scheduled start is still in the future at +25h. Only freshness can hide it.
    for (const [id,status,starts_at,ends_at] of [
      ['aaa00000002','upcoming',at(48)],
      ['aaa00000003','archive',at(-2),at(-1)],
      ['aaa00000004','archive',at(-29*24),at(-29*24+1)]
    ]) snapshot.streams.push({...snapshot.streams[0],id,status,starts_at,ends_at,url:'https://www.youtube.com/watch?v='+id});
    const twitch=active.find(c=>c.twitch_login==='kouhatsu');
    snapshot.streams.push({id:'123456789012',channel_id:twitch.record_id,source_channel_id:twitch.twitch_user_id,
      status:'live',title:'Twitch KOF98',starts_at:now,fetched_at:now,url:twitch.channel_url,
      thumbnail_url:'https://static-cdn.jtvnw.net/previews-ttv/live_user_kouhatsu-480x270.jpg'});
    fs.writeFileSync(path.join(directory,'data/channels.public.json'),JSON.stringify(registry));
    // HTTPS preparation intentionally requires records. Exercise a valid empty
    // snapshot through the portable exporter without weakening that guard.
    const input = path.join(directory,'dist/streams.json');
    fs.writeFileSync(input,JSON.stringify({...snapshot,streams:[]}));
    execFileSync(process.execPath,['scripts/export-preview.cjs'],{cwd:directory,stdio:'pipe'});
    const emptyHTML = fs.readFileSync(path.join(directory,'artifacts/youtube-preview.html'),'utf8');
    fs.writeFileSync(input,JSON.stringify(snapshot));
    execFileSync(process.execPath,['scripts/prepare-https-preview.cjs'],{cwd:directory,stdio:'pipe'});
    const emptyURL = 'https://preview.invalid/empty';
    const httpsURL = 'https://preview.invalid/';
    const fileURL = pathToFileURL(path.join(directory,'artifacts/youtube-preview.html')).href;
    for (const url of [httpsURL,fileURL,emptyURL]) {
      // Playwright clocks are context-wide. Never reuse a context after checkExpiry.
      page = await browser.newPage();
      const expected = url===emptyURL ? [] : snapshot.streams;
      const violations = [], requests = [];
      await page.route('**/*',route=>{
        const target = route.request().url();
        if (target===fileURL) return route.continue();
        if (target===emptyURL) return route.fulfill({contentType:'text/html',body:emptyHTML});
        if (target===httpsURL) return route.fulfill({contentType:'text/html',path:path.join(directory,'artifacts/https-preview/index.html')});
        return route.abort();
      });
      page.setDefaultTimeout(10000);
      await page.exposeFunction('recordPreviewPolicy',value=>violations.push(value));
      await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>window.recordPreviewPolicy(e.violatedDirective)));
      page.on('request',request=>{if(/streams\.json|googleapis\.com/.test(request.url()))requests.push(request.url());});
      try { await page.goto(url,{waitUntil:'domcontentloaded'}); }
      catch (error) {
        // Managed local Chromium blocks file: URLs. GitHub CI must test them.
        if (!process.env.CI && url === fileURL && String(error).includes('ERR_BLOCKED_BY_ADMINISTRATOR')) {
          console.log('SKIP local file preview: managed browser policy blocks file: URLs (required in CI)');
          await page.close(); continue;
        }
        throw error;
      }
      if (!expected.length) assert.equal(await page.locator('#fetch-status').textContent(),'');
      await checkResults(page,expected);
      assert.deepEqual(violations,[]);
      assert.equal(await page.getByRole('button',{name:'Multi Live',exact:true}).isVisible(),false);
      await page.click('#about-link');
      await page.locator('#offline-about:visible').waitFor();
      await page.locator('.back').click();
      await page.locator('#offline-about').waitFor({state:'hidden'});
      await page.click('#sort');
      await page.click('[data-sort=time]');
      await checkResults(page,expected);
      if (expected.length) await checkExpiry(page,snapshot);
      assert.deepEqual(requests,[]);
      assert.deepEqual(violations,[]);
      await page.close();
    }
    console.log('PASS preview regression: empty and populated fixtures, production exporter, HTTPS CSP and portable file preview, no external requests');
  } finally {
    if (page && !page.isClosed()) await page.close();
    fs.rmSync(directory,{recursive:true,force:true});
  }
};

// Use the same checks for collected previews and the always-run fixture.
// Compute expected IDs independently of the production freshness predicate.
async function checkExpiry(page,snapshot) {
  const day = 86400000;
  const after25h = Date.parse(snapshot.generated_at)+25*3600000;
  const archives = snapshot.streams.filter(row=>row.status==='archive');
  const expected = archives.filter(row=>after25h-Date.parse(row.starts_at)<=30*day);
  async function renderAt(time) {
    await page.clock.setFixedTime(new Date(time));
    await page.click('#sort');
    await page.click('[data-sort][aria-pressed=true]');
  }
  await renderAt(after25h);
  assert.equal(await page.locator('.card.live').count(),0);
  assert.equal(await page.locator('.card.upcoming').count(),0);
  const ids = await page.locator('.card.archive').evaluateAll(cards=>cards.map(card=>card.dataset.video));
  assert.deepEqual(ids.sort(),expected.map(row=>row.id).sort());
  if (expected.length) {
    const lastStart = Math.max(...expected.map(row=>Date.parse(row.starts_at)));
    await renderAt(lastStart+30*day);
    assert.equal(await page.locator('.card.archive').count(),expected.filter(row=>Date.parse(row.starts_at)===lastStart).length);
    await renderAt(lastStart+30*day+1);
  }
  assert.equal(await page.locator('.card.archive').count(),0);
  assert.equal(await page.locator('.card').count(),0);
}
module.exports.checkExpiry = checkExpiry;

async function checkResults(page,expected) {
  const empty = page.locator('#empty-results');
  const cards = page.locator('.card');
  if (!expected.length) {
    await empty.waitFor({state:'visible'});
    assert.equal(await cards.count(),0);
    const notice = await page.locator('#fetch-status').textContent();
    assert.equal(await empty.textContent(),notice ? '現在の配信件数は未確認です。' : '条件に該当する配信情報がありません。');
    return;
  }
  await cards.first().waitFor({state:'visible'});
  assert.equal(await empty.isVisible(),false);
  const ids = await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.video));
  assert.deepEqual(ids.sort(),expected.map(row=>row.id).sort());
  assert.equal(await page.locator('.card:visible').count(),expected.length);
}
module.exports.checkResults = checkResults;
