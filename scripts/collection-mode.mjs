import {appendFileSync,readFileSync} from 'node:fs';
import auditModule from './audit-snapshot.cjs';
import {pathToFileURL} from 'node:url';
import {isRecent,readPublishedSnapshot,snapshotTimes} from '../cloudflare/worker.mjs';

const registry=JSON.parse(readFileSync(new URL('../data/channels.public.json',import.meta.url),'utf8'));
const earlyReuseWindow=5*60000;
function collectionSlot(time){
  const hourly=new Date(time+9*3600000).getUTCHours()<17;
  return `${hourly?'hour':'quarter'}:${Math.floor(time/(hourly?3600000:900000))}`;
}

export async function collectionMode(snapshot,{fetcher=fetch,now=Date.now,key='',publish=false}={}){
  const checkedAt=now();
  const cached=snapshotTimes(snapshot,checkedAt);
  // Never reuse a partial/error result, even when a previous attempt just finished.
  if(!cached||cached.success!==cached.generated||snapshot.providers?.YouTube?.status!=='ok'||
    collectionSlot(cached.generated)!==collectionSlot(checkedAt))return 'fetch';
  // Preserve normal freshness limits (50 min / 12 min); allow a 5-minute
  // successful overlap before :10, e.g. 07:06 -> 07:10 in the same hourly slot.
  if(!isRecent(cached.generated,checkedAt)&&checkedAt-cached.generated>=earlyReuseWindow)return 'fetch';
  try{
    if(!Array.isArray(snapshot.checks)||!snapshot.checks.length||
      snapshot.checks.some(c=>!c||!['ok','partial','not_available'].includes(c.status))||
      !auditModule.audit(snapshot,registry,{now:checkedAt,requireOwnership:true}).passed)return 'fetch';
  }catch{return 'fetch';}
  if(!publish)return 'skip';

  // Cache is saved before Pages deploys. Reuse a successful unpublished collection.
  const published=await readPublishedSnapshot(fetcher,now,'actions-'+key);
  return published&&published.generated>=cached.generated?'skip':'reuse';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let snapshot;
  try{snapshot=JSON.parse(readFileSync('data/streams.json','utf8'));}catch{}
  const key=process.env.GITHUB_RUN_ID+'-'+process.env.GITHUB_RUN_ATTEMPT;
  const mode=await collectionMode(snapshot,{key,publish:process.env.PUBLISH_PAGES==='true'});
  console.log('Automatic collection mode:',mode);
  appendFileSync(process.env.GITHUB_OUTPUT,`mode=${mode}\n`);
}
