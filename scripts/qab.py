"""Private active6 inventory. Use a new directory for each review, reuse it only to resume."""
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

LIMIT = 72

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

    import re, unicodedata
    ch=api('channels',part='snippet,contentDetails,statistics',forHandle='@qab4524',
           fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)')['items'][0]
    save(folder/'channel.json',ch)
    token=None
    for i in range(6):
        data=api('playlists',channelId=ch['id'],part='snippet,contentDetails',maxResults=50,fields='nextPageToken,items(id,snippet/title,contentDetails/itemCount)',**({'pageToken':token} if token else {}))
        save(folder/f'lists{i}.json',data['items'])
        token=data.get('nextPageToken')
        if not token:break
    token=None
    for i in range(65):
        data=api('playlistItems',playlistId=ch['contentDetails']['relatedPlaylists']['uploads'],part='snippet',maxResults=50,fields='nextPageToken,items(snippet(title,resourceId/videoId))',**({'pageToken':token} if token else {}))
        titles={x['snippet']['resourceId']['videoId']:x['snippet']['title'] for x in data['items']}
        hits={k:v for k,v in titles.items() if re.search('ファイター|格ゲ|格闘ゲーム|鉄拳|kof|ゲームセンター|ゲーセン|餓狼|スト[2ツ6]|バーチャ|レトロゲーム|ゲーム歴|マーベル|沖縄ゲーム|ゲーム実況|ゲーム番組|ゲーム王|ゲーム道',unicodedata.normalize('NFKC',v),re.I)}
        token=data.get('nextPageToken')
        save(folder/f'page{i}.json',dict(count=len(titles),hits=hits,done=not token))
        if not token:break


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
