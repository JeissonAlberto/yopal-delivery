"""Use only temporary pilot data. Capture the one-use launcher link privately."""
from contextlib import contextmanager
import hashlib
import http.cookiejar
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

BASE = 'http://127.0.0.1:3276'
def read_link(proc):
    for _ in range(16):
        line = proc.stdout.readline()
        if not line:
            break
        if line.startswith(BASE.encode()):
            link=line.decode('ascii').strip()
            assert re.fullmatch(r'http://127\.0\.0\.1:3276/pc/inicio#[a-f0-9]{64}',link)
            return link
    raise AssertionError('No se abrió el panel local')

def environment(root):
    e={k:v for k,v in os.environ.items() if not k.startswith('LUPIN_')}
    e.update(LOCALAPPDATA=str(root),LUPIN_NO_BROWSER='1')
    return e

@contextmanager
def launcher(exe,root):
    args=[str(exe)]+([] if os.name=='nt' else ['--escritorio'])
    p=subprocess.Popen(args,cwd=root,env=environment(root),stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    try:
        yield p,read_link(p)
    finally:
        if p.poll() is None:
            p.stdin.write(b'S\n')
            p.stdin.flush()
            try:
                assert p.wait(9)==0
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
                raise

def maintenance(exe,root,answer,ok=True):
    result=subprocess.run([str(exe),'--mantenimiento'],cwd=root,env=environment(root),input=answer.encode(),
                          capture_output=True,timeout=15)
    assert (result.returncode==0)==ok,(result.returncode,result.stdout[-220:],result.stderr[-190:])
    return result.stdout.decode('utf-8','replace')

def test(exe):
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp,'Prueba portátil')
        root.mkdir()
        home=root/'LupinExpressPiloto'
        path=home/'privado.sqlite'
        copies=home/'Copias'
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        def call(path,data=None,expect=200):
            req=urllib.request.Request(BASE+path,data=None if data is None else urllib.parse.urlencode(data).encode())
            try:
                response=opener.open(req,timeout=8)
            except urllib.error.HTTPError as err:
                response=err
            with response:
                assert response.status==expect,(path,response.status)
                return response.read().decode()
        def post(route,form,city='arauca',**fields):
            csrf=re.search(r"""name=['"]csrf['"] value=['"]([0-9a-f]+)""",form)[1]
            return call(route,dict(city=city,csrf=csrf,**fields))
        with launcher(exe,root) as (proc,link):
            assert len(list(copies.glob('*-auto-*.sqlite')))==1
            call('/pc',expect=401)
            key=link.split('#')[1]
            page=call('/pc/entrar',{'pass':key})
            assert 'Prueba un domicilio' in page
            call('/pc/entrar',{'pass':key},401)
            call('/pc/perfil',{'role':'admin','city':'arauca','csrf':'bad'},403)
            assert 'Ver productos' in post('/pc/perfil',page,role='comprador')
            # Nonce bound to current session. The previous page can't change the new profile.
            call('/pc/perfil',{'role':'admin','city':'arauca','csrf':re.search("value='([0-9a-f]{64})'",page)[1]},403)
            for role,label in [('proveedor','Abrir caja POS'),('repartidor','Mis repartos'),('admin','Centro de operación')]:
                assert label in post('/pc/perfil',call('/pc'),role=role)
            maintenance(exe,root,'3\n',False)
            assert 'Copia guardada' in post('/pc/copia',call('/pc'))
            manual=next(copies.glob('*-manual-*.sqlite'))
            assert hashlib.sha256(manual.read_bytes()).hexdigest()==Path(str(manual)+'.sha256').read_text().split()[0]
            db=sqlite3.connect(manual)
            assert db.execute('SELECT COUNT(*) FROM sessions').fetchone()[0]==0
            assert db.execute('SELECT COUNT(*) FROM pc_teams').fetchone()[0]==1
            db.close()
            proc.stdin.write(b'\n');proc.stdin.flush()
            second=read_link(proc)
            assert second!=link
            page=call('/pc/entrar',{'pass':second.split('#')[1]})
            post('/pc/perfil',page,city='saravena',role='comprador')
        def teams():
            db=sqlite3.connect(path)
            try:return db.execute('SELECT COUNT(*) FROM pc_teams').fetchone()[0]
            finally:db.close()
        assert teams()==2
        with launcher(exe,root) as (_,link):
            call('/pc',expect=401)
            page=call('/pc/entrar',{'pass':link.split('#')[1]})
            post('/pc/perfil',page,role='comprador')
            assert teams()==2
        assert len(list(copies.glob('*-auto-*.sqlite')))==1
        index=sorted(copies.glob('*.sqlite'),reverse=True).index(manual)+1
        assert 'verificada' in maintenance(exe,root,f'2\n{index}\n')
        maintenance(exe,root,f'3\n{index}\nno\n')
        assert teams()==2
        original=manual.read_bytes()
        manual.write_bytes(original[:1024])
        maintenance(exe,root,f'3\n{index}\nRESTAURAR\n',False)
        assert teams()==2
        manual.write_bytes(original)
        result=maintenance(exe,root,f'3\n{index}\nRESTAURAR\n')
        assert 'completada' in result and teams()==1
        assert len(list(copies.glob('*-previa-*.sqlite')))==1
        print('OK launcher, four roles, single use, restart, backup validation, cancellation and recovery')
if __name__=='__main__':
    test(Path(sys.argv[1]).resolve())
