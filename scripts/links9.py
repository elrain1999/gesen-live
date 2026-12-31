"""Private links9 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 14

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
    newton='PLOKMcWtAmZdW_yOY7a6hDnfbrMuQiB3P2'
    save(folder/'catalog.json',{})
    meta=api('playlists',part='snippet,contentDetails',maxResults=50,id=','.join(pls+[newton]),fields='items(id,snippet(title,channelTitle,channelId),contentDetails/itemCount)')
    save(folder/'lists.json',meta)
    for pid in [newton]+pls[:3]+[pls[-1],pls[-3]]:
        if sum(calls.values())>=LIMIT:break
        try:
            for i,p in enumerate(pages('playlistItems',8 if pid==newton else 1,playlistId=pid,fields='nextPageToken,items(contentDetails/videoId,snippet(title,videoOwnerChannelId,videoOwnerChannelTitle))')):
                save(folder/(pid+'_'+str(i)+'.lst'),p)
                if sum(calls.values())>=LIMIT:break
        except urllib.error.HTTPError as e:
            if e.code not in (404,400):raise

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
