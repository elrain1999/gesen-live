import re,unicodedata
def wanted(title):
    title = unicodedata.normalize("NFKC", title).lower().replace('激闘劇場','')
    return re.search(r'闘劇|闘げき|斗剧|tou?[- ]?geki|super[ ._-]*battle[ ._-]*opera|(?<![a-z])s[. _-]?b[. _-]?o(?![a-z])|arcadia[ ._-]*cup|(?<![a-z])evo(?![a-z])|evojapan|evolution (?:2|championship)',title)

"""Private extra7 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 558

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
    catalog={}
    for h in ['GameAchoReplayMuseum','kouhatsu','Goldenrody','qab4524','TenkidoFGC','格ゲー喫茶ハメじゅん','3rdSTRIKE']:
        r=api('channels',forHandle='@'+h,part='snippet,contentDetails,statistics',fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)').get('items',[])
        if r:catalog[h]=r[0]
    save(folder/'catalog.json',catalog)
    seen=set()
    def scan(h,ids):
        d=folder/h
        d.mkdir(exist_ok=True)
        for i in range(0,len(ids),50):
            if sum(calls.values())>=LIMIT-1:break
            part=ids[i:i+50]
            want=[x for x in dict.fromkeys(part) if x not in seen]
            vs=details(want) if want else []
            seen.update(want)
            save(d/('%04d.json'%i),dict(ids=part,want=want,videos=[v for v in vs if v['status']['privacyStatus']=='public'],checked=dt.datetime.now(dt.timezone.utc).isoformat()))
    for h in ['TenkidoFGC','格ゲー喫茶ハメじゅん']:
        if h not in catalog:continue
        for pl in next(pages('playlists',1,channelId=catalog[h]['id'],fields='items(id,snippet/title)')).get('items',[]):
            if h=='TenkidoFGC' and not re.search('topanga|2013|evo series',pl['snippet']['title'],re.I):continue
            try:
                parts=list(pages('playlistItems',5,playlistId=pl['id'],fields='nextPageToken,items/contentDetails/videoId'))
                save(folder/(pl['id']+'.json'),dict(info=pl,parts=parts))
                scan('p'+pl['id'],[x['contentDetails']['videoId'] for p in parts for x in p.get('items',[])])
            except urllib.error.HTTPError as e:
                if e.code!=404:raise
    for h in ['qab4524','Goldenrody','GameAchoReplayMuseum','kouhatsu','3rdSTRIKE']:
        if h not in catalog or sum(calls.values())>=LIMIT-3:continue
        matches=[];n=0;done=False
        for p in pages('playlistItems',210 if h=='3rdSTRIKE' else 100,playlistId=catalog[h]['contentDetails']['relatedPlaylists']['uploads'],fields='nextPageToken,items(snippet/title,contentDetails/videoId)'):
            for x in p.get('items',[]):
                n+=1
                title=x['snippet']['title']
                if h=='3rdSTRIKE' or (re.search('ウルトラストリート|スーパーストリート|ストリートファイターIII|オブ・ファイターズ 200|鉄拳7|鉄拳７|バーチャファイター',title) if h=='qab4524' else wanted(title)):matches.append(x['contentDetails']['videoId'])
            done=not p.get('nextPageToken')
            if sum(calls.values())+(len(matches)+49)//50>=LIMIT-3:break
        save(folder/(h+'.json'),dict(n=n,done=done,matched=len(matches)))
        scan(h,matches)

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
