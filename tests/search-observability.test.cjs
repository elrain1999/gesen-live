const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {request}=require('../scripts/providers/http.cjs');
const {auditRun,auditDirectory}=require('../scripts/audit-search-logs.cjs');
const Y=require('../scripts/providers/youtube.cjs');
const channel=require('./helpers.cjs').production().channels.find(c=>c.youtube_channel_id);
const now='2026-12-03T10:03:00Z',secret='sentinel-API-key-PAT-cookie-secret';
const response=(status,data={items:[]},headers={})=>({ok:status>=200&&status<300,status,headers:{get:name=>headers[name]??null},json:async()=>data});
const body=limit=>({error:{message:secret,status:'RESOURCE_EXHAUSTED',errors:[{reason:'rateLimitExceeded',domain:'usageLimits',message:secret}],details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'RATE_LIMIT_EXCEEDED',metadata:{quota_limit:limit,consumer:secret,api_key:secret}}]}});
test('HTTP diagnostics preserve actual status, quota hints and safe header values without body/header secrets',async()=>{
 for(const [limit,scope] of [['SearchQueriesPerDayPerProject','per_day'],['SearchQueriesPerMinutePerProject','per_minute'],[secret,'unconfirmed']]){
  await assert.rejects(request('https://www.googleapis.com/youtube/v3/search?key='+secret,{clock:()=>Date.parse(now),fetcher:async()=>response(429,body(limit),{
   date:'Thu, 03 Dec 2026 10:03:00 GMT','retry-after':'61','ratelimit-limit':'100','x-ratelimit-remaining':'0','x-ratelimit-reset':secret,'set-cookie':secret,authorization:secret
  })}),error=>{
   const d=error.response_diagnostics;assert.equal(d.status,429);assert.equal(d.quota_scope,scope);assert.equal(d.google_error_info_reason,'RATE_LIMIT_EXCEEDED');
   assert.deepEqual(d.headers,{date:now.replace('00Z','00.000Z'),retry_after_seconds:61,ratelimit_limit:100,x_ratelimit_remaining:0});
   assert.doesNotMatch(JSON.stringify(error),new RegExp(secret));return true;
  });
 }
});
test('malformed Retry-After and unrecognized metadata are not copied; a valid HTTP date is normalized',async()=>{
 for(const [retry,expected] of [[secret,{}],['Thu, 03 Dec 2026 10:04:00 GMT',{retry_after_at:'2026-12-03T10:04:00.000Z'}]]){
  await assert.rejects(request('https://example.com/',{clock:()=>Date.parse(now),fetcher:async()=>response(429,{error:{message:secret,status:secret,errors:[{reason:secret,domain:secret}]}},{'retry-after':retry,date:secret})}),e=>{
   assert.deepEqual(e.response_diagnostics.headers,expected);assert.equal(e.reason,undefined);assert.equal(e.response_diagnostics.google_status,null);
   assert.doesNotMatch(JSON.stringify(e),new RegExp(secret));return true;
  });
 }
});
async function collect(status,{state={},start=now,timer={time:Date.parse(start)},headers={}}={}){
 const waits=[],calls=[];
 const result=await Y.collect([channel],{key:secret,now:start,state:{uploads:{[channel.youtube_channel_id]:{playlist:'u'}},...state},clock:()=>timer.time,pause:async n=>{waits.push(n);timer.time+=n;},fetcher:async url=>{
  const resource=new URL(url).pathname.split('/').pop();calls.push(resource);
  return resource==='search'?response(status,status===429?body('SearchQueriesPerMinutePerProject'):{items:[]},headers):response(200);
 }});
 return {result,waits,calls,timer};
}
test('one real HTTP 429 produces one timed target record and no retry; deferred work produces no phantom 429',async()=>{
 const first=await collect(429);const t=first.result.telemetry;
 assert.equal(t.search_requests,1);assert.equal(t.search.attempts.length,1);assert.equal(t.http_429.length,1);
 const a=t.search.attempts[0];assert.equal(a.kind,'live');assert.equal(a.channel_id,channel.record_id);assert.equal(a.youtube_channel_id,channel.youtube_channel_id);
 assert.equal(a.status,429);assert.equal(a.reason,'rateLimitExceeded');assert.equal(a.succeeded,false);assert.equal(a.response.quota_scope,'per_minute');
 assert.ok(Date.parse(a.finished_at)>=Date.parse(a.started_at));assert.equal(a.local_attempt,1);assert.equal(a.previous_start_at,null);assert.equal(a.start_gap_ms,null);
 assert.equal(t.endpoints.search.retries,0);assert.equal(first.result.provider.status,'partial');assert.doesNotMatch(JSON.stringify(t),new RegExp(secret));
 const next=await collect(200,{state:first.result.state,start:'2026-12-03T10:04:00Z'});
 assert.equal(next.result.telemetry.search.attempts.length,0);assert.equal(next.result.telemetry.http_429.length,0);
});
test('success records the actual HTTP status and persisted search start enforces a 60-second gap',async()=>{
 const first=await collect(206);const a=first.result.telemetry.search.attempts[0];assert.equal(a.status,206);assert.equal(a.succeeded,true);
 const start=new Date(Date.parse(a.started_at)+10000).toISOString();
 const next=await collect(200,{start,state:{...first.result.state,searched:[]}});const b=next.result.telemetry.search.attempts[0];
 assert.ok(b.start_gap_ms>=60000);assert.equal(b.previous_start_at,a.started_at);assert.ok(b.wait_ms>=50000);assert.equal(b.status,200);
});
const telemetry=(requests,limited)=>({search_requests:requests,endpoints:{search:{requests,succeeded:requests-limited,retries:0}},http_429:Array.from({length:limited},()=>({method:'search.list',reason:'rateLimitExceeded'})),search:{live_requests:requests,upcoming_requests:0},daily:{pt_day:'2026-12-03',search_requests:43}});
const log=t=>'2026-12-03T15:04:20.401Z YouTube API telemetry: '+JSON.stringify(t)+'\n';
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'search-audit-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('combined logs exclude test 429 telemetry even when tests print the same telemetry prefix',t=>{
 const dir=fixture(t);
 fs.writeFileSync(path.join(dir,'2_collect.txt'),'##[group]Run npm run validate:api\n'+log(telemetry(1,0))+'##[group]Run npm run build && npm test\n'+log(telemetry(80,80))+secret);
 const r=auditRun(dir,{id:47101921568,created_at:'2026-12-03T12:03:54Z',event:'workflow_dispatch'});
 assert.equal(r.search_requests,1);assert.equal(r.http_429,0);assert.equal(r.succeeded,1);assert.equal(r.pt_day,'2026-12-03');assert.doesNotMatch(JSON.stringify(r),new RegExp(secret));
});
test('per-step logs identify actual 429 target, while a fresh backup has proven zero calls',t=>{
 const dir=fixture(t),root=path.join(dir,'47133912403');fs.mkdirSync(path.join(root,'collect'),{recursive:true});
 fs.writeFileSync(path.join(root,'collect/10_Run npm run validateapi.txt'),log(telemetry(1,1))+'YouTube '+channel.record_id+' live: error search API_HTTP_429 (rateLimitExceeded)\n');
 fs.writeFileSync(path.join(root,'collect/12_Run npm run build && npm test.txt'),log(telemetry(80,80)));
 let r=auditRun(root,{id:47133912403,created_at:'2026-12-03T15:03:21Z'});assert.equal(r.http_429,1);assert.deepEqual(r.failed_targets,[channel.record_id+' live']);assert.equal(r.jst_date,'2026-12-04');
 const skipped=path.join(dir,'46979965280');fs.mkdirSync(skipped);fs.writeFileSync(path.join(skipped,'3_check_backup.txt'),'Schedule backup: last_success_fresh, refresh=false');
 r=auditRun(skipped,{id:46979965280,created_at:'2026-12-02T21:57:49Z'});assert.equal(r.search_requests,0);assert.equal(r.evidence,'backup_skipped');
 const report=auditDirectory(dir,{workflow_runs:[{id:47133912403,created_at:'2026-12-03T15:03:21Z'},{id:46979965280,created_at:'2026-12-02T21:57:49Z'}]});
 assert.equal(report.by_pt_day['2026-12-03'].http_429,1);assert.equal(report.by_pt_day['2026-12-02'].search_requests,0);
});
test('missing acquisition evidence is unknown, never fabricated as zero',t=>{
 const r=auditRun(fixture(t),{id:1});assert.equal(r.search_requests,null);assert.equal(r.evidence,'unavailable');
});

test('cross-run spacing evidence is a lower bound from step start and previous telemetry, not an invented API time',t=>{
 const dir=fixture(t);
 for(const [id,start,end] of [['1','10:03:00','10:04:00'],['2','10:13:00','10:14:00']]){
  fs.mkdirSync(path.join(dir,id));
  fs.writeFileSync(path.join(dir,id,'2_collect.txt'),'2026-12-03T'+start+'.000Z ##[group]Run npm run validate:api\n2026-12-03T'+end+'.000Z YouTube API telemetry: '+JSON.stringify(telemetry(1,0)));
 }
 const r=auditDirectory(dir,{workflow_runs:[{id:1,created_at:'2026-12-03T10:03:00Z'},{id:2,created_at:'2026-12-03T10:13:00Z'}]});
 assert.equal(r.cross_run_gap_lower_bounds.length,1);assert.equal(r.cross_run_gap_lower_bounds[0].lower_bound_ms,9*60000);
});
test('malformed telemetry is unavailable evidence, rather than a fabricated zero',t=>{
 const dir=fixture(t);fs.mkdirSync(path.join(dir,'collect'));
 fs.writeFileSync(path.join(dir,'collect/10_Run npm run validateapi.txt'),'YouTube API telemetry: {}');
 assert.equal(auditRun(dir,{id:1}).search_requests,null);
 const mismatch=telemetry(1,0);mismatch.endpoints.search.requests=2;mismatch.endpoints.search.succeeded=2;
 fs.writeFileSync(path.join(dir,'collect/10_Run npm run validateapi.txt'),log(mismatch));
 const result=auditRun(dir,{id:1});assert.equal(result.search_requests,2);assert.equal(result.local_run_counter,1);assert.equal(result.run_counter_matches,false);
});
