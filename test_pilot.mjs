import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const dir=mkdtempSync(join(tmpdir(),'lupin-pilot-'));
Object.assign(process.env,{NODE_ENV:'production',PORT:'0',DB_FILE:join(dir,'test.sqlite'),BIND_HOST:'127.0.0.1'});
const {ready}=await import('./src/server.js');
const server=await ready;
const {db}=await import('./src/db/database.js');
const base='http://127.0.0.1:'+server.address().port;
const call=async (payload,expected=200)=>{
  const res=await fetch(base+'/api/piloto',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{});
  const data=await res.json();
  assert.equal(res.status,expected,data.error);
  return data;
};
after(async()=>{
  await new Promise(resolve=>server.close(resolve));
  db.close();
  rmSync(dir,{recursive:true,force:true});
});
const item={id:'prd-mch-03-1',qty:1,choices:[0]};
const quote={action:'quote',zone:'centro',items:[item]};
const create={...quote,action:'create',id:crypto.randomUUID(),total:30000};

test('El piloto solo publica el catálogo y sus operaciones privadas de laboratorio',async()=>{
  const catalog=await call();
  assert.equal(catalog.zones.length,5);
  assert.equal(catalog.products.length,21);
  assert.equal(new Set(catalog.products.map(p=>p.shop)).size,9);
  for(const p of catalog.products) {
    const res=await fetch(base+p.image);
    assert.equal(res.status,200);
    assert.equal(res.headers.get('content-type'),'image/webp');
    await res.arrayBuffer();
  }
  assert.ok(catalog.products.every(p=>!p.phone && !p.user_id));
  for(const path of ['/api/admin','/admin/','/api/payments/methods','/api/orders','/index.html','/socket.io/'])
    assert.equal((await fetch(base+path)).status,404);
  for(const path of ['/','/piloto/app.js','/piloto/style.css','/piloto/icons.svg','/piloto/jakarta.woff2','/piloto/logo.png'])
    assert.equal((await fetch(base+path)).status,200);
});
test('Cotización con distancia, opciones y un solo domicilio por bolsa',async()=>{
  assert.equal((await call(quote)).total,30000);
  assert.equal((await call({...quote,zone:'sirivana'})).total,34000);
  assert.equal((await call({...quote,items:[{...item,qty:2}]})).total,55000);
  assert.equal((await call({...quote,items:[{id:'prd-mch-01-1',qty:1,choices:[0,1]}]})).total,40000);
  await call({...quote,items:[{...item,qty:-1}]},400);
  await call({...quote,items:[item,{id:'prd-mch-04-3',qty:1,choices:[]}]},400);
  await call({...create,total:29000},409);
});
test('Un doble clic mantiene un solo pedido y el PIN completa una única entrega',async()=>{
  const [a,b]=await Promise.all([call(create),call(create)]);
  assert.equal(a.number,b.number);
  assert.equal(a.pin,b.pin);
  const move=(from,pin)=>({action:'advance',id:a.id,from,pin});
  assert.equal((await call(move('created'))).status,'preparing');
  await call(move('created'),409);
  assert.equal((await call(move('preparing'))).status,'ready_for_pickup');
  assert.equal((await call(move('ready_for_pickup'))).status,'on_the_way');
  await call(move('on_the_way','0000'),400);
  assert.equal((await call(move('on_the_way',a.pin))).status,'delivered');
  await call(move('on_the_way',a.pin),409);
  const rating={action:'review',id:a.id,shopScore:3,driverScore:4,body:'Reservado para la prueba'};
  const saved=await call(rating);
  assert.equal(saved.review.state,'private');
  assert(!('pin' in saved));
  await call({...rating,driverScore:5},409);
  const view=await call();
  assert.equal(view.feedback.stats[saved.shop].votes,1);
  assert.equal(view.feedback.comments.length,0);
  await call({action:'moderate',role:'admin',ref:saved.review.ref,decision:'published'},404);
  const second=new Database(process.env.DB_FILE,{readonly:true});
  assert.deepEqual(second.prepare('SELECT status FROM pilot_orders').all(),[{status:'delivered'}]);
  assert.equal(second.prepare('SELECT count(*) n FROM orders').get().n,0);
  second.close();
});
test('Un pedido recién creado se puede cancelar sin generar un despacho',async()=>{
  const {id}=await call({...create,id:crypto.randomUUID()});
  assert.equal((await call({id,action:'cancel',from:'created'})).status,'cancelled');
  await call({id,action:'advance',from:'created'},409);
});

// Pruebas de los cuatro municipios con la API real de Express y una BD nueva.
const markets=['yopal','saravena','arauca','puerto-carreno'];
const defaults=[30000,29500,30000,30500];
async function forCity(id,expected=200) {
 const res=await fetch(base+'/api/piloto?city='+id);
 assert.equal(res.status,expected);return res.json();
}
const example=c=>({id:c.products.find(p=>p.id.endsWith('prd-mch-03-1')).id,qty:1,choices:[0]});
test('Cuatro ciudades, 20 zonas y 420 cotizaciones con tarifas coherentes',async()=>{
 const seen=new Set(); let prices=0;
 for (const [index,city] of markets.entries()) {
   const c=await forCity(city);
   assert.equal(c.city.id,city);
   assert.deepEqual(c.cities.map(x=>x.id),markets);
   assert.equal(c.zones.length,5); assert.equal(c.products.length,21);
   assert.equal(new Set(c.products.map(p=>p.shop)).size,9);
   assert.equal((await call({action:'quote',city,zone:c.zones[0].id,items:[example(c)]})).total,defaults[index]);
   if (index)assert.ok(!/Yopal|Casanare/i.test(JSON.stringify(c.products)));
   for (const z of c.zones) {
     assert.ok(!seen.has(z.id));seen.add(z.id);
     for(const p of c.products) {
       const items=[{id:p.id,qty:1,choices:p.options.map(()=>0)}];
       const r=await call({action:'quote',city,zone:z.id,items});
       assert.equal(r.city,city);
       assert.equal(r.total,p.price+c.service+p.rates[z.id].fee);
       assert.equal(r.minutes,p.rates[z.id].minutes);
       prices++;
     }
   }
 }
 assert.equal(seen.size,20);assert.equal(prices,420);
 await forCity('desconocida',400);
});
test('La API rechaza mezclas de ciudades y mantiene los pedidos independientes',async()=>{
 const all=await Promise.all(markets.map(m=>forCity(m)));
 for(const [i,c] of all.entries()) {
   const other=all[(i+1)%all.length];
   const body={city:c.city.id,zone:c.zones[0].id,items:[example(c)],action:'quote'};
   await call({...body,zone:other.zones[0].id},400);
   await call({...body,items:[example(other)]},409);
   await call({...body,city:'desconocida'},400);
   const id=crypto.randomUUID(), create={...body,id,action:'create',total:defaults[i]};
   const o=await call(create);
   assert.ok(o.number.startsWith(c.city.prefix+'-'));
   assert.equal(o.cityName,c.city.name);assert.equal(o.point,c.zones[0].name);
   await call({action:'read',id,city:other.city.id},404);
   await call({action:'cancel',id,city:other.city.id,from:'created'},404);
   assert.equal((await call(create)).number,o.number);
   for(const from of ['created','preparing','ready_for_pickup','on_the_way']){
     await call({action:'advance',from,id,city:c.city.id,pin:o.pin});
   }
   assert.equal((await call({action:'read',id,city:c.city.id})).status,'delivered');
   await call({action:'advance',from:'on_the_way',id,city:c.city.id,pin:o.pin},409);
 }
});

test('El simulador aislado no permite abrir tableros ni editar comercios',async()=>{
 assert.equal((await call()).operations,false);
 await call({role:'admin',action:'board'},404);
 await call({role:'proveedor',action:'setShop',shop:'mch-03',open:false},404);
});
