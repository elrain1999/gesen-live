// Offline reconciliation. No provider, API key, cache state or live writes.
const fs = require('node:fs');
const path = require('node:path');
const M = require('../dist/model.js');
const day = 86400000;
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));

function owners(registry,snapshot) {
  const channels = M.youtubeChannels(M.channels(registry));
  const verified = new Map((snapshot.resolutions || []).filter(r=>r.status==='verified' &&
    Date.parse(r.verified_at)<=Date.parse(snapshot.generated_at)+300000).map(r=>[r.channel_id,r]));
  return new Map(channels.map(c=>{
    const r=verified.get(c.record_id);
    return [c.record_id,c.youtube_channel_id || (r && r.handle===c.youtube_handle && r.youtube_channel_id)];
  }));
}

function invalid(row,ids,generated) {
  if (typeof row.id!=='string' || !/^[\w-]{11}$/.test(row.id) || row.url!=='https://www.youtube.com/watch?v='+row.id) return 'video_id_or_url';
  if (!/^UC[\w-]{22}$/.test(row.source_channel_id || '') || ids.get(row.channel_id)!==row.source_channel_id) return 'owner';
  if (typeof row.title!=='string' || !row.title.trim()) return 'title';
  if (row.thumbnail_url && !M.safeUrl(row.thumbnail_url,'YouTube',true)) return 'thumbnail';
  const start=Date.parse(row.starts_at),end=Date.parse(row.ends_at),fetched=Date.parse(row.fetched_at);
  if (![start,fetched,generated].every(Number.isFinite) || fetched>generated+300000) return 'timestamps';
  if (row.status==='live' && start>fetched+300000) return 'timestamps';
  if (row.status==='archive') {
    if (!Number.isFinite(end) || end<start || end>fetched+300000) return 'archive_end';
  } else if (!['live','upcoming'].includes(row.status) || row.ends_at || (row.status==='live' && start>fetched+300000)) return 'state';
}

function reconcile(current,history,registry) {
  const now=Date.parse(current.generated_at),ids=owners(registry,current);
  const twitch=new Set(registry.channels.filter(c=>c.platform==='Twitch').map(c=>c.record_id));
  const videos=new Map();
  let inputs=0,observations=0;
  for (const [source,snapshot] of history) {
    const stamp=Date.parse(snapshot.generated_at);
    if (!Number.isFinite(stamp) || stamp>now || stamp<now-30*day) throw Error('Outside history window: '+source);
    inputs++;
    for (const row of snapshot.streams) {
      if (twitch.has(row.channel_id)) continue;
      observations++;
      const item=videos.get(row.id) || {states:new Set(),first:stamp,last:-Infinity};
      item.first=Math.min(item.first,stamp);
      item.states.add(row.status);
      if (item.row && (item.row.source_channel_id!==row.source_channel_id || item.row.channel_id!==row.channel_id)) item.error='conflicting_owners';
      if (stamp>item.last || (stamp===item.last && source<item.source)) {
        Object.assign(item,{row,last:stamp,source});
      }
      videos.set(row.id,item);
    }
  }
  const present=new Map(current.streams.filter(row=>!twitch.has(row.channel_id)).map(row=>[row.id,row]));
  const groups={A:[],B:[],C:[],D:[],E:[]};
  for (const [id,item] of [...videos].sort(([a],[b])=>a.localeCompare(b,'en'))) {
    const existing=present.get(id);
    const row=existing || item.row;
    const error=item.error || (existing && (existing.source_channel_id!==item.row.source_channel_id || existing.channel_id!==item.row.channel_id) ? 'conflicting_owners' :
      invalid(row,ids,existing ? now : item.last));
    const category=error ? 'E' : Date.parse(row.starts_at)<now-30*day ? 'D' :
      row.status!=='archive' ? 'C' : existing ? 'A' : 'B';
    groups[category].push({row,source:item.source,first_seen:new Date(item.first).toISOString(),
      last_seen:new Date(item.last).toISOString(),states:[...item.states].sort(),error});
  }
  return {as_of:current.generated_at,inputs,observations,unique:videos.size,groups};
}

// Apply only to an already merged snapshot. A fresh observation or confirmed
// removal always wins. Never enqueue a recovered ID for discovery.
function restore(snapshot,batch,registry,verified=[],suppressed=[]) {
  const now=Date.parse(snapshot.generated_at);
  if (!(now>=Date.parse(batch.as_of))) throw Error('Recovery requires a current snapshot');
  const ids=owners(registry,snapshot);
  const skip=new Set(snapshot.streams.map(row=>row.id));
  const tombstones=new Set(suppressed);
  const blocked=new Set(verified.map(row=>row.id));
  const additions=[];
  for (const {row,last_seen} of batch.archives) {
    if (tombstones.has(row.id)) continue;
    if (blocked.has(row.id)) { tombstones.add(row.id); continue; }
    if (skip.has(row.id)) continue;
    if (row.status!=='archive' || !(Date.parse(last_seen)<=Date.parse(batch.as_of)) ||
        invalid(row,ids,Date.parse(last_seen)) || now-Date.parse(row.starts_at)>30*day) continue;
    // Older cache exports contain only broadcast metadata. Use the standard
    // static thumbnail URL for validated IDs, without contacting the Data API.
    additions.push({...row,kind:'broadcast',
      thumbnail_url:row.thumbnail_url || 'https://i.ytimg.com/vi/'+row.id+'/mqdefault.jpg'});
    skip.add(row.id);
  }
  return {streams:[...snapshot.streams,...additions],suppressed:[...tombstones]};
}

if (require.main===module) {
  const [currentFile,directory,out]=process.argv.slice(2);
  const current=read(currentFile),registry=read('data/channels.public.json');
  function* history() {
    for (const name of fs.readdirSync(directory).sort()) {
      if (name.endsWith('.json')) yield [name,read(path.join(directory,name))];
    }
  }
  const report=reconcile(current,history(),registry);
  const batch={as_of:report.as_of,archives:report.groups.B};
  const restored=restore(current,batch,registry);
  fs.mkdirSync(out,{recursive:true});
  for (const [name,value] of Object.entries({report,batch,restored:{...current,streams:restored.streams}}))
    fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  console.log({inputs:report.inputs,unique:report.unique,counts:Object.fromEntries(Object.entries(report.groups).map(([k,v])=>[k,v.length])),added:restored.streams.length-current.streams.length});
}
module.exports={reconcile,restore};
