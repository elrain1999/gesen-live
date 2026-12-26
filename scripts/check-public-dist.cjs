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
  if (forbidden(contents)) {
    throw Error('Public asset scan failed in ' + name);
  }
}
