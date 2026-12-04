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
  let context;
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
      checks:active.flatMap(c=>['live','upcoming','archive'].map(kind=>({channel_id:c.record_id,kind,status:'ok'}))),
      streams:[{id:'aaa00000001',channel_id:owner.record_id,source_channel_id:owner.youtube_channel_id,
        status:'live',title:'CSP検証用の配信',starts_at:now,fetched_at:now,url:'https://www.youtube.com/watch?v=aaa00000001'}]};
    fs.writeFileSync(path.join(directory,'data/channels.public.json'),JSON.stringify(registry));
    fs.writeFileSync(path.join(directory,'dist/streams.json'),JSON.stringify(snapshot));
    execFileSync(process.execPath,['scripts/prepare-https-preview.cjs'],{cwd:directory,stdio:'pipe'});
    context = await browser.newContext();
    const httpsURL = 'https://preview.invalid/';
    const fileURL = pathToFileURL(path.join(directory,'artifacts/youtube-preview.html')).href;
    await context.route('**/*',route=>route.request().url()===fileURL ? route.continue() : route.request().url()===httpsURL
      ? route.fulfill({contentType:'text/html',path:path.join(directory,'artifacts/https-preview/index.html')})
      : route.abort());
    for (const url of [httpsURL,fileURL]) {
      const page = await context.newPage(), violations = [], requests = [];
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
      await page.waitForSelector('.card');
      assert.equal(await page.locator('.card').count(),1);
      assert.deepEqual(violations,[]);
      assert.equal(await page.getByRole('button',{name:'Multi Live',exact:true}).isVisible(),false);
      await page.click('#about-link');
      await page.locator('#offline-about:visible').waitFor();
      await page.locator('.back').click();
      await page.locator('#offline-about').waitFor({state:'hidden'});
      await page.selectOption('#sort','time');
      assert.equal(await page.locator('.card').count(),1);
      assert.deepEqual(requests,[]);
      assert.deepEqual(violations,[]);
      await page.close();
    }
    console.log('PASS preview regression: nonempty fixture, production exporter, HTTPS CSP and portable file preview, no external requests');
  } finally {
    if (context) await context.close();
    fs.rmSync(directory,{recursive:true,force:true});
  }
};
