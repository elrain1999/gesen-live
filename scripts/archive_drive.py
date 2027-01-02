"""One dedicated, non-shared-with-the-public Drive file. Never publish artifacts."""
import datetime as dt
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile

from archive_sync import Poll, database, day, export, purge, summary


def package(folder, now):
    db = database(folder/'archive.sqlite')
    with db:
        purge(db,day(now))
    report = summary(db,day(now))
    export(db,folder/'review')
    db.close()
    path = folder/'archive.zip'
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
        for file in [folder/'archive.sqlite', *sorted((folder/'review').iterdir())]:
            z.write(file,file.relative_to(folder))
        z.writestr('summary.json',json.dumps(report))
    return path


def unpack(data, folder):
    with zipfile.ZipFile(data) as z:
        if z.getinfo('archive.sqlite').file_size > 2_000_000_000:
            raise ValueError('oversized archive')
        z.extract('archive.sqlite',folder)
    db = sqlite3.connect(folder/'archive.sqlite')
    db.execute('PRAGMA trusted_schema=OFF')
    if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
        raise ValueError('invalid database')
    db.execute('SELECT cid FROM sources LIMIT 1')
    db.close()


def drive(method, file_id, query, body=None):
    if not re.fullmatch(r'[A-Za-z0-9_-]{10,150}',file_id):
        raise ValueError('invalid file ID')
    prefix = 'https://www.googleapis.com/'
    if body is not None:
        prefix += 'upload/'
    url = prefix+'drive/v3/files/'+file_id+'?'+query
    req = urllib.request.Request(url,method=method,data=body,headers={
        'Authorization':'Bearer '+os.environ['ARCHIVE_DRIVE_TOKEN'],
        'Content-Type':'application/zip'})
    if body is not None:
        # A full week of metadata can exceed the single-request Drive upload limit.
        req.data = b''
        req.add_header('X-Upload-Content-Type','application/zip')
        req.add_header('X-Upload-Content-Length',str(len(body)))
        with urllib.request.urlopen(req,timeout=60) as initiated:
            session = initiated.headers['Location']
        target = urllib.parse.urlsplit(session)
        if target.scheme != 'https' or target.netloc != 'www.googleapis.com':
            raise ValueError('unexpected upload host')
        req = urllib.request.Request(session,method='PUT',data=body,
                                     headers={'Content-Type':'application/zip'})
    with urllib.request.urlopen(req,timeout=180) as response:
        return response.read()


def sync(folder, file_id, limit, now, storage=drive, request=None):
    meta = 'fields=version,trashed,mimeType,capabilities(canEdit),permissions(type)'
    def inspect():
        info = json.loads(storage('GET',file_id,meta))
        if (info.get('trashed',True) or info.get('mimeType') != 'application/zip'
                or not info.get('capabilities',{}).get('canEdit')
                or not info.get('permissions')
                or any(p['type']!='user' for p in info['permissions'])):
            raise ValueError('expected private editable zip')
        return info['version']

    version = inspect()
    source = folder/'input.zip'
    source.write_bytes(storage('GET',file_id,'alt=media'))
    unpack(source,folder)
    db = database(folder/'archive.sqlite')
    purge(db,day(now))
    try:
        if not db.execute('SELECT 1 FROM sources').fetchone():
            raise RuntimeError('expired seed')
        if limit:
            Poll(db,now,limit,**({'request':request} if request else {})).run()
    finally:
        # Preserve the PT usage counter and last good pages even on provider errors.
        print(json.dumps(summary(db,day(now))))
        db.close()
        result = package(folder,now)
        if inspect() != version:
            raise RuntimeError('concurrent Drive change')
        storage('PATCH',file_id,'uploadType=resumable&fields=version',result.read_bytes())


if __name__ == '__main__':
    os.umask(0o077)
    try:
        limit = int(os.getenv('ARCHIVE_DAILY_UNITS','0'))
        if not 0 <= limit <= 1000 or (limit and not os.getenv('YOUTUBE_API_KEY')):
            raise ValueError('invalid configuration')
        with tempfile.TemporaryDirectory() as tmp:
            sync(Path(tmp),os.environ['ARCHIVE_FILE_ID'],limit,dt.datetime.now(dt.timezone.utc))
    except Exception as error:
        sys.exit('archive sync stopped: '+type(error).__name__+' '+str(getattr(error,'code','')))
