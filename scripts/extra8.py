"""Private extra8 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 270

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
    import re,unicodedata
    def wanted(title):
        title = unicodedata.normalize("NFKC", title).lower().replace('激闘劇場','')
        return re.search(r'闘劇|闘げき|斗剧|tou?[- ]?geki|super[ ._-]*battle[ ._-]*opera|(?<![a-z])s[. _-]?b[. _-]?o(?![a-z])|arcadia[ ._-]*cup|(?<![a-z])evo(?![a-z])|evojapan|evolution (?:2|championship)',title)
    
    for h in ['3rdSTRIKE','kouhatsu']:
        catalog[h]=api('channels',forHandle='@'+h,part='snippet,contentDetails,statistics',fields='items(id,snippet(title),contentDetails/relatedPlaylists/uploads,statistics/videoCount)')['items'][0]
    save(folder/'catalog.json',catalog)
    def scan(h,ids):
        d=folder/h
        d.mkdir(exist_ok=True)
        for i in range(0,len(ids),50):
            if sum(calls.values())>=LIMIT:return
            part=ids[i:i+50]
            vs=details(part)
            save(d/('%04d.json'%i),dict(want=part,videos=[v for v in vs if v['status']['privacyStatus']=='public'],checked=dt.datetime.now(dt.timezone.utc).isoformat()))
    for h in ['3rdSTRIKE']:
        ids=[]
        matches=[]
        for p in pages('playlistItems',300,playlistId=catalog[h]['contentDetails']['relatedPlaylists']['uploads'],fields='nextPageToken,items(snippet/title,contentDetails/videoId)'):
            for x in p.get('items',[]):
                vid=x['contentDetails']['videoId']
                ids.append(vid)
                if h=='kouhatsu' and wanted(x['snippet']['title']):matches.append(vid)
            if sum(calls.values())>=LIMIT:break
        save(folder/(h+'.json'),dict(ids=ids,done=not p.get('nextPageToken'),matches=matches))
        scan(h,ids[6750:] if h=='3rdSTRIKE' else matches)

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
