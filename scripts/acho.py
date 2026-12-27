"""Private closed3 inventory. Use a new directory for each review, reuse it only to resume."""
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

CHANNELS = {'matsudo': 'UChugF0M9fDSCvNc1x4wMCXg', 'mitama': 'UCu0k14jjyUBr8S1UtdtIg0w', 'wisdom': '@game-my7gq', 'pythagoras': '@ゲームピタゴラス'}
LIMIT = 48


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
        directory = folder / name
        directory.mkdir(exist_ok=True)
        info = directory / 'channel.json'
        if not info.exists():
            items = api('channels', part='snippet,contentDetails,statistics',
                        **({'forHandle':cid} if cid.startswith('@') else {'id':cid}),
                        fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)')['items']
            if len(items) != 1 or not items[0]['id'].startswith('UC') or (not cid.startswith('@') and items[0]['id'] != cid):
                raise RuntimeError('channel mismatch')
            save(info, items[0])
        channel = json.loads(info.read_text())
        cid = channel['id']
        playlist = channel['contentDetails']['relatedPlaylists']['uploads']
        tokens = set()
        token = ''
        while True:
            if token in tokens:
                raise RuntimeError('repeated page')
            tokens.add(token)
            path = directory / ('%04d.json' % len(tokens))
            if path.exists():
                page = json.loads(path.read_text())
            else:
                result = api('playlistItems', part='contentDetails', playlistId=playlist, maxResults=50,
                             fields='nextPageToken,items/contentDetails/videoId', **({'pageToken':token} if token else {}))
                ids = [item['contentDetails']['videoId'] for item in result['items']]
                videos = api('videos', part='snippet,contentDetails,liveStreamingDetails,status', id=','.join(ids),
                             fields='items(id,snippet(channelId,title,publishedAt,description,liveBroadcastContent),contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime),status/privacyStatus)')['items'] if ids else []
                if any(v['id'] not in ids or v['snippet']['channelId'] != cid for v in videos):
                    raise RuntimeError('video owner or id mismatch')
                page = dict(ids=ids, videos=[v for v in videos if v['status']['privacyStatus']=='public'],
                            next=result.get('nextPageToken'), checked=dt.datetime.now(dt.timezone.utc).isoformat())
                save(path, page)
            token = page['next']
            if not token:
                break
        print(name, len(tokens), 'pages', calls, flush=True)


def youtube(endpoint, params):
    time.sleep(0.45 + random.random()*0.1)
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
