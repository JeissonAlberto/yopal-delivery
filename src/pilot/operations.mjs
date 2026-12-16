// Shared by SQLite and Workers D1. All operators are simulated by the private pilot owner.
import { runPilot } from './core.mjs';
import { cities } from './regions.mjs';

const reject = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const need = (ok,message,status) => { if(!ok) reject(message,status); };
const cityExpr = "COALESCE(json_extract(receipt,'$.city'),'yopal')";
const drivers = ['Luna','Mateo','Sofía'];
const parse = row=>row ? {...JSON.parse(row.receipt),status:row.status}:null;
const cleanOrder=({id,pin,review,...order})=>order;
const feedbackScope="status='delivered' AND json_type(receipt,'$.review')='object' AND "+cityExpr+"=?";
const validComment=value=>typeof value==='string'&&Array.from(value).length<=400
  && !/[\p{Cc}\u200B-\u200F\u202A-\u202E\u2066-\u2069@<>]|https?:|www\.|\.com|\.co\/|:\/\//iu.test(value)
  && (value.match(/\p{N}/gu)||[]).length<7;
const active = "status NOT IN ('cancelled','delivered')";

export function pilotStore(db,d1=false) {
  function query(sql,params,mode){
    const stmt=db.prepare(sql);
    if(d1)return stmt.bind(...params)[mode==='get'?'first':mode]();
    return stmt[mode](...params);
  }
  const one=(sql,...args)=>query(sql,args,'get');
  const all=async(sql,...args)=>{const r=await query(sql,args,'all');return d1?r.results:r;};
  const update=async(sql,...args)=>{const r=await query(sql,args,'run');return (d1?r.meta.changes:r.changes)===1;};
  return {
    insert:o=>update("INSERT INTO pilot_orders (id,receipt,status,created) SELECT ?,?,'created',? WHERE NOT EXISTS(SELECT 1 FROM pilot_orders WHERE json_extract(receipt,'$.number')=?) ON CONFLICT(id) DO NOTHING",o.id,JSON.stringify(o),o.created,o.number),
    read:async id=>parse(await one('SELECT receipt,status FROM pilot_orders WHERE id=?',id)),
    change:(id,from,to)=>update("UPDATE pilot_orders SET status=?,receipt=CASE WHEN ? IN ('delivered','cancelled') THEN json_remove(json_set(receipt,'$.updated',?),'$.pin') ELSE json_set(receipt,'$.updated',?) END WHERE id=? AND status=?",to,to,Date.now(),Date.now(),id,from),
    review:(id,city,review)=>update("UPDATE pilot_orders SET receipt=json_set(receipt,'$.review',json(?)) WHERE id=? AND "+cityExpr+"=? AND status='delivered' AND json_type(receipt,'$.review') IS NULL",JSON.stringify(review),id,city),
    moderate:(city,rid,decision,reason)=>update("UPDATE pilot_orders SET receipt=json_set(receipt,'$.review.state',?,'$.review.reason',?) WHERE "+feedbackScope+" AND json_extract(receipt,'$.review.ref')=? AND (json_extract(receipt,'$.review.state')='pending' OR (?='hidden' AND json_extract(receipt,'$.review.state')='published'))",decision,reason,city,rid,decision),
    async feedback(city,role='',who=''){
      // The simulator stores one rating in the receipt. Only anonymous summaries leave this query.
      const rider=role==='repartidor', field=rider?'driver':'shop', scope=feedbackScope+(who?" AND json_extract(receipt,'$."+field+"')=?":"");
      const args=who?[city,who]:[city];
      const value="json_extract(receipt,'$.review."+field+"Score')";
      const summaries=await all("SELECT json_extract(receipt,'$."+field+"') AS target,COUNT(*) AS votes,ROUND(AVG("+value+"),1) AS score FROM pilot_orders WHERE "+scope+" GROUP BY 1",...args);
      const stats=Object.fromEntries(summaries.map(({target,...r})=>[target,r]));
      if(rider)return {stats,comments:[],pending:[]};
      const cols="json_extract(receipt,'$.shop') AS shop,json_extract(receipt,'$.review.shopScore') AS stars,json_extract(receipt,'$.review.body') AS body"+(role==='admin'?",json_extract(receipt,'$.review.ref') AS ref":"");
      const comments=await all("WITH ranked AS (SELECT "+cols+", ROW_NUMBER() OVER (PARTITION BY json_extract(receipt,'$.shop') ORDER BY json_extract(receipt,'$.review.at') DESC,rowid DESC) AS pos FROM pilot_orders WHERE "+scope+" AND json_extract(receipt,'$.review.state')='published') SELECT * FROM ranked WHERE pos<=5 ORDER BY shop,pos",...args);
      const pending=role==='admin'?await all("SELECT "+cols+" FROM pilot_orders WHERE "+feedbackScope+" AND json_extract(receipt,'$.review.state')='pending' ORDER BY json_extract(receipt,'$.review.at') LIMIT 50",city):[];
      return {stats,comments,pending};
    },
    prefs:async city=>Object.fromEntries((await all('SELECT key,value FROM pilot_settings WHERE key GLOB ?',city+':*')).map(r=>[r.key.slice(city.length+1),JSON.parse(r.value)])),
    save:(city,key,value)=>update('INSERT INTO pilot_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',city+':'+key,JSON.stringify(value)),
    async records(city,shop){
      const scope=cityExpr+'=?'+(shop?" AND json_extract(receipt,'$.shop')=?":"");
      const args=shop?[city,shop]:[city];
      const rows=await all('SELECT receipt,status FROM pilot_orders WHERE '+scope+' ORDER BY ('+active+') DESC,created DESC LIMIT 250',...args);
      return rows.map(row=>cleanOrder(parse(row)));
    },
    async totals(){
      return all("SELECT "+cityExpr+" AS city, COUNT(*) AS total, SUM("+active+") AS active, SUM(status='cancelled') AS cancelled, SUM(status='delivered') AS done, SUM(CASE WHEN status='delivered' THEN json_extract(receipt,'$.total') ELSE 0 END) AS volume FROM pilot_orders GROUP BY 1");
    },
    async ticket(city,number){
      return parse(await one("SELECT receipt,status FROM pilot_orders WHERE "+cityExpr+"=? AND json_extract(receipt,'$.number')=?",city,number));
    },
    move(o,from,to,assign,oldDriver){
      const {status,...value}=o;
      const args=[JSON.stringify(value),to,o.id,from,JSON.stringify(oldDriver||null)];
      let sql="UPDATE pilot_orders SET receipt=?,status=? WHERE id=? AND status=? AND COALESCE(json_quote(json_extract(receipt,'$.driver')),'null')=?";
      if(assign) {
        sql+=" AND NOT EXISTS(SELECT 1 FROM pilot_orders WHERE "+cityExpr+"=? AND status IN ('assigned','on_the_way') AND json_extract(receipt,'$.driver')=? AND id<>?)";
        args.push(o.city||'yopal',assign,o.id);
      }
      return update(sql,...args);
    }
  };
}
async function inventory(store,source){
  const prefs=await store.prefs(source.city.id);
  const shops=[...new Map(source.products.map(p=>[p.shop,{id:p.shop,name:p.merchant,open:prefs['shop:'+p.shop]!==false}])).values()];
  const products=source.products.map(p=>{
    const setting=prefs['item:'+p.id]||{};
    return {...p,price:setting.price??p.price,available:setting.available!==false,open:prefs['shop:'+p.shop]!==false};
  });
  const fleet=drivers.map((name,k)=>({id:source.city.id+'-'+(k+1),name,online:prefs['rider:'+k]!==false}));
  return {shops,products,fleet};
}
export async function customerCatalog(store,source,operations,showRatings=true){
  const {products}=await inventory(store,source);
  return {...source,operations,feedback:showRatings?await store.feedback(source.city.id):undefined,products:products.filter(p=>p.open&&p.available)};
}
export async function perform(store,source,body,operations=true) {
  need(body&&typeof body==='object','Solicitud incorrecta.');
  const {action,role,driver,number}=body;
  let shop=body.shop;
  const city=source.city.id;
  if(action==='review'){
    need(!role&&!shop&&!driver,'El pedido determina el comercio y el repartidor.');
    const order=await runPilot(store,source,{action:'read',id:body.id});
    need(order.status==='delivered','Solo puedes calificar una entrega terminada.',409);
    const {shopScore,driverScore}=body;
    need([shopScore,driverScore].every(x=>Number.isInteger(x)&&x>=1&&x<=5),'Califica el comercio y el reparto de 1 a 5.');
    const text=body.body??'';
    need(validComment(text),'Usa hasta 400 caracteres sin datos de contacto ni enlaces.');
    const review={shopScore,driverScore,body:text.trim(),state:text.trim()?(operations?'pending':'private'):'empty',ref:crypto.randomUUID(),at:Date.now()};
    await store.review(order.id,city,review);
    const current=await store.read(order.id);
    need(['shopScore','driverScore','body'].every(k=>current?.review?.[k]===review[k]),'Ya calificaste esta entrega.',409);
    return current;
  }
  if(['quote','read' ,'create','cancel','advance'].includes(action)){
    if(operations&&action==='advance')reject('Actualiza el pedido desde el perfil correspondiente.',409);
    const menu=['quote','create'].includes(action)?await customerCatalog(store,source,operations,false):source;
    return runPilot(store,menu,body);
  }
  need(operations,'Solo disponible en la prueba privada.',404);
  need(['proveedor','repartidor','admin'].includes(role),'Selecciona un perfil válido.');
  if(action==='moderate'){
    const {ref,decision,reason=''}=body;
    need(role==='admin'&&typeof ref==='string'&&ref.length===36,'Revisión no disponible.');
    need((decision==='published'&&reason==='')||(decision==='hidden'&&['privacy','abuse','spam'].includes(reason)),'Elige un motivo para ocultar el texto.');
    need(await store.moderate(city,ref,decision,reason),'La reseña cambió o es de otra ciudad.',409);
    return {ok:true};
  }
  const {shops,products,fleet}=await inventory(store,source);
  if(action==='board'&&role==='proveedor'){
    const rows=await store.records(city,null);
    for (const s of shops)s.waiting=rows.filter(o=>o.shop===s.id&&o.status==='created').length;
    if(!shop)shop=shops.find(s=>s.waiting)?.id || shops[0]?.id;
  }
  const provider=shops.find(x=>x.id===shop);
  const rider=fleet.find(x=>x.id===driver);
  if(role==='proveedor')need(provider,'Selecciona un negocio de esta ciudad.');
  if(role==='repartidor')need(rider,'Selecciona un repartidor de esta ciudad.');
  if(action==='board'){
    let orders=await store.records(city,role==='proveedor'?shop:null);
    if(role==='repartidor')orders=orders.filter(o=>o.driver===driver||o.status==='ready_for_pickup');
    const totals=role==='admin'?await store.totals():[];
    return {city:source.city,cities,shops,orders,fleet,shop,
      feedback:await store.feedback(city,role,role==='proveedor'?shop:role==='repartidor'?driver:''),
      products:role==='proveedor'?products.filter(p=>p.shop===shop):[],
      totals:role==='admin'?cities.map(c=>({...c,total:0,done:0,active:0,cancelled:0,volume:0,...totals.find(t=>t.city===c.id)})):[]};
  }
  if(action==='setShop'){
    need(provider&&role!=='repartidor'&&typeof body.open==='boolean','Selecciona el comercio.');
    await store.save(city,'shop:'+shop,body.open);
    return {ok:true};
  }
  if(action==='setProduct'){
    const p=products.find(p=>p.id===body.item&&p.shop===shop);
    need(role==='proveedor'&&p,'El producto debe pertenecer al negocio.');
    need(typeof body.available==='boolean'&&Number.isSafeInteger(body.price)&&body.price>=100&&body.price<=10000000,'Ingresa un precio válido en pesos enteros.');
    await store.save(city,'item:'+p.id,{price:body.price,available:body.available});
    return {ok:true};
  }
  if(action==='online'){
    need(role==='repartidor'&&typeof body.online==='boolean','Estado de conexión no válido.');
    if(!body.online)need(!(await store.records(city,null)).some(o=>o.driver===driver&&['assigned','on_the_way'].includes(o.status)),'Completa o libera tu pedido primero.',409);
    await store.save(city,'rider:'+fleet.indexOf(rider),body.online);
    return {ok:true};
  }
  need(action==='move'&&typeof number==='string','Movimiento no válido.');
  const o=await store.ticket(city,number);
  need(o&&(role!=='proveedor'||o.shop===shop),'Pedido no encontrado en esta vista.',404);
  const from=o.status, to=body.to;
  need(from===body.from,'El pedido cambió. Actualiza la vista.',409);
  const staff=role==='repartidor', admin=role==='admin', merchant=role==='proveedor';
  const assigned=staff&&o.driver===driver;
  const reserving=to==='assigned'&&((from==='ready_for_pickup'&&(staff||admin))||(from==='assigned'&&admin));
  const releasing=to==='ready_for_pickup'&&from==='assigned'&&(assigned||admin);
  const accepting=merchant&&((from==='created'&&to==='preparing')||(from==='preparing'&&to==='ready_for_pickup'));
  const cancelling=to==='cancelled'&&((merchant&&from==='created')||(admin&&['created','preparing','ready_for_pickup','assigned'].includes(from)));
  const delivery=assigned&&((from==='assigned'&&to==='on_the_way')||(from==='on_the_way'&&to==='delivered'));
  need(reserving||releasing||accepting||cancelling||delivery,'El perfil o estado no permite este cambio.',409);
  if(reserving)need(rider?.online,'Selecciona un repartidor disponible.',409);
  if(to==='delivered')need(o.pin===body.pin,'PIN incorrecto. Compruébalo con el cliente.');
  if(cancelling)need(['Sin existencias','Cierre del negocio','Solicitud del cliente','Sin repartidor'].includes(body.reason),'Selecciona el motivo de cancelación.');
  const oldDriver=o.driver;
  const updated=Date.now();
  const changed={...o,updated,
    driver:reserving?driver:releasing?null:oldDriver,
    driverName:reserving?rider.name:releasing?null:o.driverName,
    reason:cancelling?body.reason:undefined,
    events:[...(o.events||[]),{at:updated,role,to,operator:reserving?rider.name:undefined}].slice(-36)};
  if(to==='delivered'||to==='cancelled')delete changed.pin;
  if(to==='delivered')changed.earning=Math.round(o.fee*0.85);
  need(await store.move(changed,from,to,reserving?driver:null,oldDriver),'La asignación o el pedido cambió. Actualiza la vista.',409);
  return cleanOrder({...changed,status:to});
}
