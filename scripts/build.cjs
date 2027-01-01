const fs = require('node:fs');
const crypto = require('node:crypto');
const model = require('../dist/model.js');

const input = fs.readFileSync('data/channels.public.json');
const source = JSON.parse(input);
const registryHash = '990983d1d0263c0bf8400d932902060bd1636ad5fa657f1a6bae5a81727cfffb';
if (crypto.createHash('sha256').update(input).digest('hex') !== registryHash) throw Error('Public registry changed: review required');
const channels = model.channels(source);
const active = model.activeChannels(channels);
if (source.channels.length !== 89 || channels.length !== 88 || active.length !== 84) throw Error('Platform count mismatch');
const twitch = active.filter(c=>c.platform==='Twitch');
if (twitch.length!==9 || new Set(twitch.map(c=>c.twitch_user_id)).size!==9 ||
    twitch.some(c=>c.channel_url!=='https://www.twitch.tv/'+c.twitch_login)) throw Error('Invalid Twitch registry');
const fixedIds = active.map(c => c.youtube_channel_id).filter(Boolean);
if (new Set(fixedIds).size !== fixedIds.length) throw Error('Duplicate YouTube channel ID');

const fields = (record, keys) => Object.fromEntries(keys.filter(key => record[key] !== undefined).map(key => [key, record[key]]));
const channelKeys = ['record_id','status','platform','display_name','channel_name','channel_url','youtube_handle','youtube_channel_id','twitch_user_id','twitch_login'];
const output = {schema_version:1,channels:active.map(c=>fields(c,channelKeys))};
fs.writeFileSync('dist/data.js','// Generated from the production registry. Do not edit.\nwindow.CHANNEL_DATA = '+JSON.stringify(output)+';\n');

const sourceSnapshot = JSON.parse(fs.readFileSync(process.env.RETRO_RING_SNAPSHOT||'data/streams.json','utf8'));
const activeIds = new Set(active.map(c=>c.record_id));
const streamKeys = ['id','channel_id','source_channel_id','status','title','starts_at','ends_at','url','thumbnail_url','fetched_at','kind','concurrent_viewers','broadcaster_name'];
const snapshot = {
  schema_version:sourceSnapshot.schema_version,
  generated_at:sourceSnapshot.generated_at,
  last_success_at:sourceSnapshot.last_success_at,
  providers:{YouTube:{status:sourceSnapshot.providers?.YouTube?.status||'not_configured'},Twitch:{status:sourceSnapshot.providers?.Twitch?.status||'not_configured'}},
  checks:(sourceSnapshot.checks||[]).filter(c=>activeIds.has(c?.channel_id)).map(c=>fields(c,['channel_id','kind','status'])),
  resolutions:(sourceSnapshot.resolutions||[]).filter(r=>r.status==='verified'&&activeIds.has(r.channel_id))
    .map(r=>fields(r,['channel_id','handle','status','youtube_channel_id','verified_at'])),
  streams:model.streams(sourceSnapshot,active).map(s=>fields(s,streamKeys))
};
fs.writeFileSync('dist/streams.json',JSON.stringify(snapshot,null,2)+'\n');
console.log(`Built: ${active.length} active channels (${source.channels.length} registry records preserved); Twitch live only; ${snapshot.streams.length} real stream records`);
require('./guide.cjs').build(active);
