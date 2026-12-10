const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {reserve}=require('../scripts/search-budget.cjs');
const {canReplace,guard,run:runGuard}=require('../scripts/snapshot-guard.cjs');
const Y=require('../scripts/providers/youtube.cjs');
const {production}=require('./helpers.cjs');
const {collectionInterval}=require('../scripts/collection-schedule.cjs');
const now='2026-11-25T10:00:00Z';
function mockLedger(initial){
 let state=initial,version=1;
 const calls=[];
 const fetcher=async(url,options)=>{
  calls.push({url,method:options.method});
  const body=options.body&&JSON.parse(options.body);
  let status=200,data={};
  if(url.includes('/git/ref/heads'))data={object:{sha:'main-sha'}};
  else if(url.endsWith('/git/refs'))status=201;
  else if(options.method==='GET'){
   if(!state)status=404;
   else data={sha:String(version),content:Buffer.from(JSON.stringify(state)).toString('base64')};
  }else if(body.sha!==undefined&&body.sha!==String(version))status=409;
  else if(state&&body.sha===undefined)status=422;
  else {state=JSON.parse(Buffer.from(body.content,'base64').toString());version++;status=body.sha?200:201;}
  return {ok:status<300,status,json:async()=>data};
 };
 return {fetcher,calls,get state(){return state;}};
}
const options=mock=>({token:'sentinel-secret',repository:'elrain1999/gesen-live',now,fetcher:mock.fetcher});
test('parallel Worker, schedule, manual and push share a CAS reservation; one attempt is reserved per frame',async()=>{
 const mock=mockLedger({day:Y.quotaDay(now),used:0,slots:[]});
 const results=await Promise.all(Array.from({length:4},()=>reserve(options(mock))));
 assert.equal(results.reduce((n,r)=>n+r.allowed,0),1);
 assert.equal(mock.state.used,1);
 assert.equal(results.filter(r=>r.reason==='slot_already_reserved').length,3);
 assert.doesNotMatch(JSON.stringify(mock.state),/sentinel-secret/);
});
test('near limit reserves only remaining attempts and missing/corrupt ledger stops search',async()=>{
 const mock=mockLedger({day:Y.quotaDay(now),used:79,slots:[]});
 assert.equal((await reserve(options(mock))).allowed,1);
 assert.equal((await reserve({...options(mock),now:'2026-11-25T10:15:00Z'})).allowed,0);
 assert.equal(mock.state.used,80);
 const missing=mockLedger();assert.equal((await reserve(options(missing))).allowed,0);assert.equal(missing.state.used,80);
 const corrupt=mockLedger({day:Y.quotaDay(now),used:-1,slots:[]});assert.equal((await reserve(options(corrupt))).allowed,0);
 const offline={...options(mock),fetcher:async()=>{throw Error('sentinel-secret');}};
 assert.deepEqual(await reserve(offline),{allowed:0,reason:'shared_ledger_unavailable'});
});
test('PT midnight resets ledger and summer reset uses Los Angeles daylight saving',async()=>{
 const mock=mockLedger({day:'2026-11-24',used:80,slots:[]});
 assert.equal((await reserve({...options(mock),now:'2026-11-25T07:59:59Z'})).allowed,0);
 assert.equal((await reserve({...options(mock),now:'2026-11-25T08:00:00Z'})).allowed,1);
 assert.equal(mock.state.day,'2026-11-25');
 assert.equal(Y.quotaDay('2026-07-01T06:59:59Z'),'2026-06-30');
 assert.equal(Y.quotaDay('2026-07-01T07:00:00Z'),'2026-07-01');
});
test('normal weekday slots reserve 54 attempts in one PT day',async()=>{
 const mock=mockLedger({day:'2026-11-25',used:0,slots:[]});
 let total=0;
 for(let minute=0;minute<1440;minute++){
  const time=new Date(Date.parse('2026-11-25T08:00:00Z')+minute*60000);
  const hour=new Date(time.getTime()+9*3600000).getUTCHours();
  if((time.getUTCMinutes()-5+60)%collectionInterval(time.getTime())===0)
   total+=(await reserve({...options(mock),now:time.toISOString()})).allowed;
 }
 assert.equal(total,54);assert.equal(mock.state.used,54);
});
test('minute-by-minute manual runs respect each frame and the daily cap, including the partial reset frame',async()=>{
 const mock=mockLedger({day:Y.quotaDay(now),used:0,slots:[]});let total=0;
 for(let i=0;i<1440;i++)total+=(await reserve({...options(mock),now:new Date(Date.parse('2026-11-25T08:00Z')+i*60000).toISOString()})).allowed;
 assert.equal(total,55);assert.equal(mock.state.used,55);assert.ok(total<=80); // Includes a manual partial frame before 17:05.
});
test('normal/daytime/near-limit/429 obey the one-attempt ceiling while non-search still works',async()=>{
 const channel=production().channels.find(c=>c.youtube_channel_id);
 for(const [time,used,allowance,status,expected] of [['2026-11-25T11:04Z',0,2,200,1],['2026-11-25T00:00Z',0,2,200,1],[now,79,2,429,1],[now,0,2,429,1],[now,0,0,200,0]]){
  const calls=[];
  const result=await Y.collect([channel],{key:'fixture',now:time,searchAllowance:allowance,state:{day:Y.quotaDay(time),search_used:used,uploads:{[channel.youtube_channel_id]:{playlist:'uploads'}}},fetcher:async url=>{
   const route=new URL(url).pathname.split('/').pop();calls.push(route);
   return {ok:route!=='search'||status===200,status:route==='search'?status:200,headers:{get:()=>null},json:async()=>route==='search'&&status===429?{error:{errors:[{reason:'rateLimitExceeded'}]}}:{items:[]}};
  }});
  assert.equal(calls.filter(c=>c==='search').length,expected);
  assert.equal(result.state.search_used,used+expected);
  assert.ok(calls.includes('playlistItems'));
 }
});
const snapshot=(generated,success=generated)=>({schema_version:1,generated_at:generated,last_success_at:success,checks:[],streams:[],providers:{YouTube:{status:'ok'}}});
test('old backup cannot overwrite newer attempt or newer successful data; equal reuse is allowed',()=>{
 const old=snapshot('2026-11-23T14:34Z'),recent=snapshot(now);
 assert.equal(canReplace(old,recent),false);
 assert.equal(canReplace(recent,old),true);
 assert.equal(canReplace(recent,recent),true);
 assert.equal(canReplace(snapshot('2026-11-25T10:15Z',old.generated_at),recent),false);
 assert.equal(canReplace({},recent),false);
});
test('restore selects newer published snapshot, preserves newer local data and rejects stale publication',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'snapshot-guard-')),cwd=process.cwd();
 try{
  process.chdir(dir);fs.mkdirSync('data');fs.mkdirSync('dist');
  const old=snapshot('2026-11-23T14:34Z'),recent=snapshot(now);
  const fetcher=async()=>({ok:true,json:async()=>recent});
  fs.writeFileSync('data/streams.json',JSON.stringify(old));
  await guard('restore',{fetcher});assert.deepEqual(JSON.parse(fs.readFileSync('data/streams.json')),recent);
  await guard('restore',{fetcher:async()=>({ok:true,json:async()=>old})});assert.deepEqual(JSON.parse(fs.readFileSync('data/streams.json')),recent);
  fs.writeFileSync('dist/streams.json',JSON.stringify(old));await assert.rejects(guard('publish',{fetcher}),/ROLLBACK/);
  fs.writeFileSync('dist/streams.json',JSON.stringify(recent));await guard('publish',{fetcher});
  await assert.rejects(guard('publish',{fetcher:async()=>({ok:false})}),/PUBLISHED_SNAPSHOT_HTTP_ERROR/);
 }finally{process.chdir(cwd);fs.rmSync(dir,{recursive:true,force:true});}
});

test('a reservation from yesterday cannot authorize calls after collection starts on the new PT day',async()=>{
 const channel=production().channels.find(c=>c.youtube_channel_id);const routes=[];
 await Y.collect([channel],{key:'fixture',now:'2026-11-25T08:00:00Z',searchAllowance:2,reservationDay:'2026-11-24',fetcher:async url=>{
  const u=new URL(url);routes.push(u.pathname.split('/').pop());return {ok:true,status:200,json:async()=>({items:[]})};
 }});
 assert.ok(!routes.includes('search'));
});


test('migration honors legacy 15-minute reservations and new ten-minute frames are independent',async()=>{
 const at=Date.parse('2026-12-02T10:14:00Z'),day=Y.quotaDay(new Date(at).toISOString());
 const mock=mockLedger({day,used:2,slots:[String(Math.floor(at/900000))]});
 const blocked=await reserve({...options(mock),now:new Date(at).toISOString()});
 assert.equal(blocked.allowed,0);assert.equal(blocked.reason,'slot_already_reserved');
 const next=await reserve({...options(mock),now:'2026-12-02T10:15:00Z'});assert.equal(next.allowed,1);assert.equal(next.used,3);
 assert.equal((await reserve({...options(mock),now:'2026-12-02T10:24:00Z'})).allowed,0);
 assert.equal((await reserve({...options(mock),now:'2026-12-02T10:25:00Z'})).allowed,1);
});
test('search pacing crossing PT midnight never sends or counts an unauthorized HTTP request',async()=>{
 const channel=production().channels.find(c=>c.youtube_channel_id);
 const now='2026-12-02T07:59:59.900Z';let time=Date.parse(now),searches=0;
 const result=await Y.collect([channel],{key:'fixture',now,clock:()=>time,pause:async n=>{time+=n;},state:{last_search_started_at:now,uploads:{[channel.youtube_channel_id]:{playlist:'u'}}},fetcher:async url=>{
  if(new URL(url).pathname.endsWith('/search'))searches++;
  return {ok:true,status:200,json:async()=>({items:[]})};
 }});
 assert.equal(searches,0);assert.equal(result.telemetry.search_requests,0);assert.equal(result.state.search_used,0);
 assert.ok(result.telemetry.search.skipped.includes('pt_day_changed_before_request'));
});

test('a reservation cannot move into another ten-minute frame during startup or request pacing',async()=>{
 const channel=production().channels.find(c=>c.youtube_channel_id),{collectionSlot}=require('../scripts/collection-schedule.cjs');
 const now='2026-12-02T10:24:59.900Z',routes=[];
 for(const startup of [true,false]){
  let time=Date.parse(now);
  const result=await Y.collect([channel],{key:'fixture',now:startup?'2026-12-02T10:25:00Z':now,
   reservationSlot:collectionSlot(time),clock:()=>time,pause:async n=>{time+=n;},state:{last_search_started_at:now,uploads:{[channel.youtube_channel_id]:{playlist:'u'}}},fetcher:async url=>{
    routes.push(new URL(url).pathname.split('/').pop());return {ok:true,status:200,json:async()=>({items:[]})};
   }});
  assert.equal(result.telemetry.search_requests,0);
  assert.ok(result.telemetry.search.skipped.includes(startup?'reservation_frame_mismatch':'collection_frame_changed_before_request'));
 }
 assert.ok(!routes.includes('search'));
});

test('PT reset inside the :05 target frame does not duplicate a previous-day reservation in winter or summer',async()=>{
 const {collectionSlot}=require('../scripts/collection-schedule.cjs');
 for(const [before,after,next] of [['2026-12-02T07:59:00Z','2026-12-02T08:01:00Z','2026-12-02T08:05:00Z'],
  ['2026-07-02T06:59:00Z','2026-07-02T07:01:00Z','2026-07-02T07:05:00Z']]){
  const mock=mockLedger({day:Y.quotaDay(before),used:79,slots:[collectionSlot(Date.parse(before))]});
  assert.equal((await reserve({...options(mock),now:after})).allowed,0);
  assert.equal((await reserve({...options(mock),now:next})).allowed,1);
 }
});

async function withGuardFiles(action){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'freshness-retry-')),cwd=process.cwd();
 try{
  process.chdir(dir);fs.mkdirSync('data');fs.mkdirSync('dist');
  const old=snapshot('2026-11-23T14:34Z'),recent=snapshot(now),logs=[],waits=[];
  fs.writeFileSync('data/streams.json',JSON.stringify(old));
  fs.writeFileSync('dist/streams.json',JSON.stringify(recent));
  await action({old,recent,logs,waits,options:{pause:async n=>waits.push(n),logger:{warn:s=>logs.push(s),error:s=>logs.push(s)}}});
 }finally{process.chdir(cwd);fs.rmSync(dir,{recursive:true,force:true});}
}
const pageReply=data=>({ok:true,status:200,json:async()=>data});

test('a transient Pages HTTP error retries the public JSON read and restores only a validated snapshot',async()=>{
 await withGuardFiles(async({recent,options,waits,logs})=>{
  const urls=[];
  await guard('restore',{...options,fetcher:async(url,request)=>{
   urls.push(url);assert.equal(request.redirect,'manual');assert.equal(request.cache,'no-store');
   return urls.length===1?{ok:false,status:503}:pageReply(recent);
  }});
  assert.equal(urls.length,2);assert.ok(urls.every(url=>new URL(url).origin==='https://elrain1999.github.io'&&new URL(url).pathname==='/gesen-live/streams.json'));
  assert.deepEqual(waits,[500]);assert.match(logs[0],/PUBLISHED_SNAPSHOT_HTTP_ERROR.*503/);
  assert.deepEqual(JSON.parse(fs.readFileSync('data/streams.json')),recent);
 });
});
test('network and timeout failures recover within three reads without logging raw exception text',async()=>{
 await withGuardFiles(async({old,options,waits,logs})=>{
  let calls=0;
  await guard('publish',{...options,fetcher:async()=>{
   calls++;
   if(calls===1)throw Object.assign(Error('do-not-log-credential'),{cause:{code:'ECONNRESET'}});
   if(calls===2)throw Object.assign(Error('do-not-log-credential'),{name:'TimeoutError'});
   return pageReply(old);
  }});
  assert.equal(calls,3);assert.deepEqual(waits,[500,1500]);
  assert.match(logs.join('\n'),/ECONNRESET/);assert.match(logs.join('\n'),/PUBLISHED_SNAPSHOT_TIMEOUT/);
  assert.doesNotMatch(logs.join('\n'),/do-not-log-credential/);
 });
});
test('exhausted reads fail closed in both modes and never replace a valid local cache',async()=>{
 await withGuardFiles(async({options})=>{
  const before=fs.readFileSync('data/streams.json','utf8'),dist=fs.readFileSync('dist/streams.json','utf8');
  for(const mode of ['restore','publish']){
   let calls=0;
   await assert.rejects(guard(mode,{...options,fetcher:async()=>{calls++;return {ok:false,status:502};}}),e=>e.code==='PUBLISHED_SNAPSHOT_HTTP_ERROR'&&e.status===502&&e.attempts===3);
   assert.equal(calls,3);
  }
  assert.equal(fs.readFileSync('data/streams.json','utf8'),before);assert.equal(fs.readFileSync('dist/streams.json','utf8'),dist);
 });
});
test('invalid JSON, invalid dates/schema and permanent HTTP failures are not retried or accepted',async()=>{
 await withGuardFiles(async({recent,options,waits})=>{
  const future=new Date(Date.now()+3600000).toISOString();
  for(const reply of [
   {ok:false,status:403},{ok:false,status:302},
   {ok:true,status:200,json:async()=>{throw SyntaxError('do-not-log-body');}},
   pageReply({...recent,checks:null}),pageReply({...recent,generated_at:future}),pageReply({...recent,last_success_at:future})
  ]){
   let calls=0;
   await assert.rejects(guard('restore',{...options,fetcher:async()=>{calls++;return reply;}}));
   assert.equal(calls,1);
  }
  assert.deepEqual(waits,[]);
 });
});
test('retry success still enforces both timestamp rollback checks and preserves newer local data',async()=>{
 await withGuardFiles(async({old,recent,options})=>{
  for(const mode of ['restore','publish']){
   let calls=0;
   fs.writeFileSync('data/streams.json',JSON.stringify(recent));
   const fetcher=async()=>++calls===1?{ok:false,status:500}:pageReply(mode==='restore'?old:snapshot('2026-11-25T10:15Z'));
   if(mode==='restore')await guard(mode,{...options,fetcher});
   else await assert.rejects(guard(mode,{...options,fetcher}),/SNAPSHOT_ROLLBACK_REFUSED/);
   assert.deepEqual(JSON.parse(fs.readFileSync('data/streams.json')),recent);
  }
 });
});
test('CLI reports restore failure safely at its source instead of implying YouTube acquisition failed',async()=>{
 await withGuardFiles(async({options,logs})=>{
  const env={GITHUB_STEP_SUMMARY:'summary'};
  assert.equal(await runGuard('restore',{...options,env,fetcher:async()=>({ok:false,status:503})}),1);
  const summary=fs.readFileSync('summary','utf8');
  assert.match(summary,/PUBLISHED_SNAPSHOT_HTTP_ERROR/);assert.match(summary,/"http_status":503/);assert.match(summary,/"attempts":3/);
  assert.match(summary,/Stopped before YouTube acquisition/);assert.doesNotMatch(summary,/missing_or_invalid_acquisition_evidence/);
  assert.equal(logs.filter(line=>line.startsWith('::error::')).length,1);
 });
});

test('new 10/30-minute frames honor old reservations during rollout without granting additional searches',async()=>{
 for(const [at,legacy,blocked,next] of [
  ['2026-12-10T18:05:00+09:00','quarter','2026-12-10T18:15:00+09:00','2026-12-10T18:25:00+09:00'],
  ['2026-12-12T10:05:00+09:00','hour','2026-12-12T10:35:00+09:00','2026-12-12T11:05:00+09:00']
 ]){
  const span=legacy==='quarter'?900000:3600000;
  const mock=mockLedger({day:Y.quotaDay(at),used:1,slots:[legacy+':'+Math.floor((Date.parse(at)-300000)/span)]});
  assert.equal((await reserve({...options(mock),now:at})).allowed,0);
  assert.equal((await reserve({...options(mock),now:blocked})).allowed,0);
  assert.equal((await reserve({...options(mock),now:next})).allowed,1);
  assert.equal(mock.state.used,2);
 }
});
test('a weekend PT day reserves at most 62 planned searches and every duplicate remains blocked',async()=>{
 const start=Date.parse('2026-12-12T08:00:00Z'),mock=mockLedger({day:Y.quotaDay(new Date(start).toISOString()),used:0,slots:[]});let total=0;
 for(let offset=0;offset<1440;offset++){
  const at=start+offset*60000,time=new Date(at);
  if((time.getUTCMinutes()-5+60)%collectionInterval(at)!==0)continue;
  const optionsAt={...options(mock),now:time.toISOString()};
  total+=(await reserve(optionsAt)).allowed;
  assert.equal((await reserve(optionsAt)).allowed,0);
 }
 assert.equal(total,62);assert.equal(mock.state.used,62);assert.ok(mock.state.used<80);
});
