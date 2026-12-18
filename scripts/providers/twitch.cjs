const crypto = require('node:crypto');
const forbidden = require('../public-content.cjs');
const M = require('../../dist/model.js');

// Only authenticated ciphertext goes into the private collection cache.
// A rotated client ID or secret invalidates the old cache entry.
function seal(token,key) {
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const body=Buffer.concat([cipher.update(JSON.stringify(token)),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');
}
function unseal(value,key) {
  try {
    const data=Buffer.from(value,'base64');
    const cipher=crypto.createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    cipher.setAuthTag(data.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]));
  } catch { return null; }
}

async function collect(channels,{clientId,clientSecret,state={},now=new Date().toISOString(),fetcher=fetch}={}) {
  const time=Date.parse(now);
  const telemetry={oauth:0,streams:0};
  const next={...state};
  const result=(status,streams=[],category)=>({provider:{status},streams,state:next,telemetry,category});
  if (!clientId || !clientSecret) return result('not_configured');
  if (!channels.length) return result('ok');
  if (next.retryAt>time) return result('error',[],'backoff');
  delete next.retryAt;
  const key=crypto.createHmac('sha256',clientSecret).update('gesen-live/twitch/'+clientId).digest();
  let token=unseal(next.sealed,key);
  const request=async(url,options)=>{
    const response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
    if (response.status===429 || response.headers.get('ratelimit-remaining')==='0') {
      const reset=Number(response.headers.get('ratelimit-reset'))*1000;
      const retry=Number(response.headers.get('retry-after'))*1000;
      next.retryAt=Math.max(time+60000,Number.isFinite(reset)?reset:0,Number.isFinite(retry)?time+retry:0);
    }
    if (!response.ok) {
      if (response.status===401 || response.status===403) delete next.sealed;
      const auth=response.status===401 || response.status===403 || response.status===400;
      if (auth) next.retryAt=Math.max(next.retryAt||0,time+600000);
      throw new Error(response.status===429?'rate_limit':auth?'auth':'service');
    }
    return response.json();
  };
  try {
    if (!token || token.expires<=time+300000) {
      telemetry.oauth++;
      const auth=await request('https://id.twitch.tv/oauth2/token',{method:'POST',
        body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,grant_type:'client_credentials'})});
      if (typeof auth.access_token!=='string'||!auth.access_token||!Number.isSafeInteger(auth.expires_in)||auth.expires_in<=0) throw Error('auth');
      token={value:auth.access_token,expires:time+auth.expires_in*1000};
      next.sealed=seal(token,key);
    }
    const owners=new Map(channels.map(c=>[c.twitch_user_id,c]));
    const params=new URLSearchParams({first:'100',type:'live'});
    for(const id of owners.keys()) params.append('user_id',id);
    telemetry.streams++;
    const {data}=await request('https://api.twitch.tv/helix/streams?'+params,{
      headers:{'Client-ID':clientId,Authorization:'Bearer '+token.value}});
    if (!Array.isArray(data)) throw Error('service');
    const streams=[],seen=new Set();
    for(const row of data) {
      const c=owners.get(row.user_id);
      if (!c || row.user_login!==c.twitch_login || row.type!=='live' || !/^\d+$/.test(row.id) ||
          typeof row.id!=='string' || !Number.isFinite(Date.parse(row.started_at)) ||
          Date.parse(row.started_at)>time+300000 || typeof row.title!=='string' || !row.title.trim()) throw Error('service');
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      const image=String(row.thumbnail_url||'').replace('{width}','480').replace('{height}','270');
      streams.push({id:row.id,channel_id:c.record_id,source_channel_id:row.user_id,status:'live',
        title:row.title,starts_at:row.started_at,fetched_at:now,kind:'broadcast',url:c.channel_url,
        broadcaster_name:typeof row.user_name==='string'?row.user_name:c.display_name,
        thumbnail_url:M.safeUrl(image,'Twitch',true),
        concurrent_viewers:Number.isSafeInteger(row.viewer_count)&&row.viewer_count>=0?row.viewer_count:null});
    }
    const serialized=JSON.stringify(streams);
    if (forbidden(serialized) || [clientId,clientSecret,token.value].some(value=>serialized.includes(value))) throw Error('service');
    return result('ok',streams);
  } catch (e) {
    const category=['rate_limit','auth'].includes(e?.message)?e.message:'service';
    return result('error',[],category);
  }
}
module.exports={collect};
