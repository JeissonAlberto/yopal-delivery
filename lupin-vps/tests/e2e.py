"""Run a disposable local server. Only fake records are enabled in this suite."""
import concurrent.futures as futures, tempfile, urllib.parse as url, urllib.request as http, urllib.error
from http.cookiejar import CookieJar
import os, json, secrets, subprocess, sys, pathlib, re, sqlite3
from pathlib import Path
def test(path):
 with tempfile.TemporaryDirectory() as tmp:
  key=secrets.token_hex(32)
  dataset=json.loads(Path('data/comercios.json').read_text())
  assert len({s['id'] for s in dataset})==len(dataset) and len(dataset)>1000
  assert all(s['source'].startswith('https://') for s in dataset)
  cities=sorted(set(x['city'] for x in dataset))
  assert len(cities)==4
  # Keep the published listings inactive.
  dataset.extend(dict(id='f0'+str(i),city=c,name='Ejemplo de prueba',category='Control',address='Lugar ficticio',source='https://example.org') for i,c in enumerate(cities))
  f=Path(tmp,'test.json');f.write_text(json.dumps(dataset))
  db=Path(tmp,'lab.sqlite')
  env=dict(os.environ,LUPIN_ADMIN_KEY=key,LUPIN_DB=str(db),LUPIN_LOCAL_HTTP='1',LUPIN_BIND='127.0.0.1:0',LUPIN_CATALOG=str(f))
  app=subprocess.Popen([str(path)],env=env,stdout=subprocess.PIPE,text=True)
  try:
   base='http://'+app.stdout.readline().split()[-1]
   def call(endpoint,token='',data=None,code=200,web=None):
    opener=web if web else http.build_opener(http.ProxyHandler({}))
    req=http.Request(base+endpoint,data=url.urlencode(data).encode() if data else None,headers={'Authorization':'Bearer '+token})
    try:r=opener.open(req,timeout=8)
    except urllib.error.HTTPError as e:r=e
    b=r.read().decode()
    if not code:return r.status
    assert r.status==code,(endpoint,r.status,code,b[:80])
    return json.loads(b) if b and 'json' in r.headers['Content-Type'] else b
   call('/salud');call('/api/state','x',code=401)
   web=http.build_opener(http.ProxyHandler({}),http.HTTPCookieProcessor(CookieJar()))
   page=call('/entrada',data={'key':key},web=web)
   assert 'Directorio de Yopal' in page and 'Crear acceso' in page
   csrf=re.search(r"name='csrf' value='(\w+)'",page)[1]
   call('/panel',data=dict(action='exit',csrf='incorrecto'),code=409,web=web)
   call('/panel',data=dict(action='exit',csrf=csrf),web=web)
   assert 'Acceso al piloto' in call('/',web=web)
   for i,city in enumerate(cities):
    def board(token):return call('/api/state?city='+city,token)
    def post(token,act,code=200,**d):return call('/api/action',token,{'action':act,'city':city,**d},code)
    def account(role):return post(key,'account',role=role,name='Control '+role,shop=shop)['access']
    shop='f0'+str(i)
    assert all(not s['open'] and not s['approved'] for s in board(key)['shops'])
    buyer,vendor,first,second=map(account,['comprador','proveedor','repartidor','repartidor'])
    assert len(board(vendor)['shops'])==1
    post(vendor,'approve',403,shop=shop,verified='si',fee=4200)
    post(key,'approve',shop=shop,verified='si',fee=4200)
    post(vendor,'product',shop=shop,name='Artículo ficticio',price=20000)
    post(vendor,'hours',shop=shop)
    item=board(buyer)['products'][0]
    cart=json.dumps([{**item,'qty':2}])
    b=dict(shop=shop,cart=cart,dest='Punto de laboratorio',tag=secrets.token_hex(12))
    post(buyer,'order',409,total=100,**b)
    receipt=post(buyer,'order',total=44200,**b)
    assert post(buyer,'order',total=44200,**b)['id']==receipt['id']
    assert len(board(buyer)['orders'])==1
    def move(token,f,t,code=200,**d):return post(token,'move',code,id=receipt['id'],to=t,**{'from':f,**d})
    assert 'pin' not in board(vendor)['orders'][0]
    move(buyer,'new','preparing',409);move(vendor,'new','preparing');move(vendor,'preparing','ready')
    assert 'pin' not in board(first)['orders'][0]
    with futures.ThreadPoolExecutor(2) as pool:
     results=list(pool.map(lambda t:move(t,'ready','assigned',0),[first,second]))
    assert sorted(results)==[200,409]
    winner=[first,second][results.index(200)];other=second if winner==first else first
    move(other,'assigned','route',409)
    move(winner,'assigned','route');move(winner,'route','done',422,pin='0000')
    pin=board(buyer)['orders'][0]['pin']
    move(winner,'route','done',pin=pin);move(winner,'route','done',409,pin=pin)
    assert board(winner)['orders'][0]['stage']=='done'
    assert 'pin' not in board(buyer)['orders'][0]
    assert [t for t in board(key)['totals'] if t['city']==city][0]['volume']==44200
    post(key,'revoke',id=board(winner)['user']['id'])
    call('/api/state',winner,code=401)
    assert call('/api/state?city='+cities[(i+1)%4],buyer)['city']==city
    print('OK',city,'compra, tarifa, roles, asignación concurrente, entrega y revocación')
   assert len(board(key)['totals'])==4
   with sqlite3.connect(db) as conn:
    assert conn.execute("SELECT COUNT(*) FROM shops WHERE approved=1 AND category!='Control'").fetchone()[0]==0
    assert conn.execute("PRAGMA integrity_check").fetchone()[0]=='ok'
  finally:
   app.terminate();app.wait(timeout=10)
if __name__=='__main__':test(Path(sys.argv[1]).resolve())
