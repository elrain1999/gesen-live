"""Private pack7 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 820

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
    handles='SougoXIII currentcodex7026 tokinomiyarei komakundouga Raile-FGC vf4library623 kuyu7361 vegascup VampireOWL6469 dorazy41 TenkidoFGC okinawaetv2116 kakugedouga taitochannel kotaka_shoten 格ゲー喫茶ハメじゅん Gashrain_TENZIN 3rdSTRIKE'.split()
    catalog={}
    def pages(endpoint,cap,**params):
        token=''
        for _ in range(cap):
            res=api(endpoint,part='snippet,contentDetails',maxResults=50,**params,**({'pageToken':token} if token else {}))
            yield res
            token=res.get('nextPageToken')
            if not token:break
    for h in handles:
        items=api('channels',part='snippet,contentDetails,statistics',forHandle='@'+h,
               fields='items(id,snippet(title,customUrl,description),contentDetails/relatedPlaylists/uploads,statistics/videoCount)').get('items',[])
        if items:catalog[h]=items[0]
    save(folder/'catalog.json',catalog)
    ids=['PLGNTD9cAwIpynYr7CiSi3SKthDQXwjLJK']
    for h in ['Gashrain_TENZIN','格ゲー喫茶ハメじゅん','3rdSTRIKE','kotaka_shoten','vf4library623','TenkidoFGC']:
        if h not in catalog:continue
        lists=[x for p in pages('playlists',4,channelId=catalog[h]['id'],fields='nextPageToken,items(id,snippet(title,channelId),contentDetails/itemCount)') for x in p.get('items',[])]
        save(folder/(h+'.json'),lists)
        if h=='Gashrain_TENZIN':ids.extend(x['id'] for x in lists if '世界大会' in x['snippet']['title'] and '2026' in x['snippet']['title'])
    ids=list(dict.fromkeys(ids))
    save(folder/'lists.json',api('playlists',part='snippet,contentDetails',id=','.join(ids),fields='items(id,snippet(title,channelTitle,channelId),contentDetails/itemCount)'))
    for i,pid in enumerate(ids):
        try:
            save(folder/('pl%d.json'%i),list(pages('playlistItems',15,playlistId=pid,fields='nextPageToken,items(contentDetails/videoId,snippet(title,videoOwnerChannelId))')))
        except urllib.error.HTTPError as e:
            if e.code!=404:raise
    def details(ids):
        return api('videos',part='snippet,contentDetails,liveStreamingDetails,status',id=','.join(ids),
            fields='items(id,snippet(channelId,channelTitle,title,publishedAt,description,liveBroadcastContent),contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime),status/privacyStatus)').get('items',[])
    save(folder/'single.json',details(['kXNF4JG6mIg','dkmqNFCk1ck']))
    seen=set()
    def scan(name,parts):
        d=folder/name
        d.mkdir()
        for i,part in enumerate(parts):
            want=[x for x in dict.fromkeys(part) if x not in seen]
            vs=details(want) if want else []
            seen.update(want)
            save(d/('%04d.json'%i),dict(ids=part,want=want,videos=[v for v in vs if v['status']['privacyStatus']=='public'],checked=dt.datetime.now(dt.timezone.utc).isoformat()))
            if sum(calls.values())>=LIMIT-2:break
    for h,info in sorted(catalog.items(),key=lambda kv:0 if kv[0]=='3rdSTRIKE' else int(kv[1]['statistics']['videoCount'])):
        cap=2 if h=='3rdSTRIKE' else 150
        scan(h,([x['contentDetails']['videoId'] for x in p['items']] for p in pages('playlistItems',cap,playlistId=info['contentDetails']['relatedPlaylists']['uploads'],fields='nextPageToken,items/contentDetails/videoId')))
        if sum(calls.values())>=LIMIT-2:break
    for i in range(len(ids)):
        f=folder/('pl%d.json'%i)
        if f.exists() and sum(calls.values())<LIMIT-2:scan('p%d'%i,([x['contentDetails']['videoId'] for x in p['items']] for p in json.loads(f.read_text())))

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
