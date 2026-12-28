"""Private event5 inventory. Use a new directory for each review, reuse it only to resume."""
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

import re
import unicodedata

CHANNELS = dict(gods='UCPNpIv6idBglQyQWDKuEYcg',daigo='@DaigotheBeasTV',kokujin='@kokujintv',
                haitani='@HaitaniTV',andre='@アンドレ-o7m',dogura='UCS_rn3TUkwpXCKc-WUtxNMw',
                tokido='UCLN8AGZFd8BxGr3kx1r-dbg',mago='@magolong3',sako='@sakonokogame',
                bon='UCJn2kguDu7hLn8rQGCUMgXQ')
FULL = {'gods','sako','bon'}
LIMIT = 950
PEOPLE = r'獣道|オゴウ|クラハシ|(?<![a-z])mov(?![a-z])|ヌキ'
COMMON = r'3rd|サード|アケ|ゲーセン|クーペ|闘劇|ヴァンパイア|セイヴァー|餓狼|kof|スト(?:ii|2|3)|スパ(?:ii|2x)|カプエス|ggxx|ギルティ|ブレイブルー|クソキャラ|よわキャラ|たまキャラ'


def wanted(name,title):
    title = unicodedata.normalize('NFKC', title).lower()
    if name=='andre':
        return re.search('フローラ|寒河江|さむがえ|さがえ|ガロスペ|餓狼|セイヴァー|スパ2|スパii|ヴァンパイア',title)
    return re.search(PEOPLE,title) or (name!='daigo' and re.search(COMMON,title)) or (name=='mago' and '2d神' in title)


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

    for name, cid in CHANNELS.items():
        if sum(calls.values()) >= LIMIT-2:
            break
        directory = folder / name
        directory.mkdir(exist_ok=True)
        info = directory / 'channel.json'
        refs=[cid] if name!='sako' else [cid,'@sakonoko_game','@sakonoko-game','@sakonoko','@sakogame']
        for ref in refs:
            response=api('channels',part='snippet,contentDetails,statistics',
                         **({'forHandle':ref} if ref.startswith('@') else {'id':ref}),
                         fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)')
            if not response.get('items'):
                continue
            channel=response['items'][0]
            if name=='sako' and not re.search('sako|さこ',channel['snippet']['title'],re.I):
                continue
            if name=='sako' and not 300<=int(channel['statistics']['videoCount'])<=800:
                continue
            if not ref.startswith('@') and channel['id']!=ref:
                raise ValueError('id mismatch')
            save(info,channel)
            break
        else:
            print(name,'unresolved',flush=True)
            continue
        cid=channel['id']
        full=name in FULL or (name=='andre' and int(channel['statistics']['videoCount'])<=500)
        playlist = channel['contentDetails']['relatedPlaylists']['uploads']
        tokens = set()
        token = ''
        ids = []
        scanned = 0
        while sum(calls.values()) + (len(ids)+49)//50 + 2 <= LIMIT:
            if token in tokens:
                raise RuntimeError('repeated page')
            tokens.add(token)
            result = api('playlistItems', part='snippet,contentDetails', playlistId=playlist, maxResults=50,
                         fields='nextPageToken,items(contentDetails/videoId,snippet/title)', **({'pageToken':token} if token else {}))
            scanned += len(result['items'])
            ids.extend(item['contentDetails']['videoId'] for item in result['items']
                       if full or wanted(name,item['snippet']['title']))
            token = result.get('nextPageToken')
            if not token:
                break
        all_ids = list(dict.fromkeys(ids))
        save(directory/'scan.json',dict(full=full,scanned=scanned, matched=len(all_ids),complete=bool(tokens) and not token))
        for start in range(0,max(1,len(all_ids)),50):
                ids = all_ids[start:start+50]
                path = directory / ('%04d.json' % (start//50+1))
                videos = api('videos', part='snippet,contentDetails,liveStreamingDetails,status', id=','.join(ids),
                             fields='items(id,snippet(channelId,title,publishedAt,description,liveBroadcastContent),contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime),status/privacyStatus)')['items'] if ids else []
                if any(v['id'] not in ids or v['snippet']['channelId'] != cid for v in videos):
                    raise RuntimeError('video owner or id mismatch')
                page = dict(ids=ids, videos=[v for v in videos if v['status']['privacyStatus']=='public'],
                            next=start+50<len(all_ids), checked=dt.datetime.now(dt.timezone.utc).isoformat())
                save(path, page)
        print(name, len(tokens), 'pages', calls, flush=True)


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
