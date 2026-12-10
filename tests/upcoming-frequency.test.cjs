const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const Y=require('../scripts/providers/youtube.cjs');
const registry=JSON.parse(readFileSync('data/channels.public.json'));
const all=registry.channels.filter(c=>c.platform==='YouTube'&&c.status==='approved_candidate').map((c,i)=>({...c,youtube_channel_id:c.youtube_channel_id||'UC'+String(i).padStart(22,'0')}));
const small=all.slice(0,3);
const {collectionInterval}=require('../scripts/collection-schedule.cjs');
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

test('upcoming discovery belongs only to JST00:05, 12:05 and 17:05 frames',async()=>{
 for(const [now,kind] of [['2026-12-01T00:04:00+09:00','live'],['2026-12-01T00:05:00+09:00','upcoming'],
  ['2026-12-01T01:04:00+09:00','upcoming'],['2026-12-01T01:05:00+09:00','live'],
  ['2026-12-01T12:04:00+09:00','live'],['2026-12-01T12:05:00+09:00','upcoming'],
  ['2026-12-01T17:04:00+09:00','live'],['2026-12-01T17:05:00+09:00','upcoming'],
  ['2026-12-01T18:05:00+09:00','live'],['2026-12-01T18:20:00+09:00','live'],['2026-11-30T23:50:00+09:00','live']]){
  const r=await collect({now});
  const searches=r.calls.filter(c=>c.resource==='search');assert.equal(searches.length,1,now);assert.equal(searches[0].kind,kind,now);
  assert.equal(r.result.telemetry.search.live_requests,Number(kind==='live'));
  assert.equal(r.result.telemetry.search.upcoming_requests,Number(kind==='upcoming'));
  assert.equal(r.result.telemetry.search.succeeded,1);
 }
});
test('each designated upcoming frame is attempted once, including delayed starts; the next frame rotates',async()=>{
 const now='2026-11-30T00:05:00+09:00';
 const first=await collect({now});assert.equal(first.calls.filter(c=>c.kind==='upcoming').length,1);
 const second=await collect({now:'2026-11-30T00:32:00+09:00',state:first.result.state});
 assert.equal(second.calls.filter(c=>c.resource==='search').length,0);
 assert.ok(second.result.telemetry.search.skipped.includes('upcoming_frame_already_attempted'));
 const later=await collect({now:'2026-11-30T12:05:00+09:00',state:second.result.state});
 assert.equal(later.calls.filter(c=>c.kind==='upcoming').length,1);
 assert.notEqual(later.calls.find(c=>c.kind==='upcoming').channel,first.calls.find(c=>c.kind==='upcoming').channel);
});
test('all allowances, including oversized manual allowances, admit at most one combined live/upcoming attempt',async()=>{
 for(const now of ['2026-11-30T12:05:00+09:00','2026-11-30T18:05:00+09:00','2026-11-30T17:05:00+09:00'])for(const allowance of [0,1,2,80]){
  const r=await collect({now,allowance});
  assert.equal(r.calls.filter(c=>c.resource==='search').length,Number(allowance>0));
  assert.equal(r.result.telemetry.search.live_requests+r.result.telemetry.search.upcoming_requests,Number(allowance>0));
 }
});
test('known schedules still transition to live and archive, with viewer updates, outside discovery frames',async()=>{
 const now='2026-12-01T03:10:00+09:00';
 for(const known of ['live','archive']){
  const r=await collect({now,known,state:skipLive(small,now)});
  assert.equal(r.calls.filter(c=>c.resource==='search').length,0);
  assert.ok(r.calls.some(c=>c.resource==='videos'));assert.equal(r.calls.filter(c=>c.resource==='playlistItems').length,small.length);
  assert.equal(r.result.streams[0].status,known);
  if(known==='live')assert.equal(r.result.streams[0].concurrent_viewers,123);
 }
});
test('429 response counting is exact, no search retry, cooldown survives, and the 80-attempt ceiling holds',async()=>{
 const now='2026-11-30T12:05:00+09:00';
 const first=await collect({now,status:429});
 assert.equal(first.calls.filter(c=>c.resource==='search').length,1);
 assert.equal(first.result.telemetry.endpoints.search.retries,0);
 assert.equal(first.result.telemetry.search.http_429,1);assert.equal(first.result.telemetry.search.succeeded,0);
 assert.equal(first.result.telemetry.http_429[0].reason,'rateLimitExceeded');assert.ok(first.result.state.cooldowns.search);
 const repeat=await collect({now:'2026-11-30T12:11:00+09:00',state:first.result.state,status:429});
 assert.equal(repeat.calls.filter(c=>c.resource==='search').length,0);assert.equal(repeat.result.telemetry.search.http_429,0);
 const near=await collect({now,state:{day:Y.quotaDay(now),search_used:79},status:429});
 assert.equal(near.calls.filter(c=>c.resource==='search').length,1);assert.equal(near.result.state.search_used,80);
 const stopped=await collect({now:'2026-11-30T16:10:00+09:00',state:near.result.state});
 assert.equal(stopped.calls.filter(c=>c.resource==='search').length,0);assert.ok(stopped.result.telemetry.search.skipped.includes('daily_limit'));
 assert.ok(first.waits.every(n=>n<60000));
});
test('winter and summer PT-day simulation: 54 collections, 51 live plus 3 upcoming',async t=>{
 for(const start of [Date.parse('2026-11-30T08:00:00Z'),Date.parse('2026-07-01T07:00:00Z')]){
 let state={uploads:uploaded(all)},updates=0;const searches=[],playlists=[];
 for(let offset=0;offset<1440;offset++){
  const at=start+offset*60000,jst=new Date(at+9*3600000),hour=jst.getUTCHours(),minute=jst.getUTCMinutes();
  if(!((minute-5+60)%collectionInterval(at)===0))continue;
  const now=new Date(at).toISOString(),r=await collect({now,state,channels:all,allowance:Y.searchRunLimit(now)});state=r.result.state;updates++;
  searches.push(...r.calls.filter(c=>c.resource==='search').map(c=>({...c,now})));playlists.push(...r.calls.filter(c=>c.resource==='playlistItems'));
 }
 const live=searches.filter(c=>c.kind==='live'),upcoming=searches.filter(c=>c.kind==='upcoming');
 assert.equal(updates,54);assert.equal(live.length,51);assert.equal(new Set(live.map(c=>c.channel )).size,51);
 assert.equal(upcoming.length,3);assert.equal(searches.length,54);assert.equal(state.search_used,54);assert.equal(playlists.length,57*54);
 assert.deepEqual(upcoming.map(c=>new Date(Date.parse(c.now)+9*3600000).getUTCHours()).sort((a,b)=>a-b),[0,12,17]);
 t.diagnostic(JSON.stringify({updates,live:live.length,upcoming:upcoming.length,total:searches.length,playlists:playlists.length}));
 }
});

test('live rotation covers all 57 approved channels across three PT days without adding searches',async()=>{
 let state={uploads:uploaded(all)};const selected=new Set();let upcoming=0;
 const start=Date.parse('2026-12-01T08:00:00Z');
 for(let offset=0;offset<4320;offset++){
  const at=start+offset*60000,jst=new Date(at+9*3600000),hour=jst.getUTCHours(),minute=jst.getUTCMinutes();
  if(!((minute-5+60)%collectionInterval(at)===0))continue;
  const now=new Date(at).toISOString(),r=await collect({now,state,channels:all});state=r.result.state;
  const searches=r.calls.filter(c=>c.resource==='search');assert.equal(searches.length,1);
  if(searches[0].kind==='live')selected.add(searches[0].channel);else upcoming++;
 }
 assert.equal(selected.size,57);assert.equal(upcoming,9);
});

test('future upcoming results survive intervening updates and an empty next scheduled search',async()=>{
 const {merge}=require('../scripts/update.cjs');let state={},previous=[];const queries=[];
 const id='abcDEFgh123';
 for(const [at,failDetails] of [['2026-12-01T00:05:00+09:00',false],['2026-12-01T01:05:00+09:00',false],
  ['2026-12-01T02:05:00+09:00',true],['2026-12-01T12:05:00+09:00',false]]){
  const before=previous[0]?.fetched_at;
  const r=await Y.collect(small,{key:'fixture',now:at,previous,state:{uploads:uploaded(small),...state},fetcher:async url=>{
   const u=new URL(url),route=u.pathname.split('/').pop();
   if(route==='search'){
    const kind=u.searchParams.get('eventType');queries.push([at,kind]);
    return reply({items:queries.length===1?[{id:{videoId:id}}]:[]});
   }
   if(route==='videos')return failDetails?reply({},500):reply({items:[{id,snippet:{channelId:small[0].youtube_channel_id,title:'KOF98 予定'},liveStreamingDetails:{scheduledStartTime:'2026-12-04T00:00:00Z'}}]});
   return reply({items:[]});
  }});
  previous=merge(previous,r,small,at);state=r.state;
  assert.equal(previous.length,1);assert.equal(previous[0].id,id);assert.equal(previous[0].status,'upcoming');
  if(failDetails)assert.equal(previous[0].fetched_at,before);
 }
 assert.deepEqual(queries.map(q=>q[1]),['upcoming','live','live','upcoming']);
});

test('weekend half-hour frames do not add upcoming searches at 12:35 or 17:35',async()=>{
 for(const day of ['2026-12-12','2026-12-13'])for(const [time,kind] of [['00:05','upcoming'],['12:05','upcoming'],['12:34','upcoming'],['12:35','live'],['17:05','upcoming'],['17:35','live'],['18:05','live']]){
  const r=await collect({now:day+'T'+time+':00+09:00'});
  const searches=r.calls.filter(c=>c.resource==='search');assert.equal(searches.length,1);assert.equal(searches[0].kind,kind,day+time);
 }
});
test('a weekend JST day retains three upcoming slots and never exceeds one search per update or the PT cap',async t=>{
 let state={uploads:uploaded(all)},updates=0;const searches=[];
 const start=Date.parse('2026-12-12T00:00:00+09:00');
 for(let offset=0;offset<1440;offset++){
  const at=start+offset*60000,minute=new Date(at).getUTCMinutes();
  if((minute-5+60)%collectionInterval(at)!==0)continue;
  const r=await collect({now:new Date(at).toISOString(),state,channels:all});state=r.result.state;updates++;
  const called=r.calls.filter(c=>c.resource==='search');assert.ok(called.length<=1);assert.ok(state.search_used<=80);searches.push(...called);
 }
 assert.equal(updates,62);assert.ok(searches.length<=62);assert.equal(searches.filter(c=>c.kind==='upcoming').length,3);
 t.diagnostic(JSON.stringify({weekend_updates:updates,search_requests:searches.length,upcoming:3}));
});
