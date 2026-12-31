"""Private survey10 inventory. Use a new directory for each review, reuse it only to resume."""
import datetime as dt
import json
import os
from pathlib import Path
import random
import sys
import time
import urllib.parse
import urllib.request
import urllib.error

LIMIT = 370

def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    tmp.replace(path)


def private_path(value):
    path = Path(value).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError('use a private directory outside the checkout')
    return path


def collect(folder, request):
    folder.mkdir(parents=True, exist_ok=True)
    ledger = folder / 'usage.json'
    calls = json.loads(ledger.read_text()) if ledger.exists() else {}

    def api(endpoint, **params):
        if sum(calls.values()) >= LIMIT:
            raise RuntimeError('budget exhausted')
        calls[endpoint] = calls.get(endpoint, 0) + 1
        save(ledger, calls)
        return request(endpoint, params)

    if os.getenv('GITHUB_RUN_ATTEMPT','1')!='1':raise RuntimeError()
    catalog={}
    def pages(endpoint,cap,**params):
        token=''
        for _ in range(cap):
            res=api(endpoint,part='snippet,contentDetails',maxResults=50,**params,**({'pageToken':token} if token else {}))
            yield res
            token=res.get('nextPageToken')
            if not token:break
    def details(ids):
        return api('videos',part='snippet,contentDetails,liveStreamingDetails,status',id=','.join(ids),
            fields='items(id,snippet(channelId,channelTitle,title,publishedAt,description,liveBroadcastContent),contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime),status/privacyStatus)').get('items',[])
    pls=['PLL4AqmyQtbMpKHYj9CThNQgQEcr-cse9w', 'PLH66CT10RjNy8xGeCI6RgHz-kM19CQUCK', 'PLos6t4MOzC_wFhKdIb5GKE0u9g9ppyl-r', 'PLfrjiySYIrkRBP9e8YharwyC0b93lCreB', 'PLfrjiySYIrkRwki0PRYKOJjnV3xH6A6L2', 'PLfrjiySYIrkQbIvxBvpsFMtf426ZsZgTr', 'PLfrjiySYIrkTBDyER134r_KuF9MBfEfqR', 'PLfrjiySYIrkT6n6VhZlLp4dOU1K6DdzoD', 'PLfrjiySYIrkSwUkghhcRD5X6J0TNmrjM0', 'PLfrjiySYIrkR6Ls8q-RZtmQzZh36YnEy-', 'PLfrjiySYIrkTo7WlynelfpXeKV65L2dIR', 'PLfrjiySYIrkTGwkyOFKovuQHyercl9Cz0', 'PLfrjiySYIrkQXsvQNbKKT2jXSWaIgvgjk', 'PLfrjiySYIrkQWh1vddhoLBtaMw9SU3qPt', 'PLfrjiySYIrkQbOARSeohCrKqmZm3dT-pM', 'PLfrjiySYIrkTPaokWzl_m_UPinRVFdTuZ', 'PLcfWz_Zm4HQ4', 'PLB6IYfm99-6gKHRaZOjmWsA81LRGOMyap']
    import re
    def lookup(**kw):
        return api('channels',part='snippet,contentDetails,statistics',maxResults=50,fields='items(id,snippet(title,description,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)',**kw).get('items',[])
    def recover(e):
        if e.code not in (400,404):raise e
    ids={'E201':'UCbkry822wDjrcAYlBqBr97A','Honda':'UCP5HnqdhRFOibqgjnKPpjqQ','FG':'UCJAr_jqbbx-vWEsRsUCPQ7A'}
    ex=details(['ndGURokx17Q'])
    if ex:ids['F1Rcheck']=ex[0]['snippet']['channelId']
    for x in lookup(id=','.join(ids.values())):catalog[next(k for k,v in ids.items() if v==x['id'])]=x
    for h in 'kilyJJ arcanakit 12maniaufomachida80 tennkawa 白上野 deemodudley f1b512 lilylilith5458 hekky_channel TXShowdownFGC RETROHK hismit3rd fg9730 maruko9774 akirananajo'.split():
        try:r=lookup(**({'forUsername':h} if h=='akirananajo' else {'forHandle':'@'+h}))
        except urllib.error.HTTPError as e:recover(e);continue
        if r:catalog[h]=r[0]
    save(folder/'catalog.json',catalog)
    def listing(pid,cap,stop):
        pp=[]
        try:
            for p in pages('playlistItems',cap,playlistId=pid,fields='nextPageToken,items(contentDetails/videoId,snippet(title,publishedAt,videoOwnerChannelId))'):
                pp.append(p)
                if sum(calls.values())>=stop:break
        except urllib.error.HTTPError as e:recover(e)
        return dict(items=[x for p in pp for x in p.get('items',[])],done=bool(pp and not pp[-1].get('nextPageToken')))
    seen=set()
    def scan(h,vs,stop):
        d=folder/h
        d.mkdir(exist_ok=True)
        want=[x for x in dict.fromkeys(vs) if x not in seen]
        for i in range(0,len(want),50):
            if sum(calls.values())>=stop:return
            part=want[i:i+50]
            data=details(part)
            save(d/('%04d.json'%len(list(d.glob('*.json')))),dict(want=part,videos=[v for v in data if v['status']['privacyStatus']=='public'],checked=dt.datetime.now(dt.timezone.utc).isoformat()))
            seen.update(part)
    def vids(l):return [x['contentDetails']['videoId'] for x in l['items']]
    for h,c in catalog.items():
        if h=='E201':continue
        try:
            ll=next(pages('playlists',1,channelId=c['id'],fields='nextPageToken,items(id,snippet/title,contentDetails/itemCount)'))
            save(folder/(h+'.play'),ll)
        except urllib.error.HTTPError as e:recover(e)
        l=listing(c['contentDetails']['relatedPlaylists']['uploads'],{'hekky_channel':15,'RETROHK':6,'TXShowdownFGC':5,'hismit3rd':3}.get(h,1),80)
        save(folder/(h+'.lst'),l)
        if h in ['hekky_channel','RETROHK']:
            scan(h,[x['contentDetails']['videoId'] for x in l['items'] if h=='RETROHK' or re.search('高円寺|cube',x['snippet']['title'],re.I)],90)
    if 'E201' in catalog:
        l=listing(catalog['E201']['contentDetails']['relatedPlaylists']['uploads'],180,240)
        save(folder/'E201.lst',l)
        scan('E201',list(reversed(vids(l))),LIMIT)
    for i,pid in enumerate(pls):
        if sum(calls.values())>=LIMIT:break
        l=listing(pid,4,LIMIT)
        save(folder/(pid+'.lst'),l)
        scan('p'+str(i),vids(l),LIMIT)
    for h in ['akirananajo','arcanakit','FG','12maniaufomachida80','tennkawa','F1Rcheck','白上野','lilylilith5458','kilyJJ','deemodudley','f1b512']:
        if h not in catalog or sum(calls.values())>=LIMIT-1:continue
        l=json.loads((folder/(h+'.lst')).read_text())
        if not l['done']:
            l=listing(catalog[h]['contentDetails']['relatedPlaylists']['uploads'],min(80,(LIMIT-sum(calls.values()))//2),LIMIT)
            save(folder/(h+'.lst'),l)
        scan(h,vids(l),LIMIT)

def youtube(endpoint, params):
    time.sleep(0.08 + random.random()*0.04)
    url = 'https://www.googleapis.com/youtube/v3/' + endpoint + '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'X-Goog-Api-Key': os.environ['YOUTUBE_API_KEY']})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.load(response)


if __name__ == '__main__':
    try:
        os.umask(0o077)
        collect(private_path(sys.argv[1]), youtube)
    except Exception as exc:
        print('Stopped:', type(exc).__name__, getattr(exc, 'code', ''), flush=True)
        sys.exit(1)
