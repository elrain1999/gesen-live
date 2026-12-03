// Never record header/body text. Only known statuses, numeric limits and parsed dates.
const stamp=value=>{
  if(typeof value!=='string'||!/^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value))return null;
  const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():null;
};
const numeric=value=>typeof value==='string'&&/^\d{1,15}$/.test(value)?Number(value):null;
function responseDiagnostics(response,data,now){
  const get=name=>response.headers?.get(name)??null,headers={};
  const date=stamp(get('date'));if(date)headers.date=date;
  const retry=get('retry-after'),seconds=numeric(retry),at=stamp(retry);
  if(seconds!==null)headers.retry_after_seconds=seconds;
  else if(at)headers.retry_after_at=at;
  for(const name of ['ratelimit-limit','ratelimit-remaining','ratelimit-reset','x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset']){
    const n=numeric(get(name));if(n!==null)headers[name.replaceAll('-','_')]=n;
  }
  const statuses=new Set(['RESOURCE_EXHAUSTED','PERMISSION_DENIED','UNAUTHENTICATED','INVALID_ARGUMENT','INTERNAL','UNAVAILABLE']);
  const domains=new Set(['usageLimits','youtube.quota','youtube.rateLimit','global']);
  const domain=data?.error?.errors?.[0]?.domain;
  const info=Array.isArray(data?.error?.details)?data.error.details.find(d=>d?.['@type']==='type.googleapis.com/google.rpc.ErrorInfo'):null;
  // Distinguish explicit per-day/per-minute metadata without copying arbitrary metadata.
  const limit=info?.metadata?.quota_limit;
  const limits=new Set(['SearchQueriesPerDayPerProject','SearchQueriesPerMinutePerProject','SearchQueriesPerMinutePerUser','QueriesPerDayPerProject','QueriesPerMinutePerProject','QueriesPerMinutePerUser']);
  const scope=typeof limit==='string'&&/PerDay/i.test(limit)?'per_day':typeof limit==='string'&&/PerMinute/i.test(limit)?'per_minute':'unconfirmed';
  return {status:Number.isInteger(response.status)?response.status:null,observed_at:new Date(now).toISOString(),redirected:response.redirected===true,headers,
    google_status:statuses.has(data?.error?.status)?data.error.status:null,
    google_domain:domains.has(domain)?domain:null,
    google_error_info_reason:['RATE_LIMIT_EXCEEDED','QUOTA_EXCEEDED','DAILY_LIMIT_EXCEEDED'].includes(info?.reason)?info.reason:null,quota_scope:scope,quota_limit_id:limits.has(limit)?limit:null,quota_limit_value:numeric(info?.metadata?.quota_limit_value)};
}
module.exports={responseDiagnostics};
