const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {production,now}=require('./helpers.cjs');
const M=require('../dist/model.js');
const {collect}=require('../scripts/providers/twitch.cjs');
const {run}=require('../scripts/collect-twitch.cjs');
const {audit}=require('../scripts/audit-snapshot.cjs');
const registered=M.activeChannels(M.channels(production()));
const channels=registered.filter(c=>c.platform==='Twitch');
const yt=M.youtubeChannels(registered);
const kohatsu=channels.filter(c=>c.twitch_login.startsWith('kouhatsu'));
const options={clientId:'mock-client',clientSecret:'mock-secret',now};
const token={access_token:'mock-token',expires_in:3600};
const reply=(data,status=200,headers={})=>({status,ok:status===200,headers:new Headers(headers),json:async()=>data});
const live=kohatsu.map((c,i)=>({type:'live',id:String(100+i),user_id:c.twitch_user_id,user_login:c.twitch_login,
  user_name:c.display_name,title:'KOF98 対戦',started_at:now,viewer_count:i,thumbnail_url:'https://static-cdn.jtvnw.net/live_user-'+c.twitch_login+'-{width}x{height}.jpg'}));
const mock=(data,status=200,headers)=>async url=>url.endsWith('/token')?reply(token):reply({data},status,headers);

test('nine approved IDs use one live request; five Kohatsu feeds, no VOD or schedule',async()=>{
 assert.deepEqual(channels.map(c=>c.twitch_login).sort(),['fantasistaokayama','gamenewton','kouhatsu','kouhatsu2','kouhatsu3','kouhatsu5','kouhatsu6','newton_ooyama','sab1nuk1']);
 const calls=[];
 const fetcher=async(url,init)=>{
   const u=new URL(url);calls.push(u.pathname);
   if(u.pathname==='/oauth2/token'){
     assert.equal(init.method,'POST');
     assert.equal(init.body.get('grant_type'),'client_credentials');
     return reply(token);
   }
   assert.equal(init.headers.Authorization,'Bearer mock-token');
   assert.deepEqual(u.searchParams.getAll('user_id'),channels.map(c=>c.twitch_user_id));
   return reply({data:live});
 };
 const result=await collect(channels,{...options,fetcher});
 assert.equal(result.provider.status,'ok');
 assert.equal(result.streams.length,5);
 assert.equal(result.streams[0].concurrent_viewers,0);
 assert.match(result.streams[0].thumbnail_url,/480x270/);
 assert.deepEqual(result.streams.map(s=>s.url),kohatsu.map(c=>c.channel_url));
 assert.doesNotMatch(JSON.stringify(result),/mock-(token|secret|client)/);
 await collect(channels,{...options,fetcher,state:result.state});
 assert.deepEqual(calls,['/oauth2/token','/helix/streams','/helix/streams']);
 const expired=await collect(channels,{...options,fetcher,state:result.state,now:new Date(Date.parse(now)+3600000).toISOString()});
 assert.equal(expired.telemetry.oauth,1);
});

test('offline success, malformed ownership, token failure and quota reset',async()=>{
 const offline=await collect(channels,{...options,fetcher:mock([])});
 assert.equal(offline.provider.status,'ok');assert.deepEqual(offline.streams,[]);
 const wrong=await collect(channels,{...options,fetcher:mock([{...live[0],user_login:'other'}])});
 assert.equal(wrong.provider.status,'error');
 const failedToken=await collect(channels,{...options,fetcher:async()=>reply({message:'mock-secret'},400)});
 assert.equal(failedToken.category,'auth');
 assert.equal(failedToken.telemetry.streams,0);
 assert.doesNotMatch(JSON.stringify(failedToken),/mock-secret/);
 const denied=await collect(channels,{...options,state:offline.state,fetcher:mock([],401)});
 assert.equal(denied.state.sealed,undefined);assert.equal(denied.category,'auth');
 for(const status of [200,429]){
   const reset=Date.parse(now)+1200000;
   const result=await collect(channels,{...options,fetcher:mock([],status,{'Ratelimit-Remaining':'0','Ratelimit-Reset':String(reset/1000)})});
   assert.equal(result.state.retryAt,reset);
   const stopped=await collect(channels,{...options,state:result.state,fetcher:mock([])});
   assert.deepEqual(stopped.telemetry,{oauth:0,streams:0});
 }
});

test('independent Twitch step preserves YouTube and never publishes secrets or reuses a stale live',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'twitch-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'streams.json'),cache=path.join(dir,'fetch-state.json');
 const youtube={id:'12345678901',status:'live',channel_id:yt[0].record_id,source_channel_id:yt[0].youtube_channel_id,
   title:'YouTube',starts_at:now,fetched_at:now,url:'https://www.youtube.com/watch?v=12345678901'};
 const snapshot={schema_version:1,generated_at:now,last_success_at:now,providers:{YouTube:{status:'ok'}},streams:[youtube],
   checks:yt.flatMap(c=>['live','upcoming','archive'].map(kind=>({channel_id:c.record_id,kind,status:'ok'})))};
 fs.writeFileSync(file,JSON.stringify(snapshot));fs.writeFileSync(cache,JSON.stringify({YouTube:{search_used:22}}));
 const env={TWITCH_CLIENT_ID:options.clientId,TWITCH_CLIENT_SECRET:options.clientSecret};
 const first=await run({dir,env,fetcher:mock([{...live[0],id:youtube.id}])});
 assert.equal(first.streams.length,2);
 assert.equal(M.streams(first,yt,Date.parse(now)).length,1);
 assert.equal(M.streams(first,registered,Date.parse(now)).length,2);
 assert.ok(audit(first,production(),{now:Date.parse(now),requireOwnership:true}).passed);
 assert.doesNotMatch(fs.readFileSync(file,'utf8')+fs.readFileSync(cache,'utf8'),/mock-(client|secret|token)/);
 const {collectionMode}=await import('../scripts/collection-mode.mjs');
 for(const fetcher of [mock([{...live[0],title:'contact@example.com'}]),mock([],503),async()=>{throw Error('mock-secret')},mock([],429)]){
   const result=await run({dir,env,fetcher});
   assert.deepEqual(result.streams,[youtube]);
   assert.deepEqual(result.checks,snapshot.checks);
   assert.equal(await collectionMode(result,{now:()=>Date.parse(now)}),'skip');
   assert.equal(result.providers.Twitch.status,'error');
   assert.deepEqual(result.providers.YouTube,snapshot.providers.YouTube);
   assert.doesNotMatch(JSON.stringify(result),/mock-(client|secret|token)/);
 }
 assert.equal(JSON.parse(fs.readFileSync(cache)).YouTube.search_used,22);
});

test('Newton tournament feeds retain distinct owners and share one venue',async()=>{
 const feeds=channels.filter(c=>['gamenewton','newton_ooyama'].includes(c.twitch_login));
 const rows=feeds.map((c,i)=>({...live[0],id:String(200+i),user_id:c.twitch_user_id,user_login:c.twitch_login,user_name:c.display_name}));
 const result=await collect(channels,{...options,fetcher:mock(rows)});
 assert.equal(result.telemetry.streams,1);
 assert.deepEqual(result.streams.map(s=>[s.source_channel_id,s.channel_id]),
   [['72552651','CH-13-000003'],['41255767','CH-13-000010']]);
 const catalog=M.archiveCatalog(registered);
 for(const stream of result.streams)assert.equal(catalog.groups.get(stream.channel_id),'newton');
});
