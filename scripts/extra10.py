"""Private extra10 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 53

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
    import re,unicodedata
    catalog={};errors=[];sources={};seen=set();details_done=set()
    def room():return LIMIT-sum(calls.values())
    def get(endpoint,**kwargs):
        for attempt in range(2):
            try:return api(endpoint,**kwargs)
            except urllib.error.HTTPError as ex:
                if ex.code==403:raise
                if ex.code<500:break
            except (TimeoutError,urllib.error.URLError):pass
            if room()<2:break
            time.sleep(1)
        errors.append([endpoint,kwargs.get('playlistId') or kwargs.get('forHandle') or kwargs.get('id')])
        save(folder/'errors.json',errors)
        return {}
    def lookup(**kwargs):
        return get('channels',part='snippet,contentDetails,statistics',fields='items(id,snippet(title,customUrl,description),contentDetails/relatedPlaylists/uploads,statistics/videoCount)',**kwargs).get('items',[])
    def scan(key,pid,cap,limit=0,endpoint='playlistItems'):
        data=sources.setdefault(key,dict(pid=pid,items=[],more=True,token=''))
        for _ in range(cap):
            if not data['more'] or room()<=limit:break
            r=get(endpoint,part='snippet,contentDetails',maxResults=50,**({'playlistId':pid,'fields':'nextPageToken,items(snippet(title,videoOwnerChannelId,publishedAt),contentDetails/videoId)'} if endpoint=='playlistItems' else {'channelId':pid,'fields':'nextPageToken,items(id,snippet/title,contentDetails/itemCount)'}),**({'pageToken':data['token']} if data['token'] else {}))
            if 'items' not in r:break
            data['items']+=r['items'];data['token']=r.get('nextPageToken','');data['more']=bool(data['token'])
        save(folder/(key+'.lst'),data)
    def upload(h,cap,limit=0):
        if h in catalog:scan(h,catalog[h]['contentDetails']['relatedPlaylists']['uploads'],cap,limit)
    def details(want):
        want=list(dict.fromkeys(x for x in want if x and x not in details_done))
        for i in range(0,len(want),50):
            if room()<1:return
            batch=want[i:i+50]
            r=get('videos',part='snippet,contentDetails,liveStreamingDetails,status,statistics',id=','.join(batch),fields='items(id,snippet(channelId,channelTitle,title,publishedAt,description,liveBroadcastContent),contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime),status/privacyStatus,statistics/viewCount)')
            if 'items' in r:
                details_done.update(batch)
                save(folder/('v%04d.json'%calls['videos']),dict(want=batch,checked=dt.datetime.now(dt.timezone.utc).isoformat(),videos=[x for x in r['items'] if x['status']['privacyStatus']=='public']))
    details(['WR7VxyPESAU', 'lZ8hmBa4Xnc', 'EqHGU2xgA6A', 'VgUYdarzZNs', 'G_dvgoVCvyI', 'mBPfsR4466c', '8K_rrmrtF0A', '9HeSIta1khY', 'DtdjsqDLulw', 'Byoj9OiX2W8', 'rXCzOJRwGrY', 'lq2rnRqhJwk', '322Ijt0UViI', 't9iXopz7V1M', 'vHjcCAPHbfM', 'WaeFT3Easvs', 'gBGUhXw4ecU', '8pQzYCmDzMI', 'zDPOwIBr1yk', 'VvoOUJJxwkI', 'qCjPC9LX4nE', 'RSWTF3u_KdY', 'H21d00s3l-U', 'DNN1yTqrfYs', 'x4IeeZp48dU', 'gK0TGHfGoPQ', 'on6AHeY6Xag', 'jaSNlEDlDdw', 'mCfe_teepbE', '9x1G81is1tw', 'HKW8SDnX3xM', '11O2f4KG6HI', 'mC_aV8F5mN8', 'e90LBuwE6oA', 'vBlmfvWZEQ8', 'YAWlxZqPBHc', '6HEC0dpS7z0', 'G5nYyGNMO4M', 'cJXPxS4dEtA', 'aR1tgO0JbPs', '3J_66u0gXeg', 'mujs4zwqiv0', 'NYQUDZG-vp0', 'QAJXUmc71Qc', 'IOJlOOh-Y6M', '-B2OeMK6geg', 'qFTlZwxhPAo', 'FB0xInrA70c', 'BH52g1hujTI', 'GdTBnbdtP4I', 'baEwhX78JJc', 'XBiOlRWA5mA', 'lbU2KjTkiN4', 'SRgUzVTYHmo', 'JPgT9aCSV6c', 'nl_KOHurpZ8', '22TQCqHdpig', 'w_BclVGin4k', '0x2g61-Ob0w', '6-LJrzwb1sQ', 'k9pV3PSJHyM', 'cpAa8oIGyhM', 'gbo4Zv5hyCI', 'RRAU0DKR-Fk', '0TYCiaZPPfE', 'BRH4eC_6ZiI', 'A6AjfYjDMtc', 'bF1-XOqP71w', 'W0jsS1NF7hs', 'UrUm1OYexFY', 'Q8EkglRCnSY', 'M1exzUPCdlU', 'Ss8Phlmno_M', '7CMZCv5abCw', 'uCeVtmecfsE', 'zswUUfZABZI', 'mvftTHjQ3wM', 'LkC0fjodKtw', '4BoNYIMlKtU', 'Q6o5qiB8oNs', 'q26sF1DwQsY'])
    details('uSny2qDU4FA IWzTnmqrIeI JrUO9hZYmgI n_olHLkhhXA 1jVNtVZ0wpY v0Ysd7Plehk PTGv1h3yPy4 pJ7FSyGmwVM 1bwtUcg13Lo'.split())
    scan('tekkenchannel','UU6y98o30kK3yaVwTF-CmH7g',16)
    scan('FG','UUJAr_jqbbx-vWEsRsUCPQ7A',25)
    def select(h,pattern):
        return [x['contentDetails']['videoId'] for x in reversed(sources[h]['items']) if re.search(pattern,unicodedata.normalize('NFKC',x['snippet']['title']),re.I)]
    details(select('tekkenchannel',r'鉄拳 *[456]|tekken *[456]|tag|アーケード|arcade')[:100]+select('FG','大会|交流会|対戦会|オフライン|ガロスペ|零sp|宮崎勢|野試合'))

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
