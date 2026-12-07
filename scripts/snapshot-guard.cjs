const fs=require('node:fs');
const {setTimeout:delay}=require('node:timers/promises');
const {atomicWrite}=require('./update.cjs');
function times(s){
  const generated=Date.parse(s?.generated_at),success=Date.parse(s?.last_success_at);
  return s?.schema_version===1&&Array.isArray(s.streams)&&Array.isArray(s.checks)&&Number.isFinite(generated)&&generated<=Date.now()&&(!s.last_success_at||(Number.isFinite(success)&&success<=generated))?{generated,success:Number.isFinite(success)?success:0}:null;
}
function canReplace(candidate,current){
  const a=times(candidate),b=times(current);
  return !!a&&(!b||(a.generated>=b.generated&&a.success>=b.success));
}
const networkCodes=new Set(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET']);
function failure(code,fields={}){return Object.assign(Error(code),{code,...fields});}
function networkFailure(error){
  const cause=error?.cause?.code||error?.code;
  return failure(['AbortError','TimeoutError'].includes(error?.name)?'PUBLISHED_SNAPSHOT_TIMEOUT':'PUBLISHED_SNAPSHOT_NETWORK_ERROR',
    {retryable:true,...(networkCodes.has(cause)?{network_code:cause}:{})});
}
function diagnostic(error){
  const codes=new Set(['PUBLISHED_SNAPSHOT_HTTP_ERROR','PUBLISHED_SNAPSHOT_TIMEOUT','PUBLISHED_SNAPSHOT_NETWORK_ERROR','PUBLISHED_SNAPSHOT_INVALID_JSON','PUBLISHED_SNAPSHOT_INVALID','SNAPSHOT_ROLLBACK_REFUSED']);
  return {reason:codes.has(error?.code)?error.code:'SNAPSHOT_GUARD_INTERNAL_ERROR',
    ...(Number.isInteger(error?.status)&&error.status>=100&&error.status<=599?{http_status:error.status}:{}),
    ...(networkCodes.has(error?.network_code)?{network_code:error.network_code}:{}),
    ...(Number.isInteger(error?.attempts)?{attempts:error.attempts}:{})};
}
async function published({fetcher=fetch,pause=delay,logger=console}={}){
  // Retry only public JSON reads, never YouTube requests or unverified local data.
  for(let attempt=1;attempt<=3;attempt++){
    try{
      let response;
      try{
        response=await fetcher('https://elrain1999.github.io/gesen-live/streams.json?freshness='+Date.now(),{cache:'no-store',headers:{accept:'application/json','cache-control':'no-cache'},redirect:'manual',signal:AbortSignal.timeout(10000)});
      }catch(error){throw networkFailure(error);}
      if(!response.ok)throw failure('PUBLISHED_SNAPSHOT_HTTP_ERROR',{status:response.status,retryable:response.status===408||response.status===429||response.status>=500&&response.status<=599});
      let data;
      try{data=await response.json();}
      catch(error){throw error?.name==='SyntaxError'?failure('PUBLISHED_SNAPSHOT_INVALID_JSON'):networkFailure(error);}
      if(!times(data))throw failure('PUBLISHED_SNAPSHOT_INVALID');
      return data;
    }catch(error){
      error.attempts=attempt;
      if(!error.retryable||attempt===3)throw error;
      const wait=attempt===1?500:1500;
      logger.warn('Published snapshot read will retry: '+JSON.stringify({...diagnostic(error),retry_in_ms:wait}));
      await pause(wait);
    }
  }
}
async function guard(mode,options={}){
  // Fail closed on an unproven public read, even if a valid local cache exists.
  const live=await published(options);
  const filename=mode==='restore'?'data/streams.json':'dist/streams.json';
  let local;try{local=JSON.parse(fs.readFileSync(filename));}catch{}
  if(mode==='restore'){
    if(!canReplace(local,live)){
      atomicWrite(filename,live);
      console.log('Restored newer published snapshot; API state remains separate');
    }
  }else if(!canReplace(local,live))throw failure('SNAPSHOT_ROLLBACK_REFUSED');
}
async function run(mode,{env=process.env,logger=console,...options}={}){
  try{await guard(mode,{...options,logger});return 0;}
  catch(error){
    const phase=mode==='restore'?'restore':'publish';
    const details={phase,...diagnostic(error)};
    if(env.GITHUB_STEP_SUMMARY)fs.appendFileSync(env.GITHUB_STEP_SUMMARY,
      '## Snapshot freshness guard: FAILURE\n\n'+JSON.stringify(details)+'\n\n'+
      (phase==='restore'?'Stopped before YouTube acquisition; acquisition evidence is not expected.':'Publication blocked; previous published data is retained.')+'\n');
    logger.error('::error::SNAPSHOT_FRESHNESS_NOT_PROVEN: '+JSON.stringify(details));
    return 1;
  }
}
if(require.main===module)run(process.argv[2]).then(code=>{process.exitCode=code;});
module.exports={times,canReplace,guard,diagnostic,run};
