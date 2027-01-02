"""Private extra11 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 1400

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
        now=dt.datetime.now(dt.timezone.utc)
        if os.environ.get('GITHUB_ACTIONS')=='true':
            if now.date().isoformat()!='2027-01-02' or now.hour>=10:raise RuntimeError('outside collection window')
            if 4<=now.minute%10<8:
                time.sleep((8-now.minute%10)*60-now.second)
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
    ids={'c23': 'UCR_6OCDr8AtqXusipIzLa_Q', 'c24': 'UCoZOqpLt5Ay1Bh-4PnB1VhQ', 'c11': 'UCcMMa8NvPz9jl0jRxZwLweg', 'c21': 'UCNS7KzXpV2VFJZw_sB9uqhA', 'c30': 'UChd8xWG_wsGStscuoouwQDw', 'c10': 'UCrE1XaOmUyNaOs9NdgmU-TA', 'BlackVegeta': 'UC0B_RY99vT1r13YJYA9SfXQ', 'neojinbe': 'UC5R5SHzb4AjJDsOdjvmQFqg', 'ATLFunkyP': 'UCrMxIdXt-RDm_thKIpSDDSQ', 'Lionx': 'UCw7F2xIltDn9KiyTHdkggQQ', 'psychorarity': 'UCHeftu-x8ouQeXEs6j55XrQ', 'tsdcs': 'UCwRf9fgadrrLu8IyiyRYezA', 'jinomen': 'UCLT33hOKc0_ha5MyP46RTCA', 'GunterJPN': 'UCI7okeKjT8SbSPSQPy_VvyQ', 'pruegel79': 'UCrbfSQbcxBtXL0mLHXRxrFA', 'zaijian2009': 'UC6Nbu4TwqMxEw8vcKZu6-Mg', 'DeliciousPanda': 'UCTxvWuBzLfp2fi4baybOxOg', 'P-Drum': 'UCU6SnUJtoXAQ43jU0Xxi66g', 'felixfloresca24': 'UC4abRCV696q0GCsDSdX-oGQ', 'Zakillah': 'UCR0TbcMIWiadrb8S0on8UVg', 'xDragonInstallx': 'UCokbDC2Vu9d7BXKOFNQcTOg', 'E201': 'UCbkry822wDjrcAYlBqBr97A', 'FG': 'UCJAr_jqbbx-vWEsRsUCPQ7A', 'Jourdal': 'UCyV9c57z3v5Ot5d4PklDxeA', 'Magical': 'UCOiDRc0hxNqPVsACLaiU_oA', 'Newton': 'UCIq8ow2OP3mRqWDVm7aRXCA', 'Tecnopolis': 'UCWyQVMcxU5zO6b2CKrZCmmw', 'necrocompendium': 'UCdrL_SysYmc2SemuBTfaeVA'}
    prefix={'c23': (600, '6c16d9d882864adca22266b893ffe21670535d4f1dd5d5349f484a5c7bcc95b2'), 'c24': (600, '1ff6d2ccb9897d1b3241d74111dc62986551a15e0f101942239a6b9b101fcf64'), 'c11': (600, 'cf96e697bf427235117092780aae762f29a259fcbe77e84201cad4c9094df554'), 'c21': (600, '98e3b6c9a001a9e792f74abcaa8e2ed2d00f68fdfda96fb8478f93552b61b975'), 'c30': (600, 'fe7f3cc5ca77f2eca3028c128d4b10feeac14357e39fdfadecea3f4fc70769d1'), 'c10': (250, '5c62c53d1bad2af3919509ee681810219e63c6865983a75bf27a3b71551a281c'), 'BlackVegeta': (600, '0537b8c07ac126498e28b76bf3925f3f4aa9978a4bc5d471bf3293d7bfe2cb59'), 'neojinbe': (600, '3c5976e832b3866fb43f242d4b40d053e45265cce8f437aff6cb93271c853c86'), 'ATLFunkyP': (600, '34a192607e2462f7e0847bf9cd809d9955eba4f434c3d22e65102c59e705ad83'), 'Lionx': (600, 'caac6b78bc4b03b285bd60d340c320192b69f5b865079ff8f0a85292b94e7525'), 'Jourdal': (2200, '1bc9beb601a36093813c058531237fb1ef7ffe0baaefeba7c61ffeff64e0cc1f'), 'necrocompendium': (350, 'f5db2727daeada7c5f5008bc0c1afc5080efb47e5c16b83aadc7cf758e926fd6')}
    import hashlib
    for v in lookup(id=','.join(ids.values()),maxResults=50):
        catalog[next(k for k,c in ids.items() if c==v['id'])]=v
    save(folder/'catalog.json',catalog)
    def vids(k):
        return [x['contentDetails']['videoId'] for x in sources[k]['items']]
    def collect_one(h,cap):
        if h not in catalog or room()<3:return
        start=0
        if h in prefix:
            n,d=prefix[h]
            upload(h,(n+49)//50,room()//2)
            if hashlib.sha256(''.join(vids(h)[:n]).encode()).hexdigest()==d:start=n
        upload(h,min(cap,max(0,(room()-2-(len(sources.get(h,{}).get('items',[]))-start+49)//50)//2)),1)
        if h in sources:details(vids(h)[start:])
    for h in ids:
        if h not in prefix and h in catalog and h not in ['Newton','Magical','Tecnopolis','E201','FG']:
            scan('sets'+h,ids[h],2,1350,'playlists')
    for h in ['neojinbe','Lionx','BlackVegeta','ATLFunkyP','c30','c24','c21','FG']:
        collect_one(h,65)
    for h in ids:
        if h not in prefix and h not in ['Newton','Magical','Tecnopolis','E201','FG']:
            collect_one(h,18)
    for h in ['necrocompendium','Jourdal','c10','c11','c23','Newton','Magical','Tecnopolis','E201']:
        collect_one(h,155)
    for h in ids:
        if h in sources and sources[h]['more'] and room()>=2:
            n=len(vids(h))
            upload(h,room()//2)
            details(vids(h)[n:])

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
