const fs=require('node:fs');
const path=require('node:path');
const M=require('../dist/model.js');
const {atomicWrite}=require('./update.cjs');
const {collect}=require('./providers/twitch.cjs');
const {audit}=require('./audit-snapshot.cjs');

async function run({dir=process.env.RETRO_RING_DATA_DIR||'data',env=process.env,fetcher}={}) {
  const registry=require('../data/channels.public.json');
  const channels=M.activeChannels(M.channels(registry)).filter(c=>c.platform==='Twitch');
  const file=path.join(dir,'streams.json'),cache=path.join(dir,'fetch-state.json');
  const snapshot=JSON.parse(fs.readFileSync(file,'utf8'));
  const state=JSON.parse(fs.readFileSync(cache,'utf8'));
  const batch=await collect(channels,{clientId:env.TWITCH_CLIENT_ID,clientSecret:env.TWITCH_CLIENT_SECRET,
    state:state.Twitch,now:snapshot.generated_at,fetcher});
  const ids=new Set(channels.map(c=>c.record_id));
  const withoutTwitch=rows=>rows.filter(row=>!ids.has(row.channel_id));
  // snapshot.checks drives YouTube cache reuse. Twitch errors must not trigger another search.
  const candidate={...snapshot,providers:{...snapshot.providers,Twitch:batch.provider},
    streams:[...withoutTwitch(snapshot.streams),...batch.streams]};
  atomicWrite(cache,{...state,Twitch:batch.state});
  // Never replace a usable YouTube snapshot with an unaudited combined result.
  if(!audit(candidate,registry,{requireOwnership:true}).passed) throw Error('invalid snapshot');
  atomicWrite(file,candidate);
  console.log(JSON.stringify({Twitch:batch.provider.status,category:batch.category,
    channels:channels.length,live:batch.streams.length,requests:batch.telemetry}));
  return candidate;
}
if(require.main===module)run().catch(()=>{
  console.error('Twitch update failed; existing YouTube snapshot retained.');
});
module.exports={run};
