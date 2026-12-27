"""Private event4 inventory. Use a new directory for each review, reuse it only to resume."""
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

CHANNELS = {"c56":"@afightattheopera","c57":"@arcadegamerchannel4023","c2":"@EVOJapanYT","c27":"UCMHBPVEyk835EeEYVk9uihg","c47":"UCpwTadqZeE8ToES_yPDM6WA","c45":"UCv2XERWP9vNzq01NYjYtDlw","c0":"@EvoEvents","c59":"@arcadetrash401","c64":"@CamoLescroc","c62":"@neojinbe","c76":"@ripumira","c77":"@yagries","c78":"@gaianos0","c83":"@gulliver01uru","c85":"@Mkaityo","c86":"@ogikage","c87":"@siropai","c88":"@CuteJapanFight","c89":"@llakiba","c90":"@abysmalmonkey","c91":"@ThunLunk","c92":"@fgslog9488","c93":"@vf4tougekia-cho339","c94":"@a-choreupload","c95":"@Tusharix","c40":"@D44-Bas","c43":"UCXuoM_KdJUPg5YGEovuFTMA","c50":"UCEUZoteEXjO7qkSlE1q0rWw","c22":"UC2LeM4d0w38Fau5qNNBXhRQ","c37":"@egoleilei","c58":"@psychorarity","c60":"@TheShend","c75":"@SMOAI2010","c63":"@sfturbo","c65":"@knuxrouge","c66":"@TheMidnightArena","c68":"@lloan","c69":"@newchallenge","c70":"@KENGALLON","c71":"@kofman23","c72":"@kilyJJ","c73":"@exmosquito","c74":"@bellreisa","c67":"@Goldenrody","c82":"@GameAchoReplayMuseum","c81":"@kouhatsu"}
FULL = set(list(CHANNELS)[:7])
LIMIT = 990


def wanted(title):
    title = unicodedata.normalize("NFKC", title).lower().replace('激闘劇場','')
    return re.search(r'闘劇|闘げき|斗剧|tou?[- ]?geki|super[ ._-]*battle[ ._-]*opera|(?<![a-z])s[. _-]?b[. _-]?o(?![a-z])|arcadia[ ._-]*cup|(?<![a-z])evo(?![a-z])|evojapan|evolution (?:2|championship)',title)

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
        if not info.exists():
            items = api('channels', part='snippet,contentDetails,statistics',
                        **({'forHandle':cid} if cid.startswith('@') else {'id':cid}),
                        fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)')['items']
            if len(items) != 1 or not items[0]['id'].startswith('UC') or (not cid.startswith('@') and items[0]['id'] != cid):
                print('unresolved',name,flush=True)
                continue
            save(info, items[0])
        channel = json.loads(info.read_text())
        cid = channel['id']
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
                       if name in FULL or wanted(item['snippet']['title']))
            token = result.get('nextPageToken')
            if not token:
                break
        all_ids = list(dict.fromkeys(ids))
        save(directory/'scan.json',dict(scanned=scanned, matched=len(all_ids),complete=bool(tokens) and not token))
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
    time.sleep(0.14 + random.random()*0.06)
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
