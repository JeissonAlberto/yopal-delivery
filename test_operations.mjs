import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'lupin-operaciones-'));
Object.assign(process.env,{NODE_ENV:'test',PILOT_ONLY:'0',PORT:'0',DB_FILE:join(dir,'lab.sqlite')});
const {ready,app}=await import('./src/server.js');
const server=await ready;
const {db}=await import('./src/db/database.js');
const base='http://127.0.0.1:'+server.address().port;
after(async()=>{
 await new Promise(resolve=>app.get('io').close(resolve));db.close();rmSync(dir,{recursive:true,force:true});
});
async function request(city,data,expected=200){
 const r=await fetch(base+'/api/piloto?city='+city,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city,...data})}:{});
 const body=await r.json();
 if(expected)assert.equal(r.status,expected,JSON.stringify({action:data?.action,from:data?.from,error:body.error}));
 return expected?body:r.status;
}
async function basket(city){
 const menu=await request(city);
 const product=menu.products.find(p=>p.id.endsWith('prd-mch-03-1'));
 const items=[{id:product.id,qty:1,choices:product.options.map(()=>0)}];
 const params={items,zone:menu.zones[0].id,action:'quote'};
 const quote=await request(city,params);
 return {product,params,quote,create:{...params,action:'create',total:quote.total,id:crypto.randomUUID(),note:'Puerta azul'}};
}
async function readyOrder(city){
 const {create}=await basket(city);
 const order=await request(city,create);
 const op={action:'move',role:'proveedor',shop:order.shop,number:order.number};
 await request(city,{...op,from:'created',to:'preparing'});
 await request(city,{...op,from:'preparing',to:'ready_for_pickup'});
 return order;
}
const regions=['yopal','saravena','arauca','puerto-carreno'];
test('Las cuatro entradas de la aplicación cargan el módulo regional',async()=>{
 for(const name of ['client','merchant','driver','admin']){
  const response=await fetch(base+'/'+name+'/');assert.equal(response.status,200);
  assert.match(await response.text(),/piloto\/boot.js/);
 }
 for(const f of ['app.js','panel.js','roles.css','icons.svg'])assert.equal((await fetch(base+'/piloto/'+f)).status,200);
});
for(const city of regions)test(city+' · compra, negocio, asignación, PIN y cierre de caja',async()=>{
 const send=(data,code)=>request(city,data,code);
 const {create}=await basket(city);
 const {id,number,shop,pin,total,fee}=await send(create);
 const seller={role:'proveedor',shop},driver={role:'repartidor',driver:city+'-1'};
 const admin={role:'admin'}, move={action:'move',number};
 const board=await send({action:'board',role:'proveedor'});
 assert.equal(board.shop,shop);assert.equal(board.shops.find(s=>s.id===shop).waiting,1);
 assert.equal(board.orders[0].note,'Puerta azul');
 for(const user of [seller,admin,driver]){
  const {orders}=await send({action:'board',...user});
  for(const o of orders){assert(!('id' in o));assert(!('pin' in o))}
 }
 const review={action:'review',id,shopScore:2,driverScore:5,body:'Llegó completo & bien empacado'};
 await send(review,409);
 await send({action:'advance',id,from:'created'},409);
 await send({...move,...driver,from:'created',to:'preparing'},409);
 await send({...move,...seller,shop:board.shops.find(s=>s.id!==shop).id,from:'created',to:'preparing'},404);
 await send({...move,...seller,from:'created',to:'preparing'});
 await send({action:'cancel',id,from:'created'},409);
 await send({...move,...seller,from:'preparing',to:'ready_for_pickup'});
 await request(regions[(regions.indexOf(city)+1)%4],{...move,...admin,from:'ready_for_pickup',to:'cancelled',reason:'Sin repartidor'},404);
 const offer=await send({...driver,action:'board'});
 assert.equal(offer.orders[0].number,number);assert(!('pin' in offer.orders[0]));
 const race=await Promise.all([1,2].map(i=>send({...driver,driver:city+'-'+i,...move,from:'ready_for_pickup',to:'assigned'},0)));
 assert.deepEqual([...race].sort(),[200,409]);
 const who=race.indexOf(200)+1;
 driver.driver=city+'-'+who;
 await send({...driver,action:'online',online:false},409);
 await send({...move,...driver,driver:city+'-'+(3-who),from:'assigned',to:'on_the_way'},409);
 await send({...move,...driver,from:'assigned',to:'on_the_way'});
 await send({...move,...admin,from:'on_the_way',to:'cancelled',reason:'Solicitud del cliente'},409);
 const drop={...move,...driver,from:'on_the_way',to:'delivered',pin};
 await send({...drop,pin:'0000'},400);
 const closed=await send(drop);assert.equal(closed.earning,Math.round(.85*fee));assert(!('pin' in closed));
 await send(drop,409);
 const receipt=await send({action:'read',id});
 assert.equal(receipt.status,'delivered');assert.equal(receipt.events.length,5);
 const summary=(await send({action:'board',...admin})).totals;
 assert.equal(summary.length,4);
 const here=summary.find(c=>c.id===city);
 assert(!('pin' in receipt));
 for(const wrong of [{body:'Contacta 300 555 1234'},{body:'<b>hola</b>'},{body:'😄'.repeat(401)},{shopScore:0},{driverScore:6},{shopScore:1.5},{shop}])await send({...review,...wrong},400);
 const other=regions[(regions.indexOf(city)+1)%4];
 await request(other,review,404);
 const [a,b]=await Promise.all([send(review),send(review)]);
 assert.equal(a.review.ref,b.review.ref);
 await send({...review,shopScore:3},409);
 const watch=who=>send({action:'board',...who});
 const d=await watch(driver);
 assert.deepEqual(d.feedback.stats[driver.driver],{votes:1,score:5});
 assert(!('review' in d.orders[0]));
 assert.deepEqual((await watch(seller)).feedback.stats[shop],{votes:1,score:2});
 assert(!(await request(city)).feedback.comments.length);
 const {pending}= (await watch(admin)).feedback;
 assert.equal(pending.length,1);
 assert.equal(pending[0].body,review.body);
 const cmd={action:'moderate',ref:a.review.ref,decision:'published'};
 await send({...seller,...cmd},400);
 await request(other,{...admin,...cmd},409);
 await send({...admin,...cmd});
 const pub=(await request(city)).feedback.comments[0];
 assert.equal(pub.body,review.body);assert.deepEqual(Object.keys(pub).sort(),['body','pos','shop','stars']);
 await send({...admin,...cmd,decision:'hidden'},400);
 await send({...admin,...cmd,decision:'hidden',reason:'privacy'});
 assert(!(await request(city)).feedback.comments.length);
 assert.deepEqual((await request(city)).feedback.stats[shop],{votes:1,score:2});
 assert.equal(here.done,1);assert.equal(here.volume,total);assert.equal(here.active,0);
});
test('Cierre de tienda, precio y existencia por ciudad. El servidor rechaza una cotización vencida',async()=>{
 const city='saravena',send=(data,code)=>request(city,data,code);
 const {product:p,params,create}=await basket(city);
 const edit={action:'setProduct',shop:p.shop,item:p.id,role:'proveedor',available:true,price:p.price+900};
 await send({...edit,role:'admin'},400);
 await send({...edit,price:-1},400);
 await send(edit);
 assert.equal((await send(params)).total,create.total+900);
 await send(create,409);
 assert.equal((await basket('arauca')).product.price,p.price);
 await send({...edit,available:false});await send(params,409);
 await send({...edit,price:p.price});
 const close={action:'setShop',shop:p.shop,role:'admin',open:false};
 await send(close);assert(!(await send()).products.some(q=>q.shop===p.shop));await send(params,409);
 await send({...close,open:true});assert.equal((await send(params)).total,create.total);
});
test('Control de disponibilidad, doble reserva, reasignación, liberación y cancelación',async()=>{
 const city='arauca',send=(data,code)=>request(city,data,code);
 const a=await readyOrder(city),b=await readyOrder(city);
 const rider={driver:city+'-1',role:'repartidor'};
 const assign={action:'move',role:'admin',number:a.number,from:'ready_for_pickup',to:'assigned',driver:rider.driver};
 await send({action:'online',...rider,online:false});
 await send(assign,409);await send({action:'online',...rider,online:true});
 await send(assign);await send({...assign,number:b.number},409);
 await send({...assign,from:'assigned',driver:city+'-2'});
 await send({...assign,...rider,from:'assigned',to:'ready_for_pickup'},409);
 await send({...assign,...rider,driver:city+'-2',from:'assigned',to:'ready_for_pickup'});
 for(const o of [a,b]){
  await send({...assign,number:o.number,to:'cancelled'},400);
  await send({...assign,number:o.number,to:'cancelled',reason:'Sin repartidor'});
 }
 const here=(await send({action:'board',role:'admin'})).totals.find(c=>c.id===city);
 assert.equal(here.cancelled,2);assert.equal(here.active,0);
});

test('Un código de pedido nunca puede identificar dos recibos',async()=>{
 const city='puerto-carreno';
 const {create}=await basket(city);
 const first=await request(city,create);
 const other=first.id.slice(0,8)+crypto.randomUUID().slice(8);
 await request(city,{...create,id:other},409);
 await request(city,{action:'read',id:other},404);
 assert.equal((await request(city,create)).number,first.number);
});

test('Saravena · ensayo guiado, cinco zonas, PIN y calificaciones aisladas del directorio', async()=>{
 const city='saravena',send=(data,code)=>request(city,data,code);
 const html=await fetch(base+'/piloto/saravena.html');
 assert.equal(html.status,200);
 assert.match(await html.text(),/saravena\.js/);
 for(const f of ['saravena.js','saravena.css'])assert.equal((await fetch(base+'/piloto/'+f)).status,200);
 const real=(await (await fetch(base+'/piloto/comercios.json')).json()).filter(x=>x.city===city);
 assert(real.length>=201&&real.every(r=>r.source.startsWith('https://')));
 const menu=await send();
 assert.equal(menu.zones.length,5);
 const note='Ensayo guiado de Saravena';
 for(const n of ['03','02','09','04','01']){
  const p=menu.products.find(item=>item.id==='srv-prd-mch-'+n+'-1');
  assert(p&&!real.some(x=>x.id===p.shop));
  const items=[{id:p.id,qty:1,choices:p.options.map(()=>0)}];
  for(const z of menu.zones){
   const q=await send({action:'quote',items,zone:z.id});
   assert.equal(q.total,q.subtotal+q.fee+q.service);
   assert.equal(q.fee,p.rates[z.id].fee);
  }
 }
 const {create}=await basket(city);
 const o=await send({...create,note,zone:'srv-centro'});
 assert.equal(o.total,29500);
 const read=()=>send({action:'read',id:o.id});
 assert.equal((await read()).note,note);
 const vendor={role:'proveedor',shop:o.shop}, driver={role:'repartidor',driver:'saravena-1'};
 const move=(from,to,actor,code=200)=>send({action:'move',from,to,number:o.number,...actor},code);
 await move('created','preparing',vendor);await move('preparing','ready_for_pickup',vendor);
 await move('ready_for_pickup','assigned',{role:'admin',driver:driver.driver});
 await move('assigned','on_the_way',driver);
 await move('on_the_way','delivered',{...driver,pin:'0000'},400);
 assert.equal((await read()).status,'on_the_way');
 await move('on_the_way','delivered',{...driver,pin:o.pin});
 const done=await read();
 assert.equal(done.pin,undefined);
 assert.equal(done.events.length,5);
 const feedback={action:'review',id:o.id,shopScore:4,driverScore:5,body:'Pedido de laboratorio'};
 const r=await send(feedback);
 assert.equal(r.review.state,'pending');
 await send({...feedback,shopScore:3},409);
 await send({action:'moderate',role:'admin',decision:'published',ref:r.review.ref});
 assert.equal((await read()).review.state,'published');
 assert.equal((await send({action:'board',role:'admin'})).orders.find(order=>order.number===o.number).status,'delivered');
});
