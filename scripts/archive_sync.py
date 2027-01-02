"""Private YouTube archive polling. No writes to the live registry or Pages."""
import argparse
import csv
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

from acho import private_path
from acho_export import FIELDS, cell, duration

PT = ZoneInfo("America/Los_Angeles")
JST = ZoneInfo("Asia/Tokyo")
WEEK = 7
MONTH = 28
TTL = 29
VIDEO_FIELDS = ('items(id,snippet(channelId,channelTitle,title,publishedAt,description,'
                'liveBroadcastContent),status/privacyStatus,statistics/viewCount,'
                'contentDetails/duration,liveStreamingDetails(actualStartTime,actualEndTime))')


def database(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript("""
    PRAGMA trusted_schema=OFF;
    PRAGMA secure_delete=ON;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS sources(
      cid TEXT PRIMARY KEY, playlist TEXT, every INTEGER NOT NULL, due INTEGER,
      deep INTEGER, cutoff TEXT, token TEXT, walking INTEGER, touched INTEGER);
    CREATE TABLE IF NOT EXISTS videos(
      id TEXT PRIMARY KEY, cid TEXT REFERENCES sources, state TEXT, origin TEXT,
      due INTEGER, checked INTEGER, views INTEGER, data TEXT, first_seen TEXT);
    CREATE INDEX IF NOT EXISTS refresh ON videos(state,due);
    CREATE INDEX IF NOT EXISTS rotation ON videos(due,id) WHERE state IN ('known','review');
    CREATE INDEX IF NOT EXISTS owner ON videos(cid);
    CREATE TABLE IF NOT EXISTS budget(day INTEGER PRIMARY KEY, used INTEGER, stopped INTEGER);
    """)
    return db


def day(now):
    return now.astimezone(PT).date().toordinal()


def iso(t):
    x = dt.datetime.fromisoformat(t)
    if not x.tzinfo:
        raise ValueError('timestamp needs timezone')
    return x.astimezone(dt.timezone.utc).isoformat()


def valid(value, kind):
    if not isinstance(value, str) or not re.fullmatch(
            r'UC[\w-]{22}' if kind == 'channel' else r'[\w-]{11}', value, re.ASCII):
        raise ValueError('invalid ' + kind)
    return value


def seed(db, paths, now, monthly=()):
    """Reimport is idempotent. Never postpone expiry based on import time."""
    today = day(now)
    with db:
        for path in paths:
            with open(path, encoding='utf-8-sig', newline='') as f:
                for r in csv.DictReader(f):
                    cid = valid(r['channel_id'], 'channel')
                    vid = valid(r['video_id'], 'video')
                    checked = iso(r['last_checked'])
                    stamp = day(dt.datetime.fromisoformat(checked))
                    if not today - TTL < stamp <= today:
                        raise ValueError('seed outside freshness window')
                    # Only advance the original baseline to an earlier observation.
                    db.execute("""INSERT INTO sources(cid,every,cutoff,touched) VALUES(?,?,?,?)
                               ON CONFLICT(cid) DO UPDATE SET cutoff=min(cutoff,excluded.cutoff)
                               WHERE sources.playlist IS NULL""",
                               (cid, MONTH if cid in monthly else WEEK, checked, stamp))
                    old = db.execute('SELECT cid FROM videos WHERE id=?', (vid,)).fetchone()
                    if old and old[0] != cid:
                        raise ValueError('conflicting owner')
                    db.execute("""INSERT INTO videos(id,cid,state,origin,checked,first_seen)
                               VALUES(?,?,'known','seed',?,?) ON CONFLICT(id) DO UPDATE
                               SET state='known',origin='seed' WHERE videos.state='review'""",
                               (vid,cid,stamp,r['first_seen']))
        for cid in monthly:
            db.execute('UPDATE sources SET every=? WHERE cid=?', (MONTH,valid(cid,'channel')))
        # Distribute first visits and first statistics refresh across the first week.
        for table, key, order in [('sources','cid','cid'),('videos','id','checked,id')]:
            ids = db.execute(f'SELECT {key} FROM {table} WHERE due IS NULL ORDER BY {order}').fetchall()
            for i, (keyval,) in enumerate(ids):
                if table == 'sources':
                    db.execute('UPDATE sources SET due=?,deep=? WHERE cid=?',
                               (today+i%7, today+7+i%21, keyval))
                else:
                    db.execute('UPDATE videos SET due=min(?,checked+25) WHERE id=?',
                               (today+i%7,keyval))


def purge(db, today):
    with db:
        db.execute('DELETE FROM videos WHERE checked<=?', (today-TTL,))
        db.execute('DELETE FROM sources WHERE touched<=? AND NOT EXISTS '
                   '(SELECT 1 FROM videos WHERE videos.cid=sources.cid)', (today-TTL,))
        db.execute('DELETE FROM budget WHERE day<?', (today-31,))


class Pause(Exception):
    pass


def youtube(endpoint, **params):
    time.sleep(0.25)
    url = 'https://www.googleapis.com/youtube/v3/' + endpoint + '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'X-Goog-Api-Key':os.environ['YOUTUBE_API_KEY']})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.load(response)


class Poll:
    def __init__(self, db, now, limit, request=youtube):
        self.db, self.today, self.limit, self.request = db, day(now), limit, request
        self.now = iso(now.isoformat())
        if not 0 <= limit <= 1000:
            raise ValueError("invalid daily limit")
        with db:
            db.execute('INSERT OR IGNORE INTO budget VALUES(?,0,0)', (self.today,))
        self.used, stopped = db.execute('SELECT used,stopped FROM budget WHERE day=?',
                                        (self.today,)).fetchone()
        if stopped:
            raise Pause('daily stop')

    def call(self, endpoint, **params):
        if self.used >= self.limit:
            raise Pause('daily limit')
        if self.request is youtube:
            current = dt.datetime.now(dt.timezone.utc)
            if day(current) != self.today:
                raise Pause('day changed')
            self.now = iso(current.isoformat())
        # Commit before sending, even for failed requests and interrupted runs.
        with self.db:
            self.db.execute('UPDATE budget SET used=used+1 WHERE day=?', (self.today,))
        self.used += 1
        try:
            result = self.request(endpoint, **params)
        except urllib.error.HTTPError as e:
            if e.code in (403,429):
                with self.db:
                    self.db.execute('UPDATE budget SET stopped=1 WHERE day=?', (self.today,))
            raise
        if not isinstance(result.get('items'), list) or 'error' in result:
            raise ValueError('invalid API response')
        return result

    def resolve(self):
        rows = self.db.execute('SELECT cid FROM sources WHERE playlist IS NULL AND due<=? LIMIT 50',
                               (self.today,)).fetchall()
        if not rows:
            return
        ids = {r[0] for r in rows}
        items = self.call('channels', part='contentDetails', id=','.join(sorted(ids)),
                          fields='items(id,contentDetails/relatedPlaylists/uploads)')['items']
        with self.db:
            for item in items:
                cid = item['id']
                ids.remove(cid)
                pid = item['contentDetails']['relatedPlaylists']['uploads']
                if not pid:
                    raise ValueError('missing uploads playlist')
                self.db.execute('UPDATE sources SET playlist=? WHERE cid=?', (pid,cid))
            for cid in ids:
                self.db.execute('UPDATE sources SET due=? WHERE cid=?', (self.today+1,cid))

    def scan(self, source):
        cid, token = source['cid'], source['token']
        deep = source['walking'] if token else source['deep'] <= self.today
        try:
            page = self.call('playlistItems', part='contentDetails',maxResults=50,
                             playlistId=source['playlist'],
                             fields='nextPageToken,items(contentDetails(videoId,videoPublishedAt))',
                             **({'pageToken':token} if token else {}))
        except urllib.error.HTTPError as e:
            if e.code == 400 and token:
                with self.db:
                    self.db.execute('UPDATE sources SET token=NULL,due=? WHERE cid=?',
                                    (self.today+1,cid))
                return
            if e.code == 404:
                with self.db:
                    self.db.execute('UPDATE sources SET playlist=NULL,token=NULL,due=? WHERE cid=?',
                                    (self.today+1,cid))
                return
            raise
        boundary = True
        with self.db:
            for item in page['items']:
                data = item['contentDetails']
                vid = valid(data['videoId'],'video')
                known = self.db.execute('SELECT cid FROM videos WHERE id=?',(vid,)).fetchone()
                if known:
                    if known[0] != cid:
                        raise ValueError('playlist owner mismatch')
                    continue
                published = data.get('videoPublishedAt')
                recent = not published or iso(published) >= source['cutoff']
                boundary &= not recent
                self.db.execute("""INSERT INTO videos(id,cid,state,origin,due,checked,first_seen)
                                VALUES(?,?,'queue',?,?,?,?)""",
                                (vid,cid,'new' if recent else 'backfill',self.today,self.today,self.now))
            nxt = page.get('nextPageToken')
            if nxt and nxt == token:
                raise ValueError('repeated playlist token')
            if nxt and (deep or not boundary):
                self.db.execute('UPDATE sources SET token=?,walking=?,touched=? WHERE cid=?',
                                (nxt,int(deep),self.today,cid))
            else:
                # Re-read the head after a multi-page walk, including after a restart.
                due = self.today if token else self.today + source['every']
                self.db.execute("""UPDATE sources SET token=NULL,walking=NULL,touched=?,due=?,
                                deep=? WHERE cid=?""",
                                (self.today,due,self.today+MONTH if deep else source['deep'],cid))

    def details(self, rows):
        wanted = {r['id']:r for r in rows}
        items = self.call('videos',part='snippet,contentDetails,liveStreamingDetails,status,statistics',
                          fields=VIDEO_FIELDS,id=','.join(wanted))['items']
        with self.db:
            for item in items:
                vid = item['id']
                r = wanted.pop(vid)
                if item['status']['privacyStatus'] != 'public':
                    self.db.execute('DELETE FROM videos WHERE id=?',(vid,))
                    continue
                s = item['snippet']
                if s['channelId'] != r['cid']:
                    raise ValueError('video owner mismatch')
                live = item.get('liveStreamingDetails',{})
                pending = (s['liveBroadcastContent'] != 'none' or
                           ('liveStreamingDetails' in item and not
                            (live.get('actualStartTime') and live.get('actualEndTime'))) or
                           not duration(item['contentDetails']['duration']))
                if pending and self.today - day(dt.datetime.fromisoformat(r['first_seen'])) >= TTL and not live:
                    self.db.execute('DELETE FROM videos WHERE id=?',(vid,))
                    continue
                state = 'pending' if pending else 'known' if r['origin']=='seed' else 'review'
                views = item.get('statistics',{}).get('viewCount')
                item['checked_at'] = self.now
                self.db.execute("""UPDATE videos SET state=?,due=?,checked=?,views=?,data=?
                                WHERE id=?""", (state,self.today+(1 if pending else WEEK),self.today,
                                int(views) if views is not None else None,
                                json.dumps(item,ensure_ascii=False),vid))
            self.db.executemany('DELETE FROM videos WHERE id=?', [(i,) for i in wanted])

    def run(self):
        db = self.db
        # Reserve up to 300 calls for the 7-day rotation even on tournament days.
        # Leave at least a quarter of a small budget for discovery and pending streams.
        for _ in range(min(300, (self.limit-self.used)*3//4)):
            rows = db.execute("SELECT id,cid,origin,first_seen FROM videos WHERE state IN ('known','review') "
                              "AND due<=? ORDER BY due,id LIMIT 50",(self.today,)).fetchall()
            if not rows:
                break
            self.details(rows)
        if self.used < self.limit:
            self.resolve()
        # Interleave head discovery, new items and view-count updates. Jobs resume
        # from successful page transactions; unfinished visits cannot monopolize the day.
        while self.used < self.limit:
            before = self.used
            src = db.execute("""SELECT * FROM sources WHERE playlist IS NOT NULL AND due<=?
                             ORDER BY token IS NOT NULL,due,touched,cid LIMIT 1""",(self.today,)).fetchone()
            if src and self.limit-self.used >= 2:
                self.scan(src)
            for task in ('fresh','refresh','backfill'):
                if self.used >= self.limit:
                    break
                condition = {'fresh':"(state='pending' OR (state='queue' AND origin='new'))",
                             'refresh':"state IN ('known','review')",
                             'backfill':"state='queue' AND origin='backfill'"}[task]
                rows = db.execute('SELECT id,cid,origin,first_seen FROM videos WHERE due<=? AND '+condition+
                                  ' ORDER BY due,id LIMIT 50',(self.today,)).fetchall()
                if rows:
                    self.details(rows)
            if self.used == before:
                break


def export(db, dest):
    """Fresh private review snapshot. Never append data to a public catalog."""
    dest.mkdir(mode=0o700,exist_ok=False)
    with (dest/'new.csv').open('w',encoding='utf-8-sig',newline='') as out, \
         (dest/'descriptions.jsonl').open('w',encoding='utf-8') as descriptions, \
         (dest/'views.csv').open('w',encoding='utf-8-sig',newline='') as stats:
        writer = csv.DictWriter(out,fieldnames=FIELDS)
        writer.writeheader()
        views = csv.writer(stats)
        views.writerow(['video_id','view_count','checked_at','status'])
        for row in db.execute("SELECT * FROM videos WHERE state IN ('known','review') AND data IS NOT NULL ORDER BY id"):
            item = json.loads(row['data'])
            vid = row['id']
            checked = item['checked_at']
            views.writerow([vid,row['views'],checked,row['origin']])
            if row['state'] != 'review':
                continue
            s = item['snippet']
            live = item.get('liveStreamingDetails',{})
            start = live.get('actualStartTime','')
            description = s.get('description','')
            data = dict(video_id=vid,channel_id=row['cid'],channel_name=s['channelTitle'],
                        title=s['title'],group='review',video_type='live_archive' if start else 'upload',
                        published_at=s['publishedAt'],stream_start=start,stream_end=live.get('actualEndTime',''),
                        event_date=str(dt.datetime.fromisoformat(start).astimezone(JST).date()) if start else '',
                        duration_sec=duration(item['contentDetails']['duration']),
                        description_excerpt=description[:200],description_full_file='descriptions.jsonl',
                        url='https://www.youtube.com/watch?v='+vid,status='public',
                        first_seen=row['first_seen'],last_checked=checked,evidence='videos.list / '+row['origin'])
            writer.writerow({k:v if k=='video_id' else cell(v) for k,v in data.items()})
            print(json.dumps(dict(video_id=vid,description=description),ensure_ascii=False),file=descriptions)


def summary(db, today):
    return dict(channels=db.execute('SELECT count(*) FROM sources').fetchone()[0],
                monthly=db.execute('SELECT count(*) FROM sources WHERE every=28').fetchone()[0],
                states=dict(db.execute('SELECT state,count(*) FROM videos GROUP BY state')),
                due=dict(db.execute('SELECT state,count(*) FROM videos WHERE due<=? GROUP BY state',(today,))),
                calls=sum(r[0] for r in db.execute('SELECT used FROM budget WHERE day=?',(today,))))


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('directory',type=private_path)
    parser.add_argument('--import-csv',type=Path,nargs='+',default=[])
    parser.add_argument('--monthly',type=Path)
    parser.add_argument('--limit',type=int,default=0)
    parser.add_argument('--export',type=private_path)
    args = parser.parse_args()
    if not 0 <= args.limit <= 1000:
        parser.error('expected 0..1000 units')
    folder = args.directory
    folder.mkdir(parents=True,exist_ok=True,mode=0o700)
    now = dt.datetime.now(dt.timezone.utc)
    with (folder/'sync.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        db = database(folder/'archive.sqlite')
        purge(db,day(now))
        if args.import_csv:
            monthly = set(args.monthly.read_text().split()) if args.monthly else set()
            seed(db,args.import_csv,now,monthly)
        if args.limit:
            if not os.getenv('YOUTUBE_API_KEY'):
                raise RuntimeError('YOUTUBE_API_KEY missing')
            if not db.execute('SELECT 1 FROM sources').fetchone():
                raise RuntimeError('no archive sources')
            Poll(db,now,args.limit).run()
        if args.export:
            export(db,args.export)
        print(json.dumps(summary(db,day(now))))
        db.close()


if __name__ == '__main__':
    try:
        main()
    except urllib.error.HTTPError as exc:
        sys.exit('YouTube HTTP '+str(exc.code))
    except Exception as exc:
        sys.exit('archive sync stopped: '+type(exc).__name__)
