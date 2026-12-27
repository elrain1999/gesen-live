import csv
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import acho
from acho_export import export, duration


class Pilot(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.src = Path(tmp.name)/'raw'
        self.out = Path(tmp.name)/'review'
        self.cid = acho.CHANNELS['staff']

    def api(self, endpoint, params):
        if endpoint == 'channels':
            self.cid = params['id']
            return {'items':[{'id':self.cid, 'snippet':{'title':'a-cho'},
                              'statistics':{'videoCount':'2'},
                              'contentDetails':{'relatedPlaylists':{'uploads':'uploads'}}}]}
        suffix = str(list(acho.CHANNELS.values()).index(self.cid))
        if endpoint == 'playlistItems':
            second = 'pageToken' in params
            return dict(items=[{'contentDetails':{'videoId':x+suffix}} for x in
                               (['upload0000','private000','pending000','deleted000'] if second else
                                ['-tream0000','upload0000'])], nextPageToken=None if second else 'p2')
        self.assertEqual(endpoint,'videos')
        videos = []
        for vid in params['id'].split(','):
            if vid.startswith('deleted'):
                continue
            v = dict(id=vid, snippet=dict(channelId=self.cid,title='=1+1',publishedAt='2026-01-04T00:00:00Z',
                                          liveBroadcastContent='upcoming' if vid.startswith('pending') else 'none'),
                     status=dict(privacyStatus='private' if vid.startswith('private') else 'public'),
                     contentDetails=dict(duration='PT15M'))
            if vid.startswith('-tream'):
                v['liveStreamingDetails']=dict(actualStartTime='2026-01-01T16:00:00Z',actualEndTime='2026-01-01T16:15:00Z')
            videos.append(v)
        return {'items':videos}

    def test_resume_and_export(self):
        with patch.object(acho,'LIMIT',3), self.assertRaisesRegex(RuntimeError,'budget'):
            acho.collect(self.src, self.api)
        acho.collect(self.src, self.api)
        acho.collect(self.src, lambda *_: self.fail('completed run repeated'))
        report=export(self.src,self.out)
        self.assertEqual(report['requests'],dict(channels=3,playlistItems=6,videos=6))
        self.assertEqual(report['unique'],6)
        self.assertEqual(report['channels']['game'],dict(expected=2,listed=6,duplicates=1,unavailable=2,pending=1,upload=1,live_archive=1))
        with (self.out/'acho.csv').open(encoding='utf-8-sig') as f:
            rows=list(csv.DictReader(f))
        self.assertEqual(rows[0]['video_id'],'-tream00000')
        self.assertEqual(rows[0]['event_date'],'2026-01-02')
        self.assertEqual(rows[1]['event_date'],'')
        self.assertEqual(rows[1]['title'],"'=1+1")
        self.assertEqual(duration('P1DT1H1M1S'),90061)
        page=self.src/'staff/0001.json'
        data=json.loads(page.read_text())
        data['checked']='2000-01-01T00:00:00+00:00'
        acho.save(page,data)
        with self.assertRaisesRegex(ValueError,'expired'):
            export(self.src,self.out.parent/'expired')

    def test_wrong_owner(self):
        def wrong(endpoint,params):
            reply=self.api(endpoint,params)
            if endpoint=='videos':
                reply['items'][0]['snippet']['channelId']='other'
            return reply
        with self.assertRaisesRegex(RuntimeError,'owner'):
            acho.collect(self.src,wrong)


if __name__ == '__main__':
    unittest.main()
