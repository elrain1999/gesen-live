const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const Y=require('../scripts/providers/youtube.cjs'),T=require('../scripts/providers/twitch.cjs');
const {merge,main}=require('../scripts/update.cjs');
const {request}=require('../scripts/providers/http.cjs');
const {report}=require('../scripts/validate-api.cjs');
const {production,now,stream}=require('./helpers.cjs');
const all=require('../dist/model.js').channels(production()), yt=all.find(c=>c.youtube_channel_id),tw=all.find(c=>c.platform==='Twitch');
const reply=(data,status=200,headers={})=>({ok:status>=200&&status<300,status,headers:{get:key=>headers[key]??null},json:async()=>data});
const metadata={items:[{id:yt.youtube_channel_id,contentDetails:{relatedPlaylists:{uploads:'u'}}}]};
test('YouTube search quota does not discard successfully fetched archives or repeatedly consume failed searches',async()=>{
 const routes=[];
 const fetcher=async url=>{const route=new URL(url).pathname.split('/').pop();routes.push(route);
 if(route==='search')return reply({error:{errors:[{reason:'quotaExceeded'}]}},403);
 if(route==='channels')return reply(metadata);
 if(route==='playlistItems')return reply({items:[{contentDetails:{videoId:'v'}}]});
 return reply({items:[{id:'v',snippet:{channelId:yt.youtube_channel_id,title:'ガロスペ'},liveStreamingDetails:{actualStartTime:now,actualEndTime:now}}]});};
 const r=await Y.collect([yt],{key:'secret',now,fetcher});
 assert.equal(routes.filter(x=>x==='search').length,1);assert.equal(r.streams[0].status,'archive');
 assert.equal(r.checks.find(c=>c.kind==='archive').status,'ok');assert.equal(r.checks.find(c=>c.kind==='live').category,'quota');
 assert.equal(merge([],r,[yt],now).length,1);
});
test('YouTube partial discovery still transitions known live IDs and expires deleted IDs',async()=>{
 const old=stream(yt,{id:'live'}),deleted=stream(yt,{id:'deleted'});
 const fetcher=async url=>{const route=new URL(url).pathname.split('/').pop();if(route==='search')return reply({},500);if(route==='channels')return reply(metadata);if(route==='playlistItems')return reply({items:[]});return reply({items:[{id:'live',snippet:{channelId:yt.youtube_channel_id,title:'終了'},liveStreamingDetails:{actualStartTime:now,actualEndTime:now}}]});};
 const r=await Y.collect([yt],{key:'x',previous:[old,deleted],now,fetcher});
 const merged=merge([old,deleted],r,[yt],now);assert.equal(merged.length,1);assert.equal(merged[0].status,'archive');
});
test('a known live ID is not refreshed from a start time after YouTube stops marking it live',async()=>{
 const previous=[stream(yt,{id:'ending'}),stream(yt,{id:'ongoing'}),stream(yt,{id:'private'})];
 const makeVideo=(id,liveBroadcastContent,privacyStatus='public',actualEndTime)=>({
   id,snippet:{channelId:yt.youtube_channel_id,title:id,liveBroadcastContent},
   status:{privacyStatus},liveStreamingDetails:{actualStartTime:'2026-11-17T09:00:00Z',actualEndTime}
 });
 const state={day:Y.quotaDay(now),search_used:80,uploads:{[yt.youtube_channel_id]:{playlist:'u'}}};
 const run=async (ending,previous,state,checkedAt)=>{
   const lookups=[];
   const result=await Y.collect([yt],{key:'fixture',previous,now:checkedAt,state,fetcher:async url=>{
     const u=new URL(url);
     lookups.push(u.pathname.split('/').pop());
     if(!u.pathname.endsWith('/videos'))return reply({items:[]});
     assert.equal(u.searchParams.get('part'),'snippet,liveStreamingDetails,status');
     const ids=u.searchParams.get('id').split(',');
     return reply({items:[ending,makeVideo('ongoing','live'),makeVideo('private','live','private')].filter(v=>ids.includes(v.id))});
   }});
   assert.deepEqual(lookups,['videos','playlistItems']);
   return {state:result.state,rows:merge(previous,result,[yt],checkedAt)};
 };
 const pending=makeVideo('ending','none');
 const first=await run(pending,previous,state,now);
 assert.deepEqual(first.rows.map(s=>[s.id,s.status]),[['ongoing','live']]);
 const second=await run(pending,first.rows,first.state,'2026-11-17T10:10:00.000Z');
 assert.deepEqual(second.rows.map(s=>[s.id,s.status]),[['ongoing','live']]);
 const ended=makeVideo('ending','none','public',now);
 const confirmed=await run(ended,second.rows,second.state,'2026-11-17T10:20:00.000Z');
 assert.deepEqual(confirmed.rows.map(s=>[s.id,s.status]).sort(),[['ending','archive'],['ongoing','live']]);
 const expired=await run(ended,second.rows,second.state,'2026-11-17T12:00:00.000Z');
 assert.deepEqual(expired.rows.map(s=>[s.id,s.status]),[['ongoing','live']]);
});
test('YouTube daily search budget is 80, spreads calls over runs, rotates coverage and uses PT reset',async()=>{
 const channels=Array.from({length:80},(_,i)=>({...yt,record_id:'c'+i}));let searchCalls=0;
 const fetcher=async url=>{const route=new URL(url).pathname.split('/').pop();if(route==='search'){searchCalls++;return reply({items:[]});}if(route==='channels')return reply(metadata);return reply({items:[]});};
 let state;
 for(let i=0;i<80;i++){
   searchCalls=0;const result=await Y.collect(channels,{key:'x',now,state,fetcher});state=result.state;
   assert.ok(searchCalls<=1);
 }
 assert.equal(state.search_used,80);
 assert.equal(new Set(state.searched).size,80);
 assert.ok(channels.every(c=>state.searched.includes(c.record_id+':live')));
 searchCalls=0;const rerun=await Y.collect(channels,{key:'x',now,state,fetcher});assert.equal(searchCalls,0);
 const tomorrow=await Y.collect(channels,{key:'x',now:'2026-11-18T10:00:00Z',state:rerun.state,fetcher});
 assert.equal(searchCalls,1);assert.equal(tomorrow.state.searched[0],'c40:live');
 assert.equal(Y.quotaDay('2026-11-18T07:59:59Z'),'2026-11-17');assert.equal(Y.quotaDay('2026-11-18T08:00:00Z'),'2026-11-18');
});
test('YouTube fixed ID is resolved only by exact official handle match and source ledger is unchanged',async()=>{
 const unresolved=all.find(c=>c.youtube_handle&&!c.youtube_channel_id),before=JSON.stringify(unresolved);
 const id='UC'+'a'.repeat(22);let customUrl=unresolved.youtube_handle;
 const fetcher=async url=>{const u=new URL(url),route=u.pathname.split('/').pop();
 if(route==='channels'&&u.searchParams.has('forHandle'))return reply({items:[{id,snippet:{customUrl},contentDetails:{relatedPlaylists:{uploads:'u'}}}]});
 if(route==='search'||route==='playlistItems')return reply({items:[]});return reply(metadata);};
 const r=await Y.collect([unresolved],{key:'x',now,fetcher});assert.equal(r.resolutions[0].status,'verified');assert.equal(r.state.identifiers[unresolved.record_id].id,id);assert.equal(JSON.stringify(unresolved),before);
 customUrl='@different';const missing=await Y.collect([unresolved],{key:'x',now,fetcher});assert.equal(missing.resolutions[0].status,'unresolved');assert.ok(missing.checks.every(x=>x.status==='unresolved_id'));
});
test('YouTube authentication failure blocks additional calls and remains distinct from channel absence',async()=>{
 let calls=0;const r=await Y.collect([yt,{...yt,record_id:'second'}],{key:'private',now,fetcher:async()=>{calls++;return reply({error:{errors:[{reason:'keyInvalid'}]}},400);}});
 assert.equal(calls,1);assert.ok(r.checks.every(c=>c.category==='auth'));assert.doesNotMatch(JSON.stringify(r),/private/);
});
test('Twitch rate limit stops further calls, persists reset, and preserves old streams',{skip:'Twitch全面凍結'},async()=>{
 let calls=0;
 const fetcher=async url=>{calls++;const route=new URL(url).pathname.split('/').pop();if(route==='token')return reply({access_token:'hidden'});if(route==='users')return reply({data:[{id:'1',login:tw.twitch_login}]});return reply({},429,{'retry-after':'3600'});};
 const r=await T.collect([tw],{clientId:'client',clientSecret:'secret',now,fetcher});assert.equal(calls,3);assert.ok(r.checks.every(x=>x.category==='rate_limit'));assert.ok(r.state.retry_after);
 let retried=0;await T.collect([tw],{clientId:'client',clientSecret:'secret',state:r.state,now,fetcher:()=>{retried++;throw Error();}});assert.equal(retried,0);
 const old={...stream(tw),url:tw.channel_url};assert.equal(merge([old],r,[tw],now).length,1);assert.doesNotMatch(JSON.stringify(r),/hidden|secret/);
});
test('Twitch OAuth rejection is an auth failure and not a channel problem',{skip:'Twitch全面凍結'},async()=>{
 await assert.rejects(T.collect([tw],{clientId:'x',clientSecret:'secret',fetcher:async()=>reply({message:'secret'},400)}),e=>e.category==='auth'&&!e.message.includes('secret'));
});
test('Twitch user missing is channel unavailable; missing schedule differs from API failure',{skip:'Twitch全面凍結'},async()=>{
 const r=await T.collect([tw],{clientId:'x',clientSecret:'y',now,fetcher:async url=>new URL(url).pathname.endsWith('/token')?reply({access_token:'t'}):reply({data:[]})});
 assert.ok(r.checks.every(c=>c.status==='channel_unavailable'));
 assert.equal(merge([{...stream(tw),url:tw.channel_url}],r,[tw],now).length,0);
});
test('update uses isolated data directory, handles corrupt cache and records every approval without auth',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'retro-ring-'));
 try{fs.writeFileSync(path.join(dir,'streams.json'),'{bad');const r=await main({dataDir:dir,now,env:{}});assert.equal(r.checks.length,58*3);assert.equal(r.streams.length,0);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'streams.json'))).schema_version,1);
 const v=report(r,all);assert.equal(v.channels.length,58);assert.equal(v.counts.auth_not_configured,174);assert.equal(v.channels.filter(c=>c.identifier==='fixed_id_unresolved').length,10);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('report separates API limit, auth error, channel issue, identity unresolved and successful empty window',()=>{
 const snapshot={generated_at:now,streams:[],checks:[{channel_id:yt.record_id,kind:'live',status:'error',category:'quota'},{channel_id:yt.record_id,kind:'upcoming',status:'error',category:'auth'},{channel_id:yt.record_id,kind:'archive',status:'ok'},{channel_id:tw.record_id,kind:'live',status:'channel_unavailable'},{channel_id:tw.record_id,kind:'upcoming',status:'unresolved_id'}]};
 const r=report(snapshot,[yt,tw]);assert.equal(r.counts.api_limit,1);assert.equal(r.counts.authentication_error,1);assert.equal(r.counts.api_success_no_broadcast_in_scanned_window,1);assert.equal(r.counts.channel_unavailable,undefined);assert.equal(r.counts.channel_id_unresolved,undefined);
});
test('HTTP error reason allowlist cannot leak arbitrary response text',async()=>{
 await assert.rejects(request('https://example.com/',{fetcher:async()=>reply({error:{errors:[{reason:'MY_SECRET'}]}},403)}),e=>!JSON.stringify(e).includes('MY_SECRET')&&e.message==='API_HTTP_403');
});
test('YouTube non-search budget stops at 8000 per PT day without issuing another request',async()=>{
 let calls=0;const r=await Y.collect([yt],{key:'x',now,state:{day:Y.quotaDay(now),search_used:80,rest_used:8000},fetcher:async()=>{calls++;return reply({items:[]});}});
 assert.equal(calls,0);assert.ok(r.checks.every(c=>c.error_code==='API_LOCAL_DAILY_LIMIT'));
});
test('a stopped snapshot hides unconfirmed live cards after 65 minutes without losing upcoming and archive cards',()=>{
 const M=require('../dist/model.js');
 const fetched_at='2026-11-17T08:55:00Z';
 const live=stream(yt,{fetched_at});
 const snapshot={streams:[live,
   stream(yt,{id:'future',status:'upcoming',starts_at:'2026-11-18T00:00:00Z',fetched_at}),
   stream(yt,{id:'past',status:'archive',fetched_at})]};
 assert.deepEqual(M.streams(snapshot,[yt],Date.parse(now)-1).map(s=>s.status),['live','upcoming','archive']);
 assert.deepEqual(M.streams(snapshot,[yt],Date.parse(now)).map(s=>s.status),['upcoming','archive']);
});

test('search 429 does not retry in the one-attempt frame and leaves recent and known live results usable',async()=>{
 const now='2026-11-17T10:04:00.000Z';
 const calls=[], waits=[];
 const cached=stream(yt,{id:'known',fetched_at:'2026-11-17T09:00:00Z'});
 const video=(id)=>({id,snippet:{channelId:yt.youtube_channel_id,title:'エヌアイン完全世界',liveBroadcastContent:'live'},liveStreamingDetails:{actualStartTime:now}});
 const fetcher=async url=>{
   const u=new URL(url), endpoint=u.pathname.split('/').pop();
   calls.push(endpoint);
   if(endpoint==='search')return reply({},429);
   if(endpoint==='channels')return reply(metadata);
   if(endpoint==='playlistItems')return reply({items:[{contentDetails:{videoId:'new'}}]});
   return reply({items:u.searchParams.get('id').split(',').map(video)});
 };
 let time=Date.parse(now);
 const first=await Y.collect([yt],{key:'fixture',now,previous:[cached],fetcher,clock:()=>time,
   pause:async ms=>{waits.push(ms);time+=ms;}});
 assert.deepEqual(calls,['videos','channels','playlistItems','videos','search']);
 assert.deepEqual(waits.filter(ms=>ms>=1000),[]);
 assert.deepEqual(first.telemetry.endpoints.search,{requests:1,rate_limits:1,retries:0,succeeded:0,failed:1,retry_succeeded:0});
 assert.deepEqual(first.streams.map(s=>s.id),['known','new']);
 assert.equal(first.checks.find(c=>c.kind==='live').status,'error');
 assert.equal(first.checks.find(c=>c.kind==='live').endpoint,'search');
 assert.equal(first.checks.find(c=>c.kind==='archive').status,'ok');
 assert.equal(first.checks.find(c=>c.kind==='upcoming').status,'partial');
 calls.length=0;
 const second=await Y.collect([yt],{key:'fixture',now,state:first.state,fetcher});
 assert.deepEqual(calls,['videos','playlistItems']);
 assert.equal(second.streams.length,2);
 assert.equal(second.telemetry.http_429.length,0);
 assert.equal(second.checks.find(c=>c.kind==='live').status,'deferred');
});

test('YouTube batches video lookups across channels and preserves ownership filtering',async()=>{
 const other={...yt,record_id:'other',youtube_channel_id:'UC'+'b'.repeat(22)};
 const byPlaylist=new Map([['one','a'],['two','b']]);
 const calls=[];
 const fetcher=async url=>{
   const u=new URL(url),resource=u.pathname.split('/').pop();
   calls.push(resource);
   if(resource==='channels')return reply({items:[
     {id:yt.youtube_channel_id,contentDetails:{relatedPlaylists:{uploads:'one'}}},
     {id:other.youtube_channel_id,contentDetails:{relatedPlaylists:{uploads:'two'}}},
   ]});
   if(resource==='playlistItems')return reply({items:[
     {contentDetails:{videoId:byPlaylist.get(u.searchParams.get('playlistId'))}},
     {contentDetails:{videoId:'shared'}},
   ]});
   if(resource==='search')return reply({items:[]});
   assert.deepEqual(u.searchParams.get('id').split(',').sort(),['a','b','shared']);
   return reply({items:['a','b','shared'].map(id=>({
     id,snippet:{channelId:id==='b'?other.youtube_channel_id:yt.youtube_channel_id,title:'KOF XI',liveBroadcastContent:'live'},
     liveStreamingDetails:{actualStartTime:now},
   }))});
 };
 const result=await Y.collect([yt,other],{key:'fixture',now,fetcher});
 assert.equal(calls.filter(x=>x==='channels').length,1);
 assert.equal(calls.filter(x=>x==='videos').length,1);
 assert.deepEqual(result.streams.map(s=>[s.id,s.channel_id]),[['a',yt.record_id],['shared',yt.record_id],['b',other.record_id]]);
});

test('honours Retry-After without long waits and keeps unrelated archive cache',async()=>{
 const cached=stream(yt,{id:'old',status:'archive',fetched_at:'2026-11-17T09:00:00Z'});
 const waits=[];
 const fetcher=async url=>{
   const resource=new URL(url).pathname.split('/').pop();
   if(resource==='search')return reply({},429,{'retry-after':'1200'});
   if(resource==='channels')return reply(metadata);
   return reply({items:[]});
 };
 const r=await Y.collect([yt],{key:'fixture',now,fetcher,pause:async ms=>{waits.push(ms);}});
 assert.equal(r.telemetry.search_requests,1);
 assert.ok(waits.every(ms=>ms===120));
 assert.ok(Date.parse(r.state.cooldowns.search.until)-Date.parse(now)>=1200*1000);
 assert.deepEqual(merge([cached],r,[yt],now),[cached]);
});

test('an outage retains old live data for rechecking while the public view hides it',async()=>{
 const old=stream(yt,{id:'old',fetched_at:'2026-11-17T07:59:59Z'});
 const r=await Y.collect([yt],{key:'fixture',previous:[old],now,fetcher:async()=>reply({error:{errors:[{reason:'dailyLimitExceeded'}]}},403)});
 assert.equal(r.telemetry.requests,1);
 assert.equal(r.verified_ids.length,0);
 const merged=merge([old],r,[yt],now);
 assert.deepEqual(merged,[old]);
 assert.equal(require('../dist/model.js').streams({streams:merged},[yt],Date.parse(now)).length,0);
 assert.equal(r.checks[0].category,'quota');
});

test('videos.list cooldown preserves the last observation and recovery archives the same ID',async()=>{
 const old=stream(yt,{fetched_at:'2026-11-17T08:50:00Z'});
 const state={day:Y.quotaDay(now),search_used:80,uploads:{[yt.youtube_channel_id]:{playlist:'u'}}};
 const limited=await Y.collect([yt],{key:'fixture',previous:[old],now,state,fetcher:async url=>
   new URL(url).pathname.endsWith('/videos')
     ?reply({error:{errors:[{reason:'rateLimitExceeded'}]}},429,{'retry-after':'600'})
     :reply({items:[]})});
 const cached=merge([old],limited,[yt],now);
 assert.deepEqual(cached,[old]);
 assert.equal(limited.telemetry.endpoints.videos.requests,1);
 assert.equal(limited.checks.find(c=>c.kind==='live').category,'rate_limit');
 const recoveredAt='2026-11-17T10:10:00.000Z';
 const recovered=await Y.collect([yt],{key:'fixture',previous:cached,now:recoveredAt,state:limited.state,fetcher:async url=>
   reply({items:new URL(url).pathname.endsWith('/videos')?[{
     id:old.id,snippet:{channelId:yt.youtube_channel_id,title:old.title,liveBroadcastContent:'none'},
     liveStreamingDetails:{actualStartTime:old.starts_at,actualEndTime:now}
   }]:[]})});
 const rows=merge(cached,recovered,[yt],recoveredAt);
 assert.deepEqual(rows.map(s=>[s.id,s.status,s.fetched_at]),[[old.id,'archive',recoveredAt]]);
 assert.equal(rows[0].url,old.url);
 assert.equal(recovered.state.cooldowns.videos,undefined);
});

test('429 is reported without a same-run retry; a later frame recovers and clears the warning',async()=>{
 let searchCalls=0,time=Date.parse(now);const waits=[];
 const fetcher=async url=>{
   const resource=new URL(url).pathname.split('/').pop();
   if(resource==='channels')return reply(metadata);
   if(resource==='search'&&++searchCalls===1)return reply({error:{message:'secret-value',errors:[{reason:'rateLimitExceeded'}]}},429,{'retry-after':'12'});
   return reply({items:[]});
 };
 const options={key:'fixture',fetcher,clock:()=>time,pause:async ms=>{waits.push(ms);time+=ms;}};
 const first=await Y.collect([yt],{...options,now});
 assert.equal(first.provider.status,'partial');assert.equal(searchCalls,1);
 assert.equal(first.telemetry.recovered,0);
 assert.deepEqual(first.telemetry.failed_responses,{search:{API_HTTP_429:1}});
 assert.deepEqual(first.telemetry.http_429,[{method:'search.list',request_number:3,reason:'rateLimitExceeded',retry_after_present:true,backoff_elapsed_ms:0}]);
 assert.equal(first.telemetry.endpoints.search.retries,0);
 assert.doesNotMatch(JSON.stringify(first.telemetry),/secret-value|fixture/);
 time=Date.parse(now)+10*60000;
 const result=await Y.collect([yt],{...options,now:new Date(time).toISOString(),state:first.state});
 assert.equal(result.provider.status,'ok');assert.equal(searchCalls,2);
 assert.equal(result.telemetry.http_429.length,0);assert.equal(result.state.cooldowns.search,undefined);
 assert.ok(waits.every(ms=>ms<1000));
});

test('live search uses an existing slot to check for a follow-on broadcast',async()=>{
 const recent={...yt,record_id:'recent',youtube_channel_id:'UC'+'z'.repeat(22)};
 const channels=[yt,recent];
 const search=[];
 const fetcher=async url=>{
   const request=new URL(url);
   const resource=request.pathname.split('/').pop();
   if(resource==='channels')return reply({items:channels.map(c=>({id:c.youtube_channel_id,contentDetails:{relatedPlaylists:{uploads:c.record_id}}}))});
   if(resource==='playlistItems')return reply({items:request.searchParams.get('playlistId')==='recent'?[{contentDetails:{videoId:'ended'}}]:[]});
   if(resource==='search'){
     const id=request.searchParams.get('channelId'),kind=request.searchParams.get('eventType');
     search.push([id,kind]);
     return reply({items:id===recent.youtube_channel_id&&kind==='live'?[{id:{videoId:'new'}}]:[]});
   }
   const id=request.searchParams.get('id');
   const liveStreamingDetails=id==='ended'?{actualStartTime:'2026-11-17T09:00:00Z',actualEndTime:now}:{actualStartTime:now};
   return reply({items:[{id,snippet:{channelId:recent.youtube_channel_id,title:'KOF XI',liveBroadcastContent:id==='ended'?'none':'live'},liveStreamingDetails}]});
 };
 const result=await Y.collect(channels,{key:'fixture',now,fetcher});
 assert.deepEqual(search[0],[recent.youtube_channel_id,'live']);
 assert.equal(search.length,1);
 assert.equal(result.streams.find(s=>s.id==='new').status,'live');
 assert.equal(result.streams.find(s=>s.id==='ended').status,'archive');
});

test('only Cloudflare dispatch automatically collects; push/manual and safe Pages deployment remain wired',()=>{
 const workflow=fs.readFileSync('.github/workflows/update.yml','utf8');
 assert.doesNotMatch(workflow,/schedule:|cron:|check_backup|github\.event\.schedule/);
 assert.match(workflow,/^  workflow_dispatch:\n    inputs:\n      cloudflare:[\s\S]*?type: boolean\n        default: false/m);
 assert.match(workflow,/^  push:\n    branches: \[main\]/m);
 assert.match(workflow,/AUTOMATED_COLLECTION: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.cloudflare == true \}\}/);
 assert.match(workflow,/^  collect:\n    runs-on:/m);
 assert.match(workflow,/id: acquisition\n        if: steps\.recent\.outputs\.mode != 'reuse' && steps\.recent\.outputs\.mode != 'skip'/);
 assert.match(workflow,/^  deploy:\n    needs: collect\n    if: >-[\s\S]*?!cancelled\(\) && needs\.collect\.result == 'success'[\s\S]*?needs\.collect\.outputs\.deployable == 'true'/m);
});

test('Actions logs count deferred live channels separately and redact untrusted 429 payloads',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gesen-log-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const logs=[];
 for(const method of ['log','error'])t.mock.method(console,method,line=>logs.push(line));
 const secret='sentinel-private-value';
 const other={...yt,record_id:'other',youtube_channel_id:'UC'+'b'.repeat(22)};
 const cached=stream(yt,{id:'cached',fetched_at:now});
 fs.writeFileSync(path.join(dir,'streams.json'),JSON.stringify({streams:[cached]}));
 const fetcher=async url=>{
   const resource=new URL(url).pathname.split('/').pop();
   if(resource==='videos')return reply({},503);
   if(resource==='search')return reply({error:{message:secret,errors:[{reason:secret}]}},429,{'retry-after':secret});
   if(resource==='channels')return reply({items:[yt,other].map(c=>({id:c.youtube_channel_id,contentDetails:{relatedPlaylists:{uploads:c.record_id}}}))});
   return reply({items:[]});
 };
 const snapshot=await main({dataDir:dir,now,env:{YOUTUBE_API_KEY:secret},collectors:{YouTube:{
   collect:(_,options)=>Y.collect([yt,other],{...options,fetcher})}}});
 assert.ok(snapshot.streams.some(s=>s.id==='cached'&&s.fetched_at===now));
 const counts=JSON.parse(logs.find(line=>line.startsWith('YouTube live channel checks: ')).split(': ')[1]);
 assert.deepEqual(counts,{ok:0,partial:1,deferred:0,error:1});
 const events=snapshot.telemetry.YouTube.http_429;
 assert.equal(events.length,1);
 assert.ok(events.every(e=>e.reason===null&&e.retry_after_present));
 assert.ok(!logs.join('\n').includes(secret));
});

test('production collection excludes nen0211 and removes only its cached records',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nen-exclusion-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const excluded=production().channels.find(c=>c.youtube_handle==='@nen0211');
 fs.writeFileSync(path.join(dir,'streams.json'),JSON.stringify({generated_at:now,streams:[stream(excluded,{id:'excluded-video'}),stream(yt,{id:'approved-video'})]}));
 let seen;
 const result=await main({dataDir:dir,now,env:{},collectors:{YouTube:{collect:async channels=>{
  seen=channels;return {streams:[],checks:[],provider:{status:'not_configured'}};
 }}}});
 assert.equal(seen.length,58);assert.ok(!seen.some(c=>c.youtube_handle==='@nen0211'));
 assert.deepEqual(result.streams.map(s=>s.id),['approved-video']);
});

test('a confirmed end removes a cached LIVE despite search failure, and the known ID stays tracked until archived',async()=>{
 const before='2026-12-02T14:53:00Z',now='2026-12-02T15:03:00Z',later='2026-12-02T16:03:00Z';
 const old=stream(yt,{id:'ending-audit',fetched_at:before,starts_at:'2026-12-02T14:00:00Z'});
 const run=async(ended,previous,state,at)=>Y.collect([yt],{key:'fixture',now:at,previous,state,fetcher:async url=>{
  const route=new URL(url).pathname.split('/').pop();
  if(route==='channels')return reply(metadata);
  if(route==='search')return reply({},500);
  if(route!=='videos')return reply({items:[]});
  return reply({items:[{id:old.id,snippet:{channelId:yt.youtube_channel_id,title:'終了判定監査',liveBroadcastContent:'none'},
   liveStreamingDetails:{actualStartTime:old.starts_at,...(ended?{actualEndTime:now}:{})}}]});
 }});
 const first=await run(false,[old],{},now);
 assert.equal(first.telemetry.endpoints.videos.requests,1);assert.equal(first.telemetry.search_requests,1);
 assert.deepEqual(merge([old],first,[yt],now),[]);assert.ok(first.state.known[yt.record_id].includes(old.id));
 const second=await run(true,[],first.state,later);
 const rows=merge([],second,[yt],later);assert.equal(rows.length,1);assert.equal(rows[0].status,'archive');assert.equal(rows[0].fetched_at,later);
 assert.equal(second.state.known[yt.record_id].includes(old.id),false);
});

test('deleted Arcade_Replay record is absent from collection and its cached broadcasts are discarded',async t=>{
 const removed={record_id:'P13-YT-UC62wxiLpnU1LptmtOpV_jrg',youtube_channel_id:'UC62wxiLpnU1LptmtOpV_jrg',
  display_name:'Arcade_Replay',platform:'YouTube',channel_url:'https://www.youtube.com/channel/UC62wxiLpnU1LptmtOpV_jrg'};
 assert.ok(!production().channels.some(c=>c.youtube_channel_id===removed.youtube_channel_id));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-replay-removal-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cached=['live','upcoming','archive'].map((status,i)=>stream(removed,{id:'removed-'+i,status,
  ...(status==='upcoming'?{starts_at:'2026-11-18T00:00:00Z'}:{})}));
 fs.writeFileSync(path.join(dir,'streams.json'),JSON.stringify({generated_at:now,streams:[...cached,stream(yt,{id:'approved-video'})]}));
 let called=false;
 const result=await main({dataDir:dir,now,env:{},collectors:{YouTube:{collect:async(channels,options)=>{
  called=true;
  assert.equal(channels.length,58);
  assert.ok(!channels.some(c=>c.record_id===removed.record_id||c.youtube_channel_id===removed.youtube_channel_id));
  assert.ok(!options.previous.some(s=>s.channel_id===removed.record_id));
  return {streams:[],checks:[],provider:{status:'not_configured'}};
 }}}});
 assert.ok(called);
 assert.deepEqual(result.streams.map(s=>s.id),['approved-video']);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'streams.json'))).streams.map(s=>s.id),['approved-video']);
});

test('saved archives survive repeated updates without refetch until 30 days from start',async t=>{
 const M=require('../dist/model.js'),day=86400000,start=Date.parse(now);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'archive-retention-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'streams.json');
 const iso=offset=>new Date(start+offset).toISOString();
 const archive=stream(yt,{status:'archive',starts_at:now,ends_at:iso(1800000),fetched_at:iso(3600000),source_channel_id:yt.youtube_channel_id});
 const live=stream(yt,{id:'unconfirmed',starts_at:now});
 fs.writeFileSync(file,JSON.stringify({schema_version:1,generated_at:archive.fetched_at,streams:[archive,live]}));
 const checks=[{channel_id:yt.record_id,kind:'archive',status:'ok',coverage:'recent_uploads'}];
 const collectors={YouTube:{collect:async()=>({streams:[],checks,provider:{status:'ok'}})}};
 for(const offset of [day+3600000,day+3600001,7*day,29*day,30*day,30*day+1]){
   const expected=offset<=30*day ? [archive] : [];
   await main({dataDir:dir,now:iso(offset),collectors,env:{}});
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   assert.deepEqual(saved.streams,expected);
   assert.deepEqual(M.publicStreams(saved,[yt],start+offset).rows.map(s=>s.id),expected.map(s=>s.id));
 }
});

test('old archives add no lookup requests and verified deletion still removes them',async()=>{
 const archive=stream(yt,{status:'archive',starts_at:'2026-11-09T10:00:00Z',ends_at:'2026-11-10T10:00:00Z',fetched_at:'2026-11-10T10:00:00Z'});
 async function requests(previous){
   const calls=[];
   await Y.collect([yt],{key:'fixture',previous,now,pause:async()=>{},fetcher:async url=>{
     calls.push(String(url));
     return reply(new URL(url).pathname.endsWith('/channels')?metadata:{items:[]});
   }});
   return calls;
 }
 assert.deepEqual(await requests([archive]),await requests([]));
 assert.deepEqual(merge([archive],{checks:[],streams:[],verified_ids:[archive]},[yt],now),[]);
});

test('offline archive reconciliation partitions IDs, checks owners and never infers an end',()=>{
 const {reconcile,restore}=require('../scripts/recover-archives.cjs');
 const archive=id=>stream(yt,{id,url:'https://www.youtube.com/watch?v='+id,status:'archive',ends_at:now,source_channel_id:yt.youtube_channel_id});
 const a=archive('aaa00000001'),b=archive('bbb00000002');
 const c={...archive('ccc00000003'),status:'live',ends_at:undefined};
 const d={...archive('ddd00000004'),starts_at:'2026-10-01T10:00:00Z'};
 const e={...archive('eee00000005'),source_channel_id:'UC'+'x'.repeat(22)};
 const f={...archive('fff00000006'),ends_at:null};
 const current={generated_at:now,streams:[a]};
 const prior={generated_at:now,streams:[a,b,c,d,e,f]};
 const result=reconcile(current,[['one',prior],['two',prior]],production());
 assert.equal(result.unique,6);
 assert.deepEqual(Object.values(result.groups).map(rows=>rows.length),[1,1,1,1,2]);
 assert.equal(result.groups.C[0].row.id,c.id);
 const batch={as_of:now,archives:Object.values(result.groups).flat()};
 const once=restore(current,batch,production());
 assert.deepEqual(once.streams.map(r=>r.id),[a.id,b.id]);
 assert.deepEqual(restore({...current,streams:once.streams},batch,production()).streams,once.streams);
 assert.deepEqual(restore({...current,streams:[{...b,status:'live'}]}, {as_of:now,archives:result.groups.B},production()).streams,[{...b,status:'live'}]);
 assert.deepEqual(restore({...current,generated_at:'2026-12-18T10:00:00Z'},batch,production()).streams,[a]);
});

test('recovery survives collection and 429 without discovery; verified removal wins on replay',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'archive-recovery-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const row=stream(yt,{id:'bbb00000002',url:'https://www.youtube.com/watch?v=bbb00000002',status:'archive',ends_at:now,source_channel_id:yt.youtube_channel_id});
 const recovery={as_of:now,archives:[{row,last_seen:now}]};
 const file=path.join(dir,'streams.json');
 fs.writeFileSync(file,JSON.stringify({generated_at:now,streams:[]}));
 for(const [index,status] of ['ok','error','ok','removed','ok'].entries()){
   const collectors={YouTube:{collect:async(_channels,{previous})=>{
     if(!index)assert.deepEqual(previous,[]);
     return {streams:[],checks:[{channel_id:yt.record_id,kind:'archive',status,category:status==='error'?'rate_limit':undefined}],
       provider:{status},verified_ids:status==='removed'?[row]:[]};
   }}};
   const at=new Date(Date.parse(now)+index*3600000).toISOString();
   await main({dataDir:dir,now:at,env:{},collectors,recovery});
   assert.deepEqual(JSON.parse(fs.readFileSync(file)).streams.map(s=>s.id),index<3?[row.id]:[]);
 }
});
