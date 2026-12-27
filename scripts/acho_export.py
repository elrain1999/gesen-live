"""Export a complete, private review snapshot, never the live site's data."""
import csv
import datetime as dt
import json
import os
import re
import sqlite3
import sys
from pathlib import Path
from acho import CHANNELS, private_path

FIELDS = ('video_id channel_id channel_name venue_id venue_name group title video_type '
          'published_at stream_start stream_end duration_sec game_series game_title tournament_name '
          'event_date players description_excerpt description_full_file pinned_comment url status '
          'first_seen last_checked evidence').split()


def duration(value):
    m = re.fullmatch(r'P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?', value)
    if not m:
        raise ValueError('unknown duration')
    return sum(int(v or 0)*unit for v, unit in zip(m.groups(), [86400, 3600, 60, 1]))


def cell(value):
    if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@', '＝', '＋', '－', '＠')):
        return "'" + value
    return value


def export(src, dest):
    dest.mkdir(parents=True, exist_ok=False)
    report = {'requests': json.loads((src/'usage.json').read_text()), 'channels': {}}
    db = sqlite3.connect(dest/'review.sqlite')
    db.execute('CREATE TABLE videos (video_id TEXT PRIMARY KEY, channel_id TEXT, metadata TEXT)')
    with (dest/'acho.csv').open('w', encoding='utf-8-sig', newline='') as out, \
         (dest/'descriptions.jsonl').open('w', encoding='utf-8') as desc:
        writer = csv.DictWriter(out, fieldnames=FIELDS)
        writer.writeheader()
        for name, cid in CHANNELS.items():
            directory = src/name
            info = json.loads((directory/'channel.json').read_text())
            if info['id'] != cid:
                raise ValueError('channel mismatch')
            stats = dict(expected=int(info['statistics']['videoCount']), listed=0, duplicates=0,
                         upload=0, live_archive=0, unavailable=0, pending=0)
            report['channels'][name] = stats
            number = 0
            seen = set()
            while True:
                number += 1
                page = json.loads((directory/f'{number:04}.json').read_text())
                checked = page['checked']
                if dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(checked) >= dt.timedelta(days=30):
                    raise ValueError('expired snapshot')
                rows = {v['id']: v for v in page['videos']}
                for vid in page['ids']:
                    stats['listed'] += 1
                    if vid in seen:
                        stats['duplicates'] += 1
                        continue
                    seen.add(vid)
                    v = rows.get(vid)
                    if not v or v['status']['privacyStatus'] != 'public':
                        stats['unavailable'] += 1
                        continue
                    sn = v['snippet']
                    if sn['channelId'] != cid or not re.fullmatch(r'[\w-]{11}', vid, re.ASCII):
                        raise ValueError('unexpected identity')
                    live = v.get('liveStreamingDetails', {})
                    start, end = live.get('actualStartTime'), live.get('actualEndTime')
                    if sn.get('liveBroadcastContent') in ('upcoming','live') or ('liveStreamingDetails' in v and not (start and end)):
                        stats['pending'] += 1
                        continue
                    kind = 'live_archive' if end else 'upload'
                    stats[kind] += 1
                    description = sn.get('description','')
                    row = dict(video_id=vid, channel_id=cid, channel_name=info['snippet']['title'],
                               venue_id='acho', venue_name='京都 a-cho', group='closed', title=sn['title'],
                               video_type=kind, published_at=sn['publishedAt'], stream_start=start, stream_end=end,
                               duration_sec=duration(v['contentDetails']['duration']),
                               event_date=dt.datetime.fromisoformat(start.replace('Z','+00:00')).astimezone(
                                   dt.timezone(dt.timedelta(hours=9))).date().isoformat() if start else '',
                               description_excerpt=description[:200], description_full_file='descriptions.jsonl' if description else '',
                               url='https://www.youtube.com/watch?v='+vid, status='public',
                               first_seen=checked, last_checked=checked,
                               evidence='YouTube videos.list'+('; actualStartTime JST' if start else ''))
                    db.execute('INSERT INTO videos VALUES (?,?,?)', (vid,cid,json.dumps(row,ensure_ascii=False)))
                    writer.writerow({k:v if k=='video_id' else cell(v) for k,v in row.items()})
                    if description:
                        print(json.dumps(dict(video_id=vid,description=description),ensure_ascii=False),file=desc)
                if not page['next']:
                    break
    db.commit()
    report['unique'] = db.execute('SELECT COUNT(*) FROM videos').fetchone()[0]
    db.close()
    (dest/'summary.json').write_text(json.dumps(report,indent=2))
    return report


if __name__ == '__main__':
    os.umask(0o077)
    print(export(private_path(sys.argv[1]), private_path(sys.argv[2])))
