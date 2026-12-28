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

CHANNELS = {'c1': 'UCu0k14jjyUBr8S1UtdtIg0w', 'c59': '@g-stage9965', 'c66': '@g-stage6107', 'c67': '@zan1dot', 'c45': 'UCZUq_ss8uanwZBjuB7UHrRQ', 'c11': 'UCIq8ow2OP3mRqWDVm7aRXCA', 'c30': 'UCcNjd8y0gnSM5f2z26kzURg', 'c31': 'UCcnfcAdQwsPyAGnLYTfjuBA', 'c2': 'UCRTxWZ-fwkkcIXxUyZ8kp8w', 'c3': 'UCRNFM-fwWdR95wwY_tZxdWA', 'c25': 'UCAd74OGFa2LejBh5ktJJn4A', 'c27': 'UCneXDEPhuSyrifl-n974PgA', 'c29': 'UCsh0fc-bIqSdh6sQbi-yJhw', 'c54': 'UCqw0Fagt4LLtcZgxKLTUVNg', 'c0': 'UCb08-vMQKERF1Yz1Lcj6y4g', 'c28': 'UCrfVQaZP6fQN5zP921GhO7A', 'c32': 'UCrLzU5ElwTajt8hNU5EaHjw', 'c12': 'UC-6ek7nike4bf46Ah2fT2qg', 'c43': 'UC0eSUfHDTxmUgkza3dwoJRQ', 'c44': 'UCOiDRc0hxNqPVsACLaiU_oA', 'c22': 'UCWyQVMcxU5zO6b2CKrZCmmw', 'c23': 'UCe1M8lPjkHFQOaOFHG9zJVw', 'c14': 'UCzThrYKmLKNSBLJDL4datqg', 'c10': 'UCeaMczZyb4sYITzWnevlt9w', 'c4': 'UCGSCPrKg-pp2SqgJaEQI1jA', 'c5': 'UCMqtrNtrbfJTgRojUgn6FYg', 'c6': 'UCSoV5EXozrL6lC5f2_nrBzA', 'c7': 'UC8ui7IDQIEuqBwtp4oAKkWA', 'c8': 'UC6NS53Np9PXqzQVZ5GcZ3_g', 'c49': 'UCPrifqgoJmq7UgmRkZUKTJQ'}
LIMIT = 450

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

    def lookup(**kw):
        return api('channels',part='snippet,contentDetails,statistics',
                   fields='items(id,snippet(title,customUrl),contentDetails/relatedPlaylists/uploads,statistics/videoCount)',**kw).get('items',[])
    fixed=[ref for ref in CHANNELS.values() if ref.startswith('UC')]
    catalog={item['id']:item for item in lookup(id=','.join(fixed))}
    selected=set()
    remaining=9800
    for name, ref in CHANNELS.items():
        if remaining<250 or sum(calls.values())>LIMIT-4:
            break
        if ref.startswith('@'):
            results=lookup(forHandle=ref)
            channel=results[0] if len(results)==1 else None
        else:
            channel=catalog.get(ref)
        if not channel or channel['id'] in selected:
            continue
        size=int(channel['statistics']['videoCount'])
        if size>remaining or not size or size<10:
            continue
        cid=channel['id']
        selected.add(cid)
        directory=folder/name
        directory.mkdir()
        save(directory/'channel.json',channel)
        full=True
        playlist = channel['contentDetails']['relatedPlaylists']['uploads']
        tokens = set()
        token = ''
        ids = []
        scanned = 0
        while scanned<remaining and sum(calls.values()) + (len(ids)+49)//50 + 2 <= LIMIT:
            if token in tokens:
                raise RuntimeError('repeated page')
            tokens.add(token)
            result = api('playlistItems', part='contentDetails', playlistId=playlist, maxResults=50,
                         fields='nextPageToken,items/contentDetails/videoId', **({'pageToken':token} if token else {}))
            scanned += len(result['items'])
            ids.extend(item['contentDetails']['videoId'] for item in result['items'])
            token = result.get('nextPageToken')
            if not token:
                break
        all_ids = list(dict.fromkeys(ids))[:remaining]
        remaining-=len(all_ids)
        save(directory/'scan.json',dict(full=full,scanned=scanned, matched=len(all_ids),complete=bool(tokens) and not token and len(ids)==len(all_ids)))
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
