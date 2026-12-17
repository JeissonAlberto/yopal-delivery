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
  dataset.extend(dict(id='ee0'+str(i),city=c,name='Segunda tienda',category='Control',address='Lugar ficticio',source='https://example.org') for i,c in enumerate(cities))
  f=Path(tmp,'test.json');f.write_text(json.dumps(dataset))
  db=Path(tmp,'lab.sqlite')
  env=dict(os.environ,LUPIN_ADMIN_KEY=key,LUPIN_DB=str(db),LUPIN_LOCAL_HTTP='1',LUPIN_BIND='127.0.0.1:0',LUPIN_CATALOG=str(f))
  app=subprocess.Popen([str(path)],env=env,stdout=subprocess.PIPE,text=True)
  try:
   base='http://'+app.stdout.readline().split()[-1]
   def call(endpoint,token='',data=None,code=200,web=None,headers=None):
    opener=web if web else http.build_opener(http.ProxyHandler({}))
    req=http.Request(base+endpoint,data=url.urlencode(data).encode() if data else None,headers={'Authorization':'Bearer '+token,**(headers or {})})
    try:r=opener.open(req,timeout=8)
    except urllib.error.HTTPError as e:r=e
    b=r.read().decode()
    if not code:return r.status
    assert r.status==code,(endpoint,r.status,code,b[:80])
    return json.loads(b) if b and 'json' in r.headers['Content-Type'] else b
   call('/salud');call('/api/state','x',code=401)
   call('/pc',code=404);call('/pc/entrar',data={'pass':'ignored'},code=404)
   web=http.build_opener(http.ProxyHandler({}),http.HTTPCookieProcessor(CookieJar()))
   call('/entrada',data={'key':key},headers={'Sec-Fetch-Site':'cross-site'},web=web,code=403)
   call('/entrada',data={'key':key},headers={'Origin':'https://example.org'},web=web,code=403)
   page=call('/entrada',data={'key':key},web=web)
   assert 'Directorio de Yopal' in page and 'Crear acceso' in page
   csrf=re.search(r"name='csrf' value='(\w+)'",page)[1]
   call('/panel',data=dict(action='exit',csrf='incorrecto'),code=409,web=web)
   call('/panel',data=dict(action='exit',csrf=csrf),web=web)
   assert 'Acceso al piloto' in call('/',web=web)
   for i,city in enumerate(cities):
    if i==2:
     # Reopen the same DB, exercising migration and persistence without lifting rate limits.
     app.terminate();app.wait(timeout=10)
     app=subprocess.Popen([str(path)],env=env,stdout=subprocess.PIPE,text=True)
     base='http://'+app.stdout.readline().split()[-1]
     assert len(call('/api/state?city='+cities[0],key)['totals'])==2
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
    post(buyer,'order',409,**dict(b,total=44200,dest='Otro destino'))
    post(buyer,'order',409,**dict(b,total=84200,tag=secrets.token_hex(12),cart=json.dumps(json.loads(cart)*2)))
    assert len(board(buyer)['orders'])==1
    assert board(vendor)['orders'][0]['dest']=='Privado'
    stranger=account('comprador')
    review=dict(id=receipt['id'],shopScore=2,driverScore=5,body='Tardó más de lo esperado & llegó completo')
    post(buyer,'review',409,**review)
    for actor in (key,vendor,first):post(actor,'review',403,**review)
    assert 'rating' not in board(vendor)['shops'][0]
    assert 'moderation' not in board(buyer)
    assert not board(stranger)['orders']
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
    if i==0:
     for _ in range(4):move(winner,'route','done',422,pin='0000')
     move(winner,'route','done',409,pin=pin)
     with sqlite3.connect(db) as fixture:fixture.execute('UPDATE orders SET lock_until=unixepoch()-1 WHERE id=?',(receipt['id'],))
     fixture.close()
    move(winner,'route','done',pin=pin);move(winner,'route','done',409,pin=pin)
    assert board(winner)['orders'][0]['stage']=='done'
    assert 'pin' not in board(buyer)['orders'][0]
    assert [t for t in board(key)['totals'] if t['city']==city][0]['volume']==44200
    assert board(winner)['orders'][0]['dest']=='Privado'
    post(stranger,'review',409,**review)
    for changes in [dict(shopScore=0),dict(driverScore=6),dict(driverScore=2.5),dict(body='Escríbeme 310 555 1234'),dict(body='<b>Mal</b>'),dict(body='x'*401),dict(shop=shop),dict(driver='otra')]:
     post(buyer,'review',409,**{**review,**changes})
    with futures.ThreadPoolExecutor(2) as pool:
     same=list(pool.map(lambda _:post(buyer,'review',**review),range(2)))
    assert same[0]==same[1]
    rid=same[0]['id']
    post(buyer,'review',409,**{**review,'shopScore':4})
    for token in [buyer,winner]:
     full=board(token)
     compact=call('/api/state?view=orders',token)
     assert compact['partial'] and compact['city']==city and compact['user']==full['user']
     assert all(k not in compact for k in ('shops','products','reviews','accounts','moderation'))
     assert compact['orders']==full['orders'] and compact.get('driverStats')==full.get('driverStats')
     if token==buyer:
      size=lambda data:len(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode())
      print(city,'JSON completo y consulta de seguimiento (bytes sin comprimir)',size(full),size(compact))
    assert board(winner)['driverStats']=={'votes':1,'scoreTenths':50}
    assert board(other)['driverStats']=={'votes':0,'scoreTenths':None}
    assert 'shopScore' not in board(vendor)['orders'][0]
    assert not board(vendor)['reviews'] and not board(stranger)['reviews']
    assert board(buyer)['orders'][0]['reviewState']=='pending'
    def rating():
     rating=board(vendor)['shops'][0]['rating']
     assert rating['votes']==1 and rating['scoreTenths']==20 and rating['two']==1
    rating()
    assert board(key)['moderation'][0]['id']==rid
    post(vendor,'moderate',403,id=rid,decision='published')
    post(key,'moderate',409,id=rid,decision='published',city=cities[(i+1)%4])
    post(key,'moderate',409,id=rid,decision='hidden')
    page=call('/entrada',web=web,data={'key':key})
    page=call('/?city='+city,web=web)
    assert 'Tardó más de lo esperado &amp; llegó completo' in page
    csrf=re.search(r"name='csrf' value='(\w+)'",page)[1]
    call('/panel',web=web,data=dict(csrf=csrf,city=city,action='moderate',id=rid,decision='published'))
    public=board(stranger)['reviews'][0]
    assert set(public)=={'id','shop','shopScore','body','own','reported'}
    assert public['body']==review['body'] and public['own']==0
    assert not board(key)['moderation']
    assert not board(winner).get('reviews')
    post(buyer,'report',409,id=rid,reason='abuse')
    post(vendor,'report',id=rid,reason='privacy')
    post(vendor,'report',409,id=rid,reason='abuse')
    assert board(key)['moderation'][0]['flags']=='privacy'
    assert board(vendor)['reviews'][0]['reported']==1
    post(key,'moderate',id=rid,decision='published')
    assert not board(key)['moderation']
    post(stranger,'report',id=rid,reason='spam')
    post(key,'moderate',id=rid,decision='hidden',reason='spam')
    assert not board(stranger)['reviews'] and not board(key)['moderation']
    assert board(buyer)['orders'][0]['reviewReason']=='spam'
    rating()
    # Counter and delivery contend for the same two units. Exactly one may commit.
    def stock():
     return board(vendor)['products'][0]['available']
    count=dict(shop=shop,id=item['id'],qty=2,revision=0)
    post(buyer,'inventory',403,**count)
    post(vendor,'inventory',**count)
    post(vendor,'inventory',409,**count)
    assert stock()==2
    sale=dict(shop=shop,cart=cart,total=40000,paid=50000,tag=secrets.token_hex(16))
    for user in (buyer,first,key):
     post(user,'sale',403,**sale)
    for changes in (dict(total=500),dict(paid=39999),dict(cart=json.dumps(json.loads(cart)*2))):
     post(vendor,'sale',409,**{**sale,**changes})
     assert stock()==2
    attempt={**b,'tag':secrets.token_hex(16),'total':44200}
    with futures.ThreadPoolExecutor(2) as pool:
     purchase=pool.submit(post,buyer,'order',0,**attempt)
     counter=pool.submit(post,vendor,'sale',0,**sale)
     result=[purchase.result(),counter.result()]
    assert sorted(result)==[200,409] and stock()==0
    assert not board(buyer)['products']
    if result[0]==200:
     oid=post(buyer,'order',**attempt)['id']
     assert 'pin' not in board(buyer)['orders'][0]
     post(buyer,'move',id=oid,to='cancelled',**{'from':'new'})
     post(buyer,'move',409,id=oid,to='cancelled',**{'from':'new'})
     assert stock()==2
    sid=post(vendor,'sale',**sale)['id']
    assert stock()==0 and post(vendor,'sale',**sale)['id']==sid
    post(vendor,'sale',409,**{**sale,'paid':60000})
    post(vendor,'sale',409,**{**sale,'tag':secrets.token_hex(16)})
    post(vendor,'inventory',409,**{**count,'revision':1})
    post(buyer,'void_sale',403,shop=shop,id=sid)
    post(vendor,'void_sale',shop=shop,id=sid)
    post(vendor,'void_sale',409,shop=shop,id=sid)
    assert stock()==2
    # Recheck cancellation even if the register won the race.
    oid=post(buyer,'order',**{**attempt,'tag':secrets.token_hex(16)})['id']
    assert stock()==0
    post(vendor,'move',id=oid,to='cancelled',**{'from':'new'})
    assert stock()==2
    other='ee0'+str(i)
    post(key,'approve',shop=other,verified='si',fee=5000)
    outsider=post(key,'account',role='proveedor',name='Otra tienda',shop=other)['access']
    post(outsider,'sale',403,**sale)
    post(outsider,'sale',409,**{**sale,'shop':other})
    post(outsider,'void_sale',403,shop=shop,id=sid)
    post(outsider,'inventory',403,**count)
    call('/entrada',web=web,data={'key':outsider})
    call('/caja?ticket='+sid,web=web,code=404)
    post(outsider,'demo',403)
    post(key,'approve',shop=shop,fee=4200)
    post(vendor,'sale',409,**{**sale,'tag':secrets.token_hex(16)})
    post(key,'approve',shop=shop,verified='si',fee=4200)
    print('OK',city,'POS, totales, aislamiento, concurrencia, anulación y existencias')
    # Replacing a vendor key closes active web sessions and invalidates the old API key.
    call('/entrada',web=web,data={'key':vendor})
    assert 'Recibo anulado' in call('/caja?ticket='+sid,web=web)
    uid=board(vendor)['user']['id']
    post(stranger,'rotate',403,id=uid)
    replacement=post(key,'rotate',id=uid)['access']
    assert 'Acceso al piloto' in call('/',web=web)
    call('/api/state',vendor,code=401)
    assert board(replacement)['user']['id']==uid
    post(key,'revoke',id=board(winner)['user']['id'])
    call('/api/state',winner,code=401)
    assert call('/api/state?city='+cities[(i+1)%4],buyer)['city']==city
    print('OK',city,'compra, tarifa, roles, asignación concurrente, entrega, reseñas, concurrencia, moderación, privacidad y rotación')
   assert len(board(key)['totals'])==4
   with sqlite3.connect(db) as conn:
    assert conn.execute("SELECT COUNT(*) FROM shops WHERE approved=1 AND category!='Control'").fetchone()[0]==0
    assert conn.execute("SELECT COUNT(*) FROM reviews").fetchone()[0]==4
    assert conn.execute("SELECT COUNT(*) FROM orders WHERE pin!=''").fetchone()[0]==0
    assert conn.execute("SELECT COUNT(*) FROM counter_sales WHERE voided IS NOT NULL").fetchone()[0]==4
    assert conn.execute("PRAGMA foreign_key_check").fetchall()==[]
    assert conn.execute("PRAGMA integrity_check").fetchone()[0]=='ok'
   conn.close()
   for _ in range(14):call('/entrada',data={'key':'no'})
   call('/entrada',data={'key':'no'},headers={'X-Lupin-Peer':'10.1.1.1'},code=429)
   call('/salud')
  finally:
   app.terminate();app.wait(timeout=10)
if __name__=='__main__':test(Path(sys.argv[1]).resolve())
