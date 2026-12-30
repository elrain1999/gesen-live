"""Private pack8 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 540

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
    import re
    for h in ['TheShend','ツムラケン','Sf3lp','SMOAI2010','GochiusaSyaro','3rdSTRIKE','kouhatsu']:
        items=api('channels',part='snippet,contentDetails,statistics',forHandle='@'+h,fields='items(id,snippet(title),contentDetails/relatedPlaylists/uploads,statistics/videoCount)').get('items',[])
        if items:catalog[h]=items[0]
    save(folder/'catalog.json',catalog)
    for h in ['ツムラケン','TheShend','Sf3lp','SMOAI2010','GochiusaSyaro']:
        if h not in catalog:continue
        info=catalog[h]
        lists=[x for p in pages('playlists',8,channelId=info['id'],fields='nextPageToken,items(id,snippet/title,contentDetails/itemCount)') for x in p.get('items',[])]
        save(folder/(h+'.json'),lists)
        d=folder/h
        d.mkdir()
        for i,p in enumerate(pages('playlistItems',160,playlistId=info['contentDetails']['relatedPlaylists']['uploads'],fields='nextPageToken,items/contentDetails/videoId')):
            ids=[x['contentDetails']['videoId'] for x in p.get('items',[])]
            vs=details(ids) if ids else []
            save(d/('%04d.json'%i),dict(want=ids,videos=[v for v in vs if v['status']['privacyStatus']=='public'],more=bool(p.get('nextPageToken')),checked=dt.datetime.now(dt.timezone.utc).isoformat()))
            if sum(calls.values())>=LIMIT-2:return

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
