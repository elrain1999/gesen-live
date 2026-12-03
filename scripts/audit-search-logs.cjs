// Read saved, extracted GitHub job logs. No network, credentials or YouTube requests.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {quotaDay}=require('./providers/youtube.cjs');
const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const read=file=>file?fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''):'';
const jsonLine=(source,prefix)=>{
 const line=source.split('\n').find(l=>l.includes(prefix));
 if(!line)return null;try{return JSON.parse(line.slice(line.indexOf(prefix)+prefix.length));}catch{return null;}
};
function auditRun(dir,metadata={}){
 const names=files(dir),combined=names.find(n=>/^\d+_collect\.txt$/.test(path.basename(n)));
 const step=names.find(n=>path.basename(path.dirname(n))==='collect'&&/Run npm run validate:?api\.txt$/.test(n));
 const raw=read(combined),marker='##[group]Run npm run validate:api';
 let source=read(step);
 if(!step){
  if(raw.includes('\tRun npm run validate:api\t'))source=raw.split('\n').filter(l=>l.includes('\tRun npm run validate:api\t')).join('\n');
  else if(raw.includes(marker))source=raw.slice(raw.indexOf(marker)+marker.length).split('##[group]')[0];
 }
 const candidate=jsonLine(source,'YouTube API telemetry: ');
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 const measured=candidate?.endpoints?.search;
 const telemetry=candidate&&valid(candidate.search_requests)&&Array.isArray(candidate.http_429)&&candidate.endpoints&&!Array.isArray(candidate.endpoints)&&
  (measured===undefined?candidate.search_requests===0:(valid(measured?.requests)&&valid(measured?.succeeded)&&valid(measured?.retries)))?candidate:null;
 const validationHeader=(read(step)||raw).split('\n').find(l=>l.includes(marker));
 const validationStart=validationHeader?.match(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/)?.[0]||null;
 const preTests=raw.split('##[group]Run npm run build')[0];
 const reservation=jsonLine(read(names.find(n=>/Reserve shared search budget\.txt$/.test(n)))||preTests,'Search reservation: ');
 const backup=names.filter(n=>/^\d+_check_backup\.txt$/.test(path.basename(n))).map(read).join('\n');
 const skipped=!telemetry&&backup.includes('Schedule backup: last_success_fresh, refresh=false');
 const statusSource=read(names.find(n=>/^\d+_acquisition_status\.txt$/.test(path.basename(n))))||read(names.find(n=>/Report acquisition and publication status\.txt$/.test(n)));
 const state=jsonLine(statusSource,'YouTube acquisition: ')?.state;
 const stats=telemetry?.endpoints?.search;
 const errors=source.split('\n').filter(l=>/YouTube CH-\d{2}-\d{6} (live|upcoming): error search API_HTTP_429/.test(l));
 const id=metadata.id||Number(path.basename(dir));
 const created=metadata.created_at||null;
 return {run_id:id,url:'https://github.com/elrain1999/gesen-live/actions/runs/'+id,created_at:created,
  event:metadata.event||null,pt_day:telemetry?.daily?.pt_day||(created?quotaDay(created):null),
  jst_date:created?new Date(Date.parse(created)+9*3600000).toISOString().slice(0,10):null,
  evidence:telemetry?'acquisition_telemetry':skipped?'backup_skipped':'unavailable',
  search_requests:telemetry?count(stats?.requests):skipped?0:null,
  local_run_counter:telemetry?.search_requests??null,
  run_counter_matches:telemetry?count(stats?.requests)===telemetry.search_requests:null,
  succeeded:telemetry?count(stats?.succeeded):skipped?0:null,
  http_429:telemetry?(telemetry.http_429||[]).filter(e=>e.method==='search.list').length:skipped?0:null,
  retries:telemetry?count(stats?.retries):skipped?0:null,
  live_requests:telemetry?.search?count(telemetry.search.live_requests):null,
  upcoming_requests:telemetry?.search?count(telemetry.search.upcoming_requests):null,
  local_cumulative:telemetry?.daily?.search_requests??null,shared_reserved:reservation?.used??null,
  reservation_reason:reservation?.reason||null,
  acquisition_state:['SUCCESS','PARTIAL','FAILURE'].includes(state)?state:null,
  failed_targets:[...new Set(errors.map(l=>l.match(/CH-\d{2}-\d{6} (live|upcoming)/)[0]))],
  reasons:[...new Set((telemetry?.http_429||[]).map(e=>['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded'].includes(e.reason)?e.reason:'unrecognized'))],
  // This is the telemetry log time, not an invented historical HTTP start time.
  acquisition_step_started_at:validationStart,
  telemetry_observed_at:source.split('\n').find(l=>l.includes('YouTube API telemetry: '))?.match(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/)?.[0]||null,
  source_sha256:source?crypto.createHash('sha256').update(source).digest('hex'):null};
}
function totals(rows,key){
 const groups={};for(const row of rows){
  const group=groups[row[key]||'unknown']??={runs:0,measured_runs:0,unavailable:0,search_requests:0,succeeded:0,http_429:0,retries:0};
  group.runs++;if(row.search_requests===null){group.unavailable++;continue;}group.measured_runs++;
  for(const name of ['search_requests','succeeded','http_429','retries'])group[name]+=row[name];
 }return groups;
}
function auditDirectory(dir,manifest={workflow_runs:[]}){
 const rows=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^\d+$/.test(e.name))
  .map(e=>auditRun(path.join(dir,e.name),manifest.workflow_runs.find(r=>String(r.id)===e.name)))
  .sort((a,b)=>(a.created_at||'').localeCompare(b.created_at||'')||a.run_id-b.run_id);
 const bounds=[];let previous;
 for(const row of rows.filter(r=>r.search_requests>0)){
  if(previous&&row.acquisition_step_started_at&&previous.telemetry_observed_at)bounds.push({pt_day:row.pt_day,previous_run:previous.run_id,run:row.run_id,lower_bound_ms:Date.parse(row.acquisition_step_started_at)-Date.parse(previous.telemetry_observed_at)});
  previous=row;
 }
 return {rows,by_pt_day:totals(rows,'pt_day'),by_jst_date:totals(rows,'jst_date'),cross_run_gap_lower_bounds:bounds};
}
if(require.main===module){
 const [directory,manifestFile,output]=process.argv.slice(2);
 if(!directory||!manifestFile||!output)throw Error('Usage: node scripts/audit-search-logs.cjs EXTRACTED_DIR RUNS_JSON OUTPUT_JSON');
 const result=auditDirectory(directory,JSON.parse(fs.readFileSync(manifestFile,'utf8')));
 fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 const fields=['run_id','created_at','event','pt_day','jst_date','evidence','search_requests','local_run_counter','run_counter_matches','succeeded','http_429','retries','live_requests','upcoming_requests','local_cumulative','shared_reserved','acquisition_state','failed_targets','reasons','acquisition_step_started_at','telemetry_observed_at','source_sha256','url'];
 fs.writeFileSync(output.replace(/\.json$/,'')+'.csv',[fields.join(','),...result.rows.map(r=>fields.map(k=>'"'+String(r[k]??'').replaceAll('"','""')+'"').join(','))].join('\n')+'\n');
 console.log(JSON.stringify({by_pt_day:result.by_pt_day,by_jst_date:result.by_jst_date}));
}
module.exports={auditRun,auditDirectory};
