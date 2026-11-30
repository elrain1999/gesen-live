import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import update from '../scripts/update.cjs';
import Y from '../scripts/providers/youtube.cjs';
import {collectionMode} from '../scripts/collection-mode.mjs';
import {isRecent} from '../cloudflare/worker.mjs';
import backup from '../scripts/check-schedule-backup.cjs';

const registry=JSON.parse(readFileSync('data/channels.public.json','utf8'));
const channels=registry.channels.filter(c=>c.platform==='YouTube'&&c.status==='approved_candidate');
const channel=channels.find(c=>c.youtube_channel_id);
const iso=t=>new Date(t).toISOString(),ms=t=>Date.parse(t);
const minute=60000;
const snapshot=(at,status='ok')=>({schema_version:1,generated_at:iso(at),last_success_at:iso(at),providers:{YouTube:{status}},streams:[],
 checks:channels.flatMap(c=>['live','upcoming','archive'].map(kind=>({channel_id:c.record_id,kind,status:'ok'})))});
const reply=(data,status=200,headers={})=>({ok:status>=200&&status<300,status,headers:{get:name=>headers[name]??null},json:async()=>data});
const mode=(data,at,published=data)=>collectionMode(data,{now:()=>at,publish:true,fetcher:async()=>reply(published)});
function clock(start){
 let time=ms(start);const waits=[];
 return {now:()=>time,advance:n=>{time+=n;},waits,pause:async n=>{assert.ok(n>=0);waits.push(n);time+=n;}};
}
function runVideo({start='2026-11-29T11:04:00Z',state={},allowance=2,searchStatus=200,retryAfter,searchDuration=0,videoDuration=0,candidate=false,secondStatus}={}){
 const timer=clock(start),calls=[];let searches=0;
 const initial={uploads:{[channel.youtube_channel_id]:{playlist:'uploads'}},...state};
 const fetcher=async url=>{
  const u=new URL(url),resource=u.pathname.split('/').pop();calls.push({resource,at:timer.now(),query:u.search});
  if(resource==='search'){
   searches++;timer.advance(searchDuration);
   const status=searches>1&&secondStatus?secondStatus:searchStatus;
   return status===200?reply({items:candidate?[{id:{videoId:'abcDEFgh123'}}]:[]}):reply({error:{errors:[{reason:'rateLimitExceeded'}]}},status,retryAfter?{'retry-after':String(retryAfter)}:{});
  }
  if(resource==='videos')timer.advance(videoDuration);
  return reply({items:[]});
 };
 return {timer,calls,done:Y.collect([channel],{key:'fixture',state:initial,searchAllowance:allowance,now:start,fetcher,clock:timer.now,pause:timer.pause})};
}

test('A: successful :06 cache prevents :10 duplicate acquisition in the same hourly slot',async()=>{
 const first=ms('2026-11-28T22:06:40Z'),later=ms('2026-11-28T22:10:50Z');
 assert.equal(isRecent(first,later),false); // Reproduces the previous duplicate path.
 assert.equal(await mode(snapshot(first),later),'skip');
 assert.equal(await mode(snapshot(first),later,snapshot(first-60*minute)),'reuse');
});
test('A: the early boundary exception expires at 5 minutes; ordinary limits stay 50/12 minutes',async()=>{
 const first=ms('2026-11-28T22:06:00Z');
 assert.equal(await mode(snapshot(first),first+5*minute-1),'skip');
 assert.equal(await mode(snapshot(first),first+5*minute),'fetch');
 const night=ms('2026-11-29T08:15:00Z');
 assert.equal(await mode(snapshot(night),night+12*minute-1),'skip');
 assert.equal(await mode(snapshot(night),night+12*minute),'fetch');
 assert.equal(await mode(snapshot(ms('2026-11-28T22:11Z')),ms('2026-11-28T22:59Z')),'skip');
});
test('A: a different hourly/15-minute slot, midnight and the day/evening transition always fetch',async()=>{
 for(const [a,b] of [['2026-11-28T22:59Z','2026-11-28T23:00Z'],['2026-11-29T08:14Z','2026-11-29T08:15Z'],
  ['2026-11-29T14:49Z','2026-11-29T15:10Z'],['2026-11-29T07:59Z','2026-11-29T08:00Z']])
  assert.equal(await mode(snapshot(ms(a)),ms(b)),'fetch',a+' -> '+b);
});
test('A: partial, failed, incomplete, unverified and corrupt data never become a success cache',async()=>{
 const at=ms('2026-11-29T10:04Z');
 for(const mutate of [s=>s.providers.YouTube.status='partial',s=>s.providers.YouTube.status='error',s=>s.last_success_at=iso(at-minute),
  s=>s.checks.pop(),s=>s.checks[0].status='deferred',s=>s.checks[0].status='error',s=>s.checks=[],
  s=>s.streams=[{id:'broken'}],s=>s.generated_at=iso(at+2*minute)]){
  const s=snapshot(at);mutate(s);
  assert.equal(await collectionMode(s,{now:()=>at+minute,publish:true,fetcher:()=>assert.fail('do not request a public reuse decision for failed data')}),'fetch');
 }
});
test('A: backup retains the next-slot retry opportunity and partial data is fetched again',async()=>{
 const prior=ms('2026-11-28T22:10Z'),at=ms('2026-11-28T23:32Z');
 const decision=await backup.checkPublishedSnapshot({now:()=>at,fetcher:async()=>reply(snapshot(prior))});
 assert.equal(decision.refresh,true);
 assert.equal(await mode(snapshot(prior),at),'fetch');
 assert.equal(await mode(snapshot(at-minute,'partial'),at),'fetch');
 const partial=await backup.checkPublishedSnapshot({now:()=>at,fetcher:async()=>reply(snapshot(at-minute,'partial'))});
 assert.deepEqual(partial,{refresh:true,reason:'last_collection_incomplete'});
});
test('A: the historical 24 videos + 58 playlists duplicate is removed without claiming search savings',async()=>{
 const fixtureChannels=channels.map((c,i)=>({...c,youtube_channel_id:c.youtube_channel_id||'UC'+String(i).padStart(22,'0')}));
 const uploads=Object.fromEntries(fixtureChannels.map((c,i)=>[c.youtube_channel_id,{playlist:'p'+i}]));
 const calls={search:0,videos:0,playlistItems:0,channels:0};
 const fetcher=async url=>{
  const u=new URL(url),resource=u.pathname.split('/').pop();calls[resource]++;
  if(resource==='playlistItems')return reply({items:Array.from({length:20},(_,i)=>({contentDetails:{videoId:u.searchParams.get('playlistId')+'-video-'+i}}))});
  return reply({items:[]});
 };
 const first='2026-11-28T22:06:40Z';
 const result=await Y.collect(fixtureChannels,{key:'fixture',now:first,state:{uploads},searchAllowance:0,fetcher});
 const s={schema_version:1,generated_at:first,last_success_at:first,providers:{YouTube:result.provider},checks:result.checks,resolutions:result.resolutions,streams:result.streams};
 assert.equal(result.provider.status,'ok');assert.deepEqual(calls,{search:0,videos:24,playlistItems:58,channels:0});
 const at=ms('2026-11-28T22:10:50Z');
 const selected=await mode(s,at);
 if(selected==='fetch')await Y.collect(fixtureChannels,{key:'fixture',now:iso(at),state:result.state,searchAllowance:0,fetcher});
 assert.equal(selected,'skip');assert.deepEqual(calls,{search:0,videos:24,playlistItems:58,channels:0});
});
test('A: after a search failure the next admitted search can recover within the hourly frame',async()=>{
 const first=runVideo({start:'2026-11-29T00:10:00Z',allowance:1,searchStatus:429});
 const failed=await first.done;assert.equal(failed.provider.status,'partial');
 const at=ms('2026-11-29T00:20:00Z');
 assert.equal(await mode(snapshot(ms('2026-11-29T00:10Z'),'partial'),at),'fetch');
 const next=runVideo({start:iso(at),state:failed.state,allowance:1});const recovered=await next.done;
 assert.equal(next.calls.filter(c=>c.resource==='search').length,1);assert.equal(recovered.provider.status,'ok');
 assert.equal(recovered.state.search_used,2);
 // Retrying acquisition is not permission to bypass an already consumed shared reservation.
 const sameSlot=runVideo({start:'2026-11-29T00:12:00Z',state:failed.state,allowance:0});await sameSlot.done;
 assert.equal(sameSlot.calls.filter(c=>c.resource==='search').length,0);
 assert.ok(sameSlot.calls.some(c=>c.resource==='playlistItems'));
});
test('B: two night searches start >=60 seconds apart, response time counts toward the interval',async()=>{
 const run=runVideo({searchDuration:7000});const result=await run.done;
 const searches=run.calls.filter(c=>c.resource==='search');
 assert.equal(searches.length,2);assert.ok(searches[1].at-searches[0].at>=minute);
 assert.ok(run.timer.waits.some(n=>n>=52000&&n<minute));
 assert.equal(result.telemetry.search_requests,2);assert.equal(result.state.search_used,2);
});
test('B: video work can consume the interval and does not receive the search delay',async()=>{
 const run=runVideo({candidate:true,videoDuration:65000});await run.done;
 const searches=run.calls.filter(c=>c.resource==='search'),video=run.calls.find(c=>c.resource==='videos');
 assert.equal(searches.length,2);assert.ok(searches[1].at-searches[0].at>=minute);
 assert.ok(video.at-searches[0].at<minute);
 assert.ok(!run.timer.waits.some(n=>n>=minute));
});
test('B: no search means no long wait on cached tickets, zero allowance or the daily limit',async()=>{
 for(const [state,allowance] of [[{day:Y.quotaDay('2026-11-29T10:00Z'),searched:[channel.record_id+':live',channel.record_id+':upcoming']},2],[{},0],[{day:Y.quotaDay('2026-11-29T10:00Z'),search_used:80},2]]){
  const run=runVideo({state,allowance});await run.done;
  assert.equal(run.calls.filter(c=>c.resource==='search').length,0);assert.ok(run.timer.waits.every(n=>n<1000));
 }
});
test('B: 429 retries once within the same two-attempt budget and respects the 60-second start interval',async()=>{
 for(const secondStatus of [200,429]){
  const run=runVideo({searchStatus:429,secondStatus,searchDuration:5000});const result=await run.done;
  const calls=run.calls.filter(c=>c.resource==='search');
  assert.equal(calls.length,2);assert.ok(calls[1].at-calls[0].at>=minute);
  assert.equal(result.telemetry.endpoints.search.retries,1);assert.equal(result.state.search_used,2);
  assert.ok(result.telemetry.http_429[0].backoff_elapsed_ms>=55000);
  assert.equal(result.telemetry.endpoints.search.retry_succeeded,Number(secondStatus===200));
 }
});
test('B: a long Retry-After remains deferred, and daytime does not gain 60-second waits',async()=>{
 const night=runVideo({searchStatus:429,retryAfter:120});const limited=await night.done;
 assert.equal(night.calls.filter(c=>c.resource==='search').length,1);assert.ok(night.timer.waits.every(n=>n<minute));
 assert.ok(limited.state.cooldowns.search);
 const day=runVideo({start:'2026-11-29T00:10Z',searchStatus:429,allowance:1});await day.done;
 assert.equal(day.calls.filter(c=>c.resource==='search').length,1);assert.ok(day.timer.waits.every(n=>n<minute));
});
test('B: persisted start time spaces separate collectors while normal 15-minute updates incur no extra wait',async()=>{
 const first=runVideo({allowance:1});const result=await first.done;
 const last=Date.parse(result.state.last_search_started_at);
 const next=runVideo({start:iso(last+10000),state:result.state,allowance:1});await next.done;
 assert.ok(next.calls.find(c=>c.resource==='search').at-last>=minute);
 const later=runVideo({start:iso(last+15*minute),state:result.state,allowance:1});await later.done;
 assert.ok(later.timer.waits.every(n=>n<minute));
});
test('B: mock production-sized collection with two spaced searches completes below the existing 10-minute timeout',async t=>{
 const timer=clock('2026-11-29T10:00Z'),calls=[],fixtures=channels.map((c,i)=>({...c,youtube_channel_id:c.youtube_channel_id||'UC'+String(i).padStart(22,'0')}));
 const uploads=Object.fromEntries(fixtures.map((c,i)=>[c.youtube_channel_id,{playlist:'p'+i}]));
 const result=await Y.collect(fixtures,{key:'fixture',now:iso(timer.now()),state:{uploads},searchAllowance:2,clock:timer.now,pause:timer.pause,fetcher:async url=>{
  const u=new URL(url),resource=u.pathname.split('/').pop();calls.push({resource,at:timer.now()});timer.advance(250);
  return reply({items:resource==='playlistItems'?Array.from({length:20},(_,i)=>({contentDetails:{videoId:u.searchParams.get('playlistId')+'-'+i}})):[]});
 }});
 const searches=calls.filter(c=>c.resource==='search');
 assert.equal(searches.length,2);assert.ok(searches[1].at-searches[0].at>=minute);
 assert.ok(timer.now()-ms('2026-11-29T10:00Z')<10*minute);
 assert.equal(result.telemetry.endpoints.videos.requests,24);assert.equal(result.telemetry.endpoints.playlistItems.requests,58);
 assert.equal(result.telemetry.endpoints.search.retries,0);
 t.diagnostic(JSON.stringify({mock_http_ms:250,elapsed_ms:timer.now()-ms('2026-11-29T10:00Z'),search_gap_ms:searches[1].at-searches[0].at}));
 const workflow=readFileSync('.github/workflows/update.yml','utf8');assert.match(workflow,/timeout-minutes: 10/);
});

test('public snapshot schema is unchanged; only private fetch-state gains the last search start',async t=>{
 const dir=mkdtempSync(path.join(tmpdir(),'spacing-schema-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const timer=clock('2026-11-29T10:00Z'),started=iso(timer.now()),uploads={},identifiers={};
 for(const [i,c] of channels.entries()){
  const id=c.youtube_channel_id||'UC'+String(i).padStart(22,'0');uploads[id]={playlist:'p'+i};
  if(!c.youtube_channel_id)identifiers[c.record_id]={id,handle:c.youtube_handle,verified_at:started};
 }
 writeFileSync(path.join(dir,'fetch-state.json'),JSON.stringify({YouTube:{uploads,identifiers}}));
 const result=await update.main({dataDir:dir,now:started,env:{YOUTUBE_API_KEY:'fixture'},collectors:{YouTube:{collect:(approved,options)=>Y.collect(approved,{...options,searchAllowance:2,clock:timer.now,pause:timer.pause,fetcher:async()=>reply({items:[]})})}}});
 assert.equal(result.providers.YouTube.status,'ok');
 const published=JSON.parse(readFileSync(path.join(dir,'streams.json'))),state=JSON.parse(readFileSync(path.join(dir,'fetch-state.json')));
 assert.deepEqual(Object.keys(published).sort(),['schema_version','generated_at','last_success_at','streams','checks','providers','resolutions','telemetry'].sort());
 assert.equal(published.last_search_started_at,undefined);assert.ok(Number.isFinite(Date.parse(state.YouTube.last_search_started_at)));
 assert.equal(published.telemetry.YouTube.search_requests,2);assert.equal(published.checks.length,58*3);
});
