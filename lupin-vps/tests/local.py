"""Smoke test for the local-only launcher, without printing credentials."""
from pathlib import Path
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

exe=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    child=subprocess.Popen([str(exe),'--prueba-local'],cwd=exe.parent if (exe.parent/'data').is_dir() else Path.cwd(),
        stdout=subprocess.PIPE,env=dict(os.environ, LUPIN_LOCAL_HTTP='1',LUPIN_DB=tmp+'/db.sqlite',
        LUPIN_BIND='127.0.0.1:3276', LUPIN_NO_BROWSER='1'))
    try:
        key=child.stdout.readline().decode('ascii').split()[-1]
        assert len(key)==64
        client=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for city in ['yopal','saravena','arauca','puerto-carreno']:
            req=urllib.request.Request('http://127.0.0.1:3276/api/state?city='+city,headers={'Authorization':'Bearer '+key})
            data=json.load(client.open(req,timeout=8))
            assert data['user']['role']=='admin' and len(data['shops'])==0
            assert all(not s['open'] and not s['approved'] for s in data['shops'])
            print('OK',city,len(data['shops']))
    finally:
        child.terminate()
        child.wait(timeout=10)
