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

LIMIT = 27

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

    for handle in ['komakundouga','SougoXIII','currentcodex7026','tokinomiyarei','Raile-FGC','vf4library623','kuyu7361']:
        ch=api('channels',part='snippet,contentDetails,statistics',forHandle='@'+handle,
               fields='items(id,snippet(title,customUrl,description),contentDetails/relatedPlaylists/uploads,statistics/videoCount)').get('items',[])
        if len(ch)!=1:
            continue
        info=ch[0]
        save(folder/(handle+'.json'),info)
        if not int(info['statistics']['videoCount']):
            continue
        pid=info['contentDetails']['relatedPlaylists']['uploads']
        token=None
        for page in range(10 if handle=='komakundouga' else 1):
            r=api('playlistItems',playlistId=pid,part='snippet',maxResults=50 if handle=='komakundouga' else 5,
                  fields='nextPageToken,items(snippet(title,description,resourceId/videoId))',**({'pageToken':token} if token else {}))
            save(folder/(handle+str(page)+'.json'),r.get('items',[]))
            token=r.get('nextPageToken')
            if not token:
                break
        if handle=='vf4library623':
            save(folder/'lists.json',api('playlists',channelId=info['id'],part='snippet',maxResults=50,fields='items(id,snippet/title)'))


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
