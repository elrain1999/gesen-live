"""Private pack11 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 600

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
                if ex.code in (403,429):raise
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
            r=get(endpoint,part='snippet,contentDetails',maxResults=50,**({'playlistId':pid,'fields':'nextPageToken,items(snippet(title,videoOwnerChannelId,videoOwnerChannelTitle,publishedAt),contentDetails/videoId)'} if endpoint=='playlistItems' else {'channelId':pid,'fields':'nextPageToken,items(id,snippet/title,contentDetails/itemCount)'}),**({'pageToken':data['token']} if data['token'] else {}))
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
    ids={'c2': 'UC5R5SHzb4AjJDsOdjvmQFqg', 'c3': 'UCj1J3QuIftjOq9iv_rr7Egw', 'c5': 'UC0B_RY99vT1r13YJYA9SfXQ', 'c6': 'UCrMxIdXt-RDm_thKIpSDDSQ', 'c7': 'UCf-I4AJ6OM6vWl_fsJ457ow', 'c8': 'UCw7F2xIltDn9KiyTHdkggQQ', 'c9': 'UCj2kodeKm1iUoLPDI-kHsGQ', 'c10': 'UCrE1XaOmUyNaOs9NdgmU-TA', 'c11': 'UCcMMa8NvPz9jl0jRxZwLweg', 'c12': 'UCRKauu64SLmPRBztrVijQKQ', 'c14': 'UCgRujdiHa9vlEPpYF-2vebg', 'c15': 'UC1NecHER7Q4SDNP05xSSdiw', 'c17': 'UC_UFaPT5i6_9-NIZT5C90-A', 'c18': 'UCi1tjG38FOr49OOthHyesrw', 'c19': 'UCvzXHaOsOpbL6f9kHim20OQ', 'c21': 'UCNS7KzXpV2VFJZw_sB9uqhA', 'c22': 'UCFd6qY_8CM9nOZZbk4mUqeA', 'c23': 'UCR_6OCDr8AtqXusipIzLa_Q', 'c24': 'UCoZOqpLt5Ay1Bh-4PnB1VhQ', 'c25': 'UCvK_JE2GgXdV-558H4ZRe6A', 'c26': 'UCoqo46bVr6K_khvcIGQN8qg', 'c27': 'UC8MHNiK00aVOvvW8QNTQQzQ', 'c28': 'UCn4b1SGEEVE--4Bm59eXLzQ', 'c29': 'UCf75A-vADmbxwdggCN-gwSw', 'c30': 'UChd8xWG_wsGStscuoouwQDw', 'c31': 'UCeO8jrB19iYhEZcxgLFnnJg', 'c32': 'UCi71kCoIIE28HY8AyP26lKA', 'c33': 'UCfEws6vMErzW1qhrGp4fvsQ', 'c34': 'UC24oAYXOxk4YTj4fFKr5pew', 'c35': 'UCjQwBE8z_SQgsk584K60fXQ', 'c36': 'UCTkprJ1_s1RQ2lnsoCxhKzA', 'Jyujiya': 'UCA7EatLIocbAJ0oGYpl7a3w'}
    scan('seed','FLT7IItBoEUGQoysqpbrwpFQ',10)
    for v in lookup(id=','.join(ids.values()),maxResults=50):
        catalog[next(k for k,c in ids.items() if c==v['id'])]=v
    handles='ArcadePlayersTV BlackVegeta neojinbe ATLFunkyP Lionx desora24 Frenzish Ov3rheadGreg'.split()
    for h in handles:
        a=lookup(forHandle='@'+h)
        if a:
            for k in list(catalog):
                if catalog[k]['id']==a[0]['id']:del catalog[k]
            catalog[h]=a[0]
    save(folder/'catalog.json',catalog)
    key=handles+['Jyujiya']+['c'+str(i) for i in [24,31,22,23,21,20,33,7,15,17,11,12,34]]
    order=list(dict.fromkeys(h for h in key+list(catalog) if h in catalog))
    def vids(k):
        return [x['contentDetails']['videoId'] for x in sources.get(k,{}).get('items',[]) if 'videoId' in x['contentDetails']]
    details(vids('seed'))
    for h in order:
        scan('sets'+h,catalog[h]['id'],4 if h in handles else 1,535,'playlists')
    for h in order:upload(h,1,485)
    for h in order:
        if h in handles+['Jyujiya']:
            for j,p in enumerate(sources.get('sets'+h,{}).get('items',[])):
                if re.search('tougeki|topanga|闘劇|sbo|mix up night|Nishinippori|西日暮里|cvs2|capcom vs.? snk|カプエス|餓狼|fatal fury',p['snippet']['title'],re.I):
                    scan('p'+h+'_'+str(j),p['id'],5,450)
    def pending():
        return list(dict.fromkeys(v for k in sources if not k.startswith('sets') for v in vids(k) if v not in details_done))
    for cap in [5,12,25,45,80]:
        for h in order:
            if cap>12 and h not in key:continue
            if cap>25 and h not in handles[:7]:continue
            while sources.get(h,{}).get('more') and len(vids(h))<cap*50 and room()>(len(pending())+49)//50+4:
                before=len(vids(h))
                upload(h,1)
                if len(vids(h))<=before:break
    details(pending())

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
