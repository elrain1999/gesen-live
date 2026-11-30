const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const Y=require('../scripts/providers/youtube.cjs');
const registry=JSON.parse(readFileSync('data/channels.public.json'));
const all=registry.channels.filter(c=>c.platform==='YouTube'&&c.status==='approved_candidate').map((c,i)=>({...c,youtube_channel_id:c.youtube_channel_id||'UC'+String(i).padStart(22,'0')}));
const small=all.slice(0,3);
const reply=(data,status=200)=>({ok:status===200,status,headers:{get:()=>null},json:async()=>data});
const uploaded=channels=>Object.fromEntries(channels.map(c=>[c.youtube_channel_id,{playlist:c.record_id}]));
const skipLive=(channels,now)=>({day:Y.quotaDay(now),searched:channels.map(c=>c.record_id+':live')});
async function collect({now,state={},channels=small,status=200,known,allowance=2}={}){
 let time=Date.parse(now);const calls=[],waits=[];
 const result=await Y.collect(channels,{key:'fixture',now,previous:known?[{id:'abcDEFgh123',channel_id:channels[0].record_id,status:'upcoming',title:'KOF98',url:'https://www.youtube.com/watch?v=abcDEFgh123',starts_at:now,fetched_at:now}]:[],
  state:{uploads:uploaded(channels),...state},searchAllowance:allowance,clock:()=>time,pause:async n=>{waits.push(n);time+=n;},fetcher:async url=>{
   const u=new URL(url),resource=u.pathname.split('/').pop();calls.push({resource,kind:u.searchParams.get('eventType'),channel:u.searchParams.get('channelId'),at:time});
   if(resource==='search')return status===200?reply({items:[]}):reply({error:{errors:[{reason:'rateLimitExceeded'}]}},status);
   if(resource==='videos'&&known)return reply({items:[{id:'abcDEFgh123',snippet:{channelId:channels[0].youtube_channel_id,title:'KOF98',liveBroadcastContent:known==='live'?'live':'none'},status:{privacyStatus:'public'},liveStreamingDetails:{actualStartTime:new Date(Date.parse(now)-3600000).toISOString(),...(known==='archive'?{actualEndTime:now}:{concurrentViewers:'123'})}}]});
   return reply({items:[]});
  }});
 return {result,calls,waits};
}

test('upcoming discovery follows JST even hours in the first 15-minute update window',async()=>{
 for(const [now,expected] of [['2026-12-01T02:10:00+09:00',1],['2026-12-01T03:10:00+09:00',0],
  ['2026-12-01T02:15:00+09:00',0],['2026-12-01T18:04:00+09:00',1],['2026-12-01T18:07:00+09:00',1],
  ['2026-12-01T18:19:00+09:00',0],['2026-12-01T00:10:00+09:00',1],['2026-11-30T23:49:00+09:00',0]]){
  const r=await collect({now,state:skipLive(small,now)});
  assert.equal(r.calls.filter(c=>c.kind==='upcoming').length,expected,now);
 }
});
test('only one upcoming query is admitted per window across repeated collections; a later window rotates channels',async()=>{
 const now='2026-11-30T20:04:00+09:00';
 const first=await collect({now,state:skipLive(small,now)});
 assert.equal(first.calls.filter(c=>c.kind==='upcoming').length,1);
 const second=await collect({now:'2026-11-30T20:11:00+09:00',state:first.result.state});
 assert.equal(second.calls.filter(c=>c.resource==='search').length,0);
 const later=await collect({now:'2026-11-30T22:04:00+09:00',state:second.result.state});
 assert.equal(later.calls.filter(c=>c.kind==='upcoming').length,1);
 assert.notEqual(later.calls.find(c=>c.kind==='upcoming').channel,first.calls.find(c=>c.kind==='upcoming').channel);
 const midnight=await collect({now:'2026-12-01T00:10:00+09:00',state:later.result.state});
 assert.equal(midnight.calls.filter(c=>c.kind==='upcoming').length,1);
 assert.equal(midnight.result.state.last_upcoming_search_slot,'2026-12-01T00');
});
test('live searches keep their existing priority and full run budget even inside an upcoming window',async()=>{
 for(const now of ['2026-11-30T20:04:00+09:00','2026-11-30T21:04:00+09:00']){
  const r=await collect({now});
  assert.equal(r.calls.filter(c=>c.kind==='live').length,2);
  assert.equal(r.calls.filter(c=>c.kind==='upcoming').length,0);
  assert.equal(r.result.state.last_upcoming_search_slot,undefined);
 }
});
test('known schedules still transition to live and archive, with viewer updates, outside discovery windows',async()=>{
 const now='2026-12-01T03:10:00+09:00';
 for(const known of ['live','archive']){
  const r=await collect({now,known,state:skipLive(small,now)});
  assert.equal(r.calls.filter(c=>c.resource==='search').length,0);
  assert.ok(r.calls.some(c=>c.resource==='videos'));assert.equal(r.calls.filter(c=>c.resource==='playlistItems').length,small.length);
  assert.equal(r.result.streams[0].status,known);
  if(known==='live')assert.equal(r.result.streams[0].concurrent_viewers,123);
 }
});
test('429 retries keep 60-second spacing and the 80-attempt ceiling; failure does not reopen the same window',async()=>{
 const now='2026-11-30T20:04:00+09:00';
 const first=await collect({now,state:skipLive(small,now),status:429});
 const searches=first.calls.filter(c=>c.resource==='search');
 assert.equal(searches.length,2);assert.ok(searches[1].at-searches[0].at>=60000);
 assert.equal(first.result.telemetry.endpoints.search.retries,1);
 const repeat=await collect({now:'2026-11-30T20:11:00+09:00',state:first.result.state,status:429});
 assert.equal(repeat.calls.filter(c=>c.resource==='search').length,0);
 const near=await collect({now,state:{...skipLive(small,now),search_used:79},status:429});
 assert.equal(near.calls.filter(c=>c.resource==='search').length,1);assert.equal(near.result.state.search_used,80);
 const stopped=await collect({now:'2026-11-30T22:04:00+09:00',state:near.result.state});
 assert.equal(stopped.calls.filter(c=>c.resource==='search').length,0);
 assert.ok(stopped.waits.every(n=>n<60000));
});
test('normal PT-day simulation keeps 58 live searches: winter 66 total, summer 65, with JST windows fixed',async t=>{
 for(const [start,hours] of [[Date.parse('2026-11-30T08:00:00Z'),[2,4,6,8,10,12,14,16]],[Date.parse('2026-07-01T07:00:00Z'),[2,4,6,8,10,12,14]]]){
 let state={uploads:uploaded(all)},updates=0;
 const searches=[],playlists=[];
 for(let offset=0;offset<1440;offset++){
  const at=start+offset*60000,jst=new Date(at+9*3600000),hour=jst.getUTCHours(),minute=jst.getUTCMinutes();
  if(!(hour>=17?minute%15===4:minute===10))continue;
  const now=new Date(at).toISOString(),r=await collect({now,state,channels:all,allowance:Y.searchRunLimit(now)});state=r.result.state;updates++;
  searches.push(...r.calls.filter(c=>c.resource==='search').map(c=>({...c,now})));
  playlists.push(...r.calls.filter(c=>c.resource==='playlistItems'));
 }
 const live=searches.filter(c=>c.kind==='live'),upcoming=searches.filter(c=>c.kind==='upcoming');
 assert.equal(updates,45);assert.equal(live.length,58);assert.equal(new Set(live.map(c=>c.channel)).size,58);
 assert.equal(upcoming.length,hours.length);assert.equal(searches.length,58+hours.length);assert.equal(state.search_used,58+hours.length);
 assert.equal(playlists.length,58*45);
 assert.deepEqual(upcoming.map(c=>new Date(Date.parse(c.now)+9*3600000).getUTCHours()),hours);
 t.diagnostic(JSON.stringify({updates,live:live.length,upcoming:upcoming.length,total:searches.length,playlists:playlists.length}));
 }
});
