import csv
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
import urllib.error

import archive_sync as sync

CID = 'UC'+'a'*22
NOW = dt.datetime.fromisoformat('2027-01-01T09:00:00+00:00')
TODAY = sync.day(NOW)


def key(n):
    return f'v{n:010}'


def video(i):
    return dict(id=i,snippet=dict(channelId=CID,channelTitle='Example',title='=event',
                description='match',publishedAt=NOW.isoformat(),liveBroadcastContent='none'),
                status=dict(privacyStatus='public'),statistics=dict(viewCount='0'),
                contentDetails=dict(duration='PT10M'))


class Archive(unittest.TestCase):
    def setUp(self):
        self.db = sync.database(':memory:')
        self.db.execute('INSERT INTO sources VALUES(?,NULL,7,?,?,?,NULL,NULL,?)',
                        (CID,TODAY,TODAY+7,NOW.isoformat(),TODAY))
        self.ids = [key(1)]
        self.make = video
        self.calls = []

    def request(self, endpoint, **params):
        self.calls.append(endpoint)
        if endpoint == 'channels':
            return dict(items=[dict(id=CID,contentDetails=dict(relatedPlaylists=dict(uploads='UU1')))])
        if endpoint == 'playlistItems':
            start = int(params.get('pageToken',0))
            result = dict(items=[dict(contentDetails=dict(videoId=i,videoPublishedAt=NOW.isoformat()))
                                 for i in self.ids[start:start+50]])
            if start+50 < len(self.ids):
                result['nextPageToken'] = str(start+50)
            return result
        self.assertEqual(endpoint,'videos')
        self.assertLessEqual(len(params['id'].split(',')),50)
        return dict(items=[v for i in params['id'].split(',') if (v:=self.make(i))])

    def poll(self, offset=0, limit=400):
        sync.Poll(self.db,NOW+dt.timedelta(days=offset),limit,self.request).run()

    def rows(self):
        return list(self.db.execute('SELECT * FROM videos ORDER BY id'))

    def test_burst_resumes_and_does_not_stop_at_one_known_id(self):
        self.poll()
        self.ids = [key(1)]+[key(i) for i in range(2,202)]
        self.poll(7,4)
        self.assertTrue(self.db.execute('SELECT token FROM sources').fetchone()[0])
        before = len(self.calls)
        self.poll(7,4)
        self.assertEqual(before,len(self.calls))
        self.poll(8)
        self.assertEqual(len(self.rows()),201)
        self.assertTrue(all(r['state']=='review' for r in self.rows()))
        self.assertFalse(self.db.execute('SELECT token FROM sources').fetchone()[0])

    def test_pending_rechecked_until_completed(self):
        def pending(i):
            return dict(video(i),liveStreamingDetails=dict(scheduledStartTime=NOW.isoformat()))
        self.make = pending
        self.poll()
        self.assertEqual(self.rows()[0]['state'],'pending')
        self.make = lambda i:dict(pending(i),liveStreamingDetails=dict(actualStartTime=NOW.isoformat()))
        self.poll(1)
        self.assertEqual(self.rows()[0]['state'],'pending')
        self.make = lambda i:dict(video(i),liveStreamingDetails=dict(
            actualStartTime='2027-01-01T16:00:00Z',actualEndTime='2027-01-01T18:00:00Z'))
        self.poll(2)
        self.assertEqual(self.calls.count('playlistItems'),1)
        self.assertEqual(self.rows()[0]['views'],0)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)/'review'
            sync.export(self.db,folder)
            with (folder/'new.csv').open(encoding='utf-8-sig') as f:
                r, = csv.DictReader(f)
            self.assertEqual(len(r),25)
            self.assertEqual(r['event_date'],'2027-01-02')
            self.assertEqual(r['video_type'],'live_archive')
            self.assertEqual(r['title'],"'=event")
            self.assertEqual(json.loads((folder/'descriptions.jsonl').read_text())['video_id'],key(1))

    def test_late_item_found_on_deep_scan(self):
        self.ids = [key(i) for i in range(50)]
        self.poll()
        self.ids.append(key(51))
        self.poll(7)
        self.assertEqual(len(self.rows()),51)

    def test_private_missing_and_owner_mismatch(self):
        self.ids.append(key(2))
        self.poll()
        def wrong(i):
            v = video(i)
            v['snippet']['channelId'] = 'other'
            return v
        self.make = wrong
        with self.assertRaises(ValueError):
            self.poll(7)
        self.assertEqual(len(self.rows()),2)
        self.make = lambda i: None if i==key(1) else dict(video(i),status=dict(privacyStatus='private'))
        self.poll(7)
        self.assertEqual(self.rows(),[])

    def test_rate_limit_stops_for_pt_day(self):
        def fail(*args,**kwargs):
            raise urllib.error.HTTPError('',429,'',{},None)
        with self.assertRaises(urllib.error.HTTPError):
            sync.Poll(self.db,NOW,10,fail).run()
        with self.assertRaises(sync.Pause):
            self.poll()
        self.poll(1)
        self.assertEqual(len(self.rows()),1)
        sync.purge(self.db,TODAY+30)
        self.assertEqual(self.rows(),[])

    def test_seed_twice_then_refresh(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)/'a.csv'
            p.write_text('video_id,channel_id,last_checked,first_seen\n'+
                         f'{key(1)},{CID},{NOW.isoformat()},{NOW.isoformat()}\n')
            sync.seed(self.db,[p,p],NOW,[CID])
        self.poll()
        self.assertEqual(self.rows()[0]['state'],'known')
        self.make = lambda i:dict(video(i),statistics=dict(viewCount='333'))
        self.poll(6)
        self.assertEqual(self.rows()[0]['views'],0)
        self.poll(7)
        self.assertEqual(self.rows()[0]['views'],333)
        self.assertEqual(self.calls.count('playlistItems'),1)
        self.assertEqual(len(self.rows()),1)


    def test_invalid_token_and_older_backfill(self):
        self.db.execute("UPDATE sources SET playlist='u',token='old',walking=1")
        def fail(*a,**kw):
            raise urllib.error.HTTPError('',400,'',{},None)
        sync.Poll(self.db,NOW,10,fail).run()
        self.assertIsNone(self.db.execute('SELECT token FROM sources').fetchone()[0])
        def late(endpoint,**kw):
            if endpoint == 'playlistItems':
                return dict(items=[dict(contentDetails=dict(videoId=key(1),videoPublishedAt='2010-01-01T00:00:00Z'))])
            return self.request(endpoint,**kw)
        sync.Poll(self.db,NOW+dt.timedelta(days=1),10,late).run()
        self.assertEqual(self.rows()[0]['origin'],'backfill')

    def test_private_roundtrip_and_access_guard(self):
        import archive_drive as drive
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.db.commit()
            target = sync.sqlite3.connect(root/"archive.sqlite")
            self.db.backup(target)
            target.close()
            payload = [drive.package(root,NOW).read_bytes()]
            meta = dict(trashed=False,mimeType='application/zip',version='1',
                        capabilities=dict(canEdit=True),permissions=[dict(type='user')])
            def storage(method, file_id, query, body=None):
                if method=='PATCH':
                    payload[0] = body
                elif query=='alt=media':
                    return payload[0]
                else:
                    return json.dumps(meta)
            for n in range(2):
                path = root/str(n)
                path.mkdir()
                drive.sync(path,'fixture',10,NOW,storage,self.request)
            self.assertEqual(self.calls.count('videos'),1)
            meta['permissions'].append(dict(type='anyone'))
            with self.assertRaises(ValueError):
                drive.sync(root,'fixture',10,NOW,storage,self.request)


    def test_incomplete_response_does_not_remove_existing_ids(self):
        self.poll()
        def bad(*args,**kwargs):
            return {}
        with self.assertRaises(ValueError):
            sync.Poll(self.db,NOW+dt.timedelta(days=7),10,bad).run()
        self.assertEqual(self.rows()[0]['views'],0)

    def test_drive_session_upload(self):
        import archive_drive as drive
        from unittest.mock import patch
        from io import BytesIO
        started = BytesIO()
        started.headers = {'Location':'https://www.googleapis.com/upload/drive/v3/files/example'}
        with patch.dict(drive.os.environ,ARCHIVE_DRIVE_TOKEN='fixture'), \
             patch.object(drive.urllib.request,'urlopen',side_effect=[started,BytesIO(b'{}')]) as http:
            drive.drive('PATCH','fixture-file-id','uploadType=resumable',b'payload')
            init, upload = [call.args[0] for call in http.call_args_list]
            self.assertEqual(init.get_method(),'PATCH')
            self.assertEqual(init.get_header('X-upload-content-length'),'7')
            self.assertEqual(upload.get_method(),'PUT')
            self.assertEqual(upload.data,b'payload')


if __name__ == '__main__':
    unittest.main()
