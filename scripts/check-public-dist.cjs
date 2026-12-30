const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const files = ['guide.json','llms.txt','guide.css','meetups.js','sitemap.xml','robots.txt','about.html', 'analytics-config.js', 'analytics.js', 'app.js', 'data.js', 'index.html', 'model.js', 'multi.html', 'multi.css', 'multi.js', 'streams.json', 'style.css'];
const bannerPaths = fs.readFileSync('dist/index.html', 'utf8').match(/id="top-banner"[^>]+data-sources="([^"]*)"/)[1].split(/\s+/).filter(Boolean);
assert.deepEqual(fs.readdirSync('dist').sort(), bannerPaths.length ? [...files, 'guide', 'banners'].sort() : [...files,'guide'].sort());
if (bannerPaths.length) {
  assert(fs.lstatSync('dist/banners').isDirectory());
  const bannerFiles = bannerPaths.map(source => {
    assert.match(source, /^banners\/[a-z0-9-]+\.webp$/);
    return path.basename(source);
  });
  assert.deepEqual(fs.readdirSync('dist/banners').sort(), bannerFiles.sort());
  for (const source of bannerPaths) {
    const filename = path.join('dist', source);
    assert(fs.lstatSync(filename).isFile());
    const image = fs.readFileSync(filename);
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
  }
}
const {pages} = require("./guide.cjs");
assert(fs.lstatSync("dist/guide").isDirectory());
assert.deepEqual(fs.readdirSync("dist/guide").sort(), [...pages].sort());
files.push(...pages.map(name=>"guide/"+name));
const forbidden = require('./public-content.cjs');
for (const name of files) {
  const file = path.join('dist', name);
  assert(fs.lstatSync(file).isFile());
  const contents = fs.readFileSync(file, 'utf8');
  if (name.endsWith('.html')) {
    const site = new URL('https://elrain1999.github.io/gesen-live/');
    for (const [tag, href] of contents.matchAll(/<a\b[^>]*\shref="([^"]+)"[^>]*>/gi)) {
      if (new URL(href, site).origin === site.origin) {
        assert(!tag.includes('target="_blank"'), name + ': ' + tag);
      } else {
        assert(tag.includes('target="_blank"') && tag.includes('rel="noopener noreferrer"'), name + ': ' + tag);
      }
    }
  }
  if (forbidden(contents)) {
    throw Error('Public asset scan failed in ' + name);
  }
}

// Crawlers should see the same records without loading scripts or following filters.
const guide = JSON.parse(fs.readFileSync('dist/guide.json','utf8'));
const sitemap = fs.readFileSync('dist/sitemap.xml','utf8');
const readPage = file => fs.readFileSync(path.join('dist/guide',file),'utf8');
for (const file of pages) {
  const html = readPage(file);
  const canonical = html.match(/rel="canonical" href="([^"]+)"/)[1];
  assert(canonical.endsWith('/guide/'+file) && sitemap.includes('<loc>'+canonical+'</loc>'));
  assert(html.includes('href="../guide.json"'));
  for (const [,target] of html.matchAll(/href="([\w-]+\.html)"/g))
    assert(pages.includes(target),file+' links to '+target);
}
const rowCount = html => (html.match(/<li data-day=/g)||[]).length;
assert.equal(rowCount(readPage('meetups.html')),guide.meetups.length);
assert.equal((readPage('tournaments.html').match(/<article\b/g)||[]).length,guide.tournaments.length);
for (const venue of guide.venues) {
  const html=readPage(venue.id+'.html');
  assert.equal(rowCount(html),0);
  assert.equal(html.includes('href="meetups.html?venue='+venue.id+'">対戦会を探す</a>'),
    guide.meetups.some(e=>e.venueId===venue.id),venue.id);
  assert(readPage('venues.html').includes('href="'+venue.id+'.html"'));
}

const llms=fs.readFileSync('dist/llms.txt','utf8');
assert(llms.includes('24時間以内') && llms.includes('無断転載') && llms.includes('https://x.com/'));
assert(llms.includes('/streams.json') && llms.includes('任意') && llms.includes('optional'));
assert.equal((sitemap.match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)||[]).length,pages.length+2);
const {integrated,duplicate,outOfScope,pending,additional}=guide.coverage;
assert.equal(integrated-duplicate-outOfScope-pending+additional,guide.meetups.length);
assert(guide.meetups.every(e=>!e.date && e.cycle!=='単発'));
assert(guide.pastEvents.every(e=>e.date && e.cycle==='単発'));
assert.equal(new Set(guide.gameWorks.map(w=>w.title)).size,guide.gameWorks.length);
for(const work of guide.gameWorks){
  const {pathname,hash}=new URL(work.url);
  assert(readPage(path.basename(pathname)).includes('id="'+hash.slice(1)+'"'));
}
