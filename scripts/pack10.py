"""Private pack10 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 940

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
    ids={'E201': 'UCbkry822wDjrcAYlBqBr97A', 'FG': 'UCJAr_jqbbx-vWEsRsUCPQ7A', 'Honda': 'UCP5HnqdhRFOibqgjnKPpjqQ', 'kilyJJ': 'UCMnO9AXZ9jZVJC1k6PnpHow', 'arcanakit': 'UCrdcl4vT8di9cwXpx9nGPFw', '12maniaufomachida80': 'UC8-VaL6oLzVEhhfbBU7-yDg', 'tennkawa': 'UCbKOazXJ8IoEx9Y-s7zdltQ', '白上野': 'UCKUqhdebQExEOPoDhhs6Ebw', 'deemodudley': 'UC9Inn7vaLfUzt2gfI1zgybg', 'f1b512': 'UCV87lVXbWJlSm4Vl3496Dag', 'lilylilith5458': 'UCuHXlxLQPpUTHiZ0FtcdxkQ', 'TXShowdownFGC': 'UC6NoIt-TC3UbILwYGmzfmCQ', 'hismit3rd': 'UCMHDXmRxyoUNYJFC3WCn5CQ', 'maruko9774': 'UCoXf-_d5dngDN4_5RW1dIww', 'akirananajo': 'UC9jCtgwFpLsQqX8sAwMCqIA', 'Newton': 'UCIq8ow2OP3mRqWDVm7aRXCA', 'Yagoto': 'UCrfVQaZP6fQN5zP921GhO7A', 'Magical': 'UCOiDRc0hxNqPVsACLaiU_oA', 'TINK': 'UCD2uUINjGUo_E2Ym25tBE6A', 'Waiwai': 'UC-6ek7nike4bf46Ah2fT2qg', 'Tecnopolis': 'UCWyQVMcxU5zO6b2CKrZCmmw'}
    pls=['PLL4AqmyQtbMpKHYj9CThNQgQEcr-cse9w', 'PLH66CT10RjNy8xGeCI6RgHz-kM19CQUCK', 'PLos6t4MOzC_wFhKdIb5GKE0u9g9ppyl-r', 'PLfrjiySYIrkRBP9e8YharwyC0b93lCreB', 'PLfrjiySYIrkRwki0PRYKOJjnV3xH6A6L2', 'PLfrjiySYIrkQbIvxBvpsFMtf426ZsZgTr', 'PLfrjiySYIrkTBDyER134r_KuF9MBfEfqR', 'PLfrjiySYIrkT6n6VhZlLp4dOU1K6DdzoD', 'PLfrjiySYIrkSwUkghhcRD5X6J0TNmrjM0', 'PLfrjiySYIrkR6Ls8q-RZtmQzZh36YnEy-', 'PLfrjiySYIrkTo7WlynelfpXeKV65L2dIR', 'PLfrjiySYIrkTGwkyOFKovuQHyercl9Cz0', 'PLfrjiySYIrkQXsvQNbKKT2jXSWaIgvgjk', 'PLfrjiySYIrkQWh1vddhoLBtaMw9SU3qPt', 'PLfrjiySYIrkQbOARSeohCrKqmZm3dT-pM', 'PLfrjiySYIrkTPaokWzl_m_UPinRVFdTuZ', 'PLcfWz_Zm4HQ4', 'PLB6IYfm99-6gKHRaZOjmWsA81LRGOMyap', 'PLOKMcWtAmZdW_yOY7a6hDnfbrMuQiB3P2', 'PLVFH_Njxd6vefGfBl6HMLj7cpMZAc1TXI', 'PLqKUEd1Taj_FJdoof1bhPHKfFskJI7Hz7']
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
    for v in lookup(id=','.join(ids.values()),maxResults=50):
        catalog[next(k for k,c in ids.items() if c==v['id'])]=v
    handles='MASTERCUPOFFICIAL 1187642 namco6936 tekken tekkenchannel KUROKURO tsune_nm3 unitedmenchempire6250 currentcodex7026 egoleilei 小純-e5i スーパーアミューズメントスクエアアルゴ necrocompendium virtuafighter_official_jp プライムベガ ゲームセンターおきなや ogikage takeshimono3 vf_shocking suzakutaro1980 himeji_vf3tb aoijunarcade7196 さっちゃんさん-y2k kuma-mon2374 igamedino 広島放課後ガロスペ倶楽部 キクチャンガーZ slamsuper8291 3rdstrikematsudo740 Alivein85 CrimsonMoonM sf5rbk471 コムテ動画 hasiboso_garasu せいらん-x7w Jourdal jwonggg shiva十平衛'.split()
    for h in handles:
        a=lookup(forHandle='@'+h)
        if not a and h=='1187642':a=lookup(forUsername=h)
        if a:catalog[h]=a[0]
    save(folder/'catalog.json',catalog)
    save(folder/'missing.json',[k for k in list(ids)+handles if k not in catalog])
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
    details(['xpKxXNQ01gE','JvhxC0eNMX8','scg0DM_J4sc','NqjcAvuCA4I','-Vzvaj8qaQk','ndGURokx17Q'])
    for i,p in enumerate(pls):scan('p'+str(i),p,10)
    for h,pat in [('himeji_vf3tb','3tb|スパ'),('さっちゃんさん-y2k','Q3|arcade'),('Jourdal','BBCF|central fiction|centralfiction'),('MASTERCUPOFFICIAL','6br|tag2|5dr')]:
        if h not in catalog:continue
        scan('sets'+h,catalog[h]['id'],3,endpoint='playlists')
        for j,p in enumerate(sources['sets'+h]['items']):
            if re.search(pat,p['snippet']['title'],re.I):scan('set'+h+str(j),p['id'],16,798)
    upload('E201',20)
    for h in list(catalog):
        if h!='E201':upload(h,1)
    def videos(keys):
        for key in keys:
            for v in sources.get(key,{}).get('items',[]):
                yield v['contentDetails'].get('videoId'),unicodedata.normalize('NFKC',v['snippet']['title']).lower()
    def pick(keys,pattern=''):
        return [x for x,t in videos(keys) if re.search(pattern,t,re.I)]
    def todo():
        return len(set(want)-details_done)//50+2
    want=pick(['E201'])+pick([k for k in sources if re.fullmatch('p[0-9]+|set(?!s).*',k)])
    small='arcanakit 12maniaufomachida80 白上野 akirananajo f1b512 deemodudley lilylilith5458 hismit3rd tennkawa kilyJJ TXShowdownFGC MASTERCUPOFFICIAL 1187642 namco6936 ゲームセンターおきなや 3rdstrikematsudo740 プライムベガ コムテ動画 広島放課後ガロスペ倶楽部 キクチャンガーZ igamedino kuma-mon2374 ogikage takeshimono3 Alivein85 CrimsonMoonM hasiboso_garasu せいらん-x7w tsune_nm3 slamsuper8291 VF'.split()
    special={'suzakutaro1980':'えくる|エクル|e[ck]u[r l]u','aoijunarcade7196':'q[23]|トンガ|ゲーセン|録画台|大会','さっちゃんさん-y2k':'q3|arcade|名古屋','小純-e5i':'アルゴ|三宮|argo','himeji_vf3tb':'3tb|スパ2|えくる','egoleilei':'ミカド|高円寺|cube|大会|レジャ|対戦会|ゲーセン','Jourdal':'bbcf|central.?fiction','jwonggg':'fatal fury special|garou densetsu|japan.*arcade|arcade.*japan|mikado','KUROKURO':'鉄拳[456]|6br|tekken ?[456]|tag|ゲーセン|アーケード|巣鴨|店舗','virtuafighter_official_jp':'大会|カップ|cup|ゲーセン|店舗|アーケード','tekken':'tekken ?[456]|tag|arcade','tekkenchannel':'tekken ?[456]|tag|arcade','Honda':'パソピ|横浜|スト|カプエス','FG':'大会|オフ|交流|対戦','maruko9774':'宮崎|交流会|大会','Newton':'3rd|クーペ|ft10','vf_shocking':'vf|バーチャ'}
    for h in small:
        cap=min(22,max(1,(room()-todo()-115)//2))
        upload(h,cap,todo()+98)
        want+=pick([h])
    for h in list(special)+['スーパーアミューズメントスクエアアルゴ','unitedmenchempire6250','currentcodex7026','necrocompendium','sf5rbk471','shiva十平衛']:
        upload(h,3,todo()+30)
        want+=pick([h],special.get(h,''))[:160]
    details(want)
    for h in ['aoijunarcade7196','さっちゃんさん-y2k','suzakutaro1980','小純-e5i','スーパーアミューズメントスクエアアルゴ','himeji_vf3tb','egoleilei','KUROKURO','Jourdal','jwonggg','currentcodex7026','necrocompendium','FG','unitedmenchempire6250','vf_shocking']+small+['Newton','Yagoto','Magical','TINK','Waiwai','Tecnopolis']:
        if room()<2:break
        upload(h,min(40,room()//2))
        details(pick([h],special.get(h,'')))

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
