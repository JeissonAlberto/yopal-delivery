import { role, roles, icon, link, switcher, escapeHTML as h } from './boot.js';

const root=document.getElementById('lupin');
const $=id=>document.getElementById(id);
const business=role==='proveedor', courier=role==='repartidor', admin=role==='admin';
const labels={created:'Por aceptar',preparing:'En preparación',ready_for_pickup:'Listo para recoger',assigned:'Asignado',on_the_way:'En camino',delivered:'Entregado',cancelled:'Cancelado'};
const quantity=(n,one,many)=>n+' '+(n===1?one:many);
const final=o=>['delivered','cancelled'].includes(o.status);
const inTrip=o=>['assigned','on_the_way'].includes(o.status);
const money=v=>'$'+new Intl.NumberFormat('es-CO').format(v||0);
const time=t=>new Date(t).toLocaleString('es-CO',{timeZone:'America/Bogota',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const sum=(arr,key)=>arr.reduce((v,x)=>v+(x[key]||0),0);
const status=(name,color='')=>`<span class="op-state ${color}">${h(name)}</span>`;
const opt=(id,title,selected)=>`<option value="${h(id)}" ${id===selected?'selected':''}>${h(title)}</option>`;
const seller=()=>model.shops.find(s=>s.id===shop);
const rider=()=>model.fleet.find(r=>r.id===driver);
const liveTrip=id=>model.orders.find(o=>o.driver===id&&inTrip(o));
const href=(r,p)=>h(link(r,city,p));
const route=(r,title,p)=>`<a class="op-route" href="${href(r,p)}">${h(title)} ${icon('chevron-right',15)}</a>`;
let model,city,shop,driver,tab,search='',dirty=false,waiting=false,serial=0,timer;
let scope='all';

function notify(message){
 const t=$('toast');t.hidden=false;t.textContent=message;
 clearTimeout(timer);timer=setTimeout(()=>{t.hidden=true},4600);
}
async function api(action,fields={}){
 const resp=await fetch('/api/piloto',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city,role,shop,driver,action,...fields})});
 const value=await resp.json();
 if(!resp.ok)throw new Error(value.error||'No se guardó el cambio.');
 return value;
}
function profile(){
 const cityField=`<label>${icon('map-pin',17)}<select id="region" aria-label="Ciudad de operación">${model.cities.map(c=>opt(c.id,c.name+' · '+c.department,city)).join('')}</select></label>`;
 let actor='';
 if(business)actor=`<label>${icon('store',17)}<select id="person" aria-label="Comercio">${model.shops.map(s=>opt(s.id,s.name+(s.waiting?' · '+quantity(s.waiting,'nuevo','nuevos'):'')+(s.open?'':' · Cerrado'),shop)).join('')}</select></label>`;
 if(courier)actor=`<label>${icon('motorbike',19)}<select id="person" aria-label="Repartidor">${model.fleet.map(r=>opt(r.id,r.name+' · '+(r.online?'En línea':'Desconectado'),driver)).join('')}</select></label>`;
 return `<div class="op-header"><div class="wrap">
 <a class="brand" aria-label="LUPIN Express, tienda" href="${href('cliente')}"><span class="brand-icon">${icon('store',25)}</span><strong>LUPIN<em>express</em></strong></a>
 <div class="op-select">${cityField}${actor}</div>
 <button data-op="refresh" class="op-sub" aria-label="Actualizar panel">${icon('rotate-ccw',16)}<span>Actualizar</span></button></div></div>`;
}
function heading(){
 const {orders,totals}=model, delivered=orders.filter(o=>o.status==='delivered');
 const count=s=>orders.filter(o=>o.status===s).length;
 const incoming=count('created'),offers=count('ready_for_pickup');
 const here=totals.find(c=>c.id===city);
 let title,summary,action,metrics;
 if(business){
  title=seller().name;
  const open=seller().open;
  summary=open?(incoming?(incoming===1?'Tienes un pedido por aceptar.':'Tienes '+incoming+' pedidos por aceptar.'):'Recibes pedidos en la tienda de '+model.city.name+'.'):'Tu catálogo está oculto. Puedes terminar los pedidos que ya aceptaste.';
  action=toggleShop(seller());
  metrics=[['receipt-text','Por aceptar',incoming],['chef-hat','En cocina',count('preparing')],['package','Listos',offers],['wallet','Venta entregada',money(sum(delivered,'subtotal'))]];
 }else if(courier){
  const current=liveTrip(driver);
  title='Hola, '+rider().name;
  summary=current?'Tu pedido '+current.number+' está '+(current.status==='assigned'?'listo para recoger.':'en camino.'):(rider().online?'Estás en línea en '+model.city.name+'.':'Conéctate para aceptar entregas.');
  action=`<button class="op-toggle" data-op="online" aria-pressed="${rider().online}">${rider().online?'Desconectarme':'Conectarme'}</button>`;
  metrics=[['package','Ofertas',offers],['motorbike','En curso',current?1:0],['check-check','Entregas',delivered.length],['wallet','Ganancia simulada',money(sum(delivered,'earning'))]];
 }else{
  title='Operación regional';
  summary=quantity(sum(totals,'active'),'pedido activo','pedidos activos')+' en las cuatro ciudades.';
  action=`<button data-op="export" class="op-toggle">${icon('receipt-text',17)} Exportar CSV</button>`;
  metrics=[['clock-3','En curso',here.active],['check-check','Entregados',here.done],['x','Cancelados',here.cancelled],['wallet','Total entregado',money(here.volume)]];
 }
 const cities=admin?`<div class="op-cities">${totals.map(c=>`<a href="${h(link(role,c.id))}" ${city===c.id?'aria-current="page"':''}><b>${h(c.name)}</b><span>${quantity(c.active,'activo','activos')} · ${quantity(c.done,'entregado','entregados')}</span></a>`).join('')}</div>`:'';
 return `<section class="op-hero"><div class="op-intro"><div><small>${icon(roles[role][1],17)} ${roles[role][0]} &nbsp;/&nbsp; ${h(model.city.name)}</small>
 <h1>${h(title)}</h1><p>${h(summary)}</p></div>${action}</div>${cities}</section>
 <div class="op-metrics">${metrics.map(([sym,k,v])=>`<div><i>${icon(sym,22)}</i><div><small>${k}</small><b>${v}</b></div></div>`).join('')}</div>`;
}
function toggleShop(s){
 return `<button class="op-toggle" data-op="shop" data-id="${s.id}" aria-pressed="${s.open}">${s.open?'Cerrar negocio':'Abrir negocio'}</button>`;
}
function menu(){
 return `<div class="op-list">${model.products.map(p=>`<form class="op-card op-item" data-form="product" data-id="${p.id}">
 <img src="${h(p.image)}" alt=""><div><small>${h(p.category)}</small><h3>${h(p.name)}</h3></div>
 <label>Precio base (COP)<input name="price" type="number" min="100" max="10000000" step="1" required value="${p.price}"></label>
 <label class="op-check"><input type="checkbox" name="available" ${p.available?'checked':''}>Disponible</label>
 <button class="op-primary">Guardar</button></form>`).join('')}</div>`;
}
function staff(){
 return `<div class="op-cards">${model.fleet.map(r=>{
   const trip=liveTrip(r.id), delivered=model.orders.filter(o=>o.driver===r.id&&o.status==='delivered');
   return `<section class="op-card"><div class="op-pair"><h3>${icon('motorbike',21)} ${h(r.name)}</h3>${status(!r.online?'Desconectado':trip?'En servicio':'Disponible',!r.online?'off':trip?'':'ok')}</div>
   <p>${trip?h(trip.number)+' · '+h(trip.point):'Sin entrega asignada'}</p>
   <div class="op-pair"><small>${quantity(delivered.length,'entrega','entregas')}</small><b>${money(sum(delivered,'earning'))}</b></div>${route('repartidor','Ver reparto',{conductor:r.id})}</section>`;
 }).join('')}</div>`;
}
function merchants(){
 return `<div class="op-cards">${model.shops.map(s=>`<section class="op-card"><div class="op-pair"><h3>${h(s.name)}</h3>${status(s.open?'Abierto':'Cerrado',s.open?'ok':'off')}</div>
 <p>${model.orders.filter(o=>o.shop===s.id&&!final(o)).length} en curso</p><div class="op-pair">${route('proveedor','Ver negocio',{negocio:s.id})}${toggleShop(s)}</div></section>`).join('')}</div>`;
}
function transactions(){
 const list=model.orders.filter(o=>o.status==='delivered');
 return `<div class="op-card"><div class="op-pair"><h2>Resumen de entregas</h2><b>${money(sum(list,'earning'))}</b></div>
 <p>Recibes el 85 % del domicilio simulado de cada entrega completada en ${h(model.city.name)}.</p>
 ${list.map(o=>`<div class="op-pair op-payment"><div><b>${h(o.number)} · ${h(o.point)}</b><small>${time(o.updated)} · Envío ${money(o.fee)}</small></div><strong>+ ${money(o.earning)}</strong></div>`).join('')||'<small>Todavía no has completado entregas aquí.</small>'}</div>`;
}
function actions(o){
 const move=(to,title,secondary=false,disabled=false)=>`<button class="${secondary?'op-sub':'op-primary'}" data-op="move" data-to="${to}" ${disabled?'disabled':''}>${h(title)}</button>`;
 const cancel=`<details class="op-cancel"><summary>Cancelar pedido</summary><form data-form="cancel">
 <select name="reason" required aria-label="Motivo de cancelación"><option value="">Elige un motivo</option>${['Sin existencias','Cierre del negocio','Solicitud del cliente','Sin repartidor'].map(s=>opt(s,s)).join('')}</select>
 <button class="op-sub">Confirmar cancelación</button></form></details>`;
 const toDriver=()=>route('repartidor','Abrir reparto',o.driver?{conductor:o.driver}:{});
 if(final(o))return '';
 if(business){
   if(o.status==='created')return move('preparing','Aceptar y preparar')+cancel;
   if(o.status==='preparing')return move('ready_for_pickup','Listo para recoger');
   return toDriver();
 }
 if(courier){
   if(o.status==='ready_for_pickup')return move('assigned',!rider().online?'Conéctate para aceptar':liveTrip(driver)?'Termina tu entrega primero':'Aceptar entrega',false,!rider().online||!!liveTrip(driver));
   if(o.status==='assigned')return move('on_the_way','Confirmar recogida')+move('ready_for_pickup','Liberar pedido',true);
   return `<form data-form="deliver" class="op-pin"><label>PIN del cliente<input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="4 dígitos" required></label><button class="op-primary">Confirmar entrega</button></form>`;
 }
 if(o.status==='on_the_way')return toDriver();
 if(['created','preparing'].includes(o.status))return route('proveedor','Abrir negocio',{negocio:o.shop})+cancel;
 const available=model.fleet.filter(r=>r.online&&!liveTrip(r.id));
 return `${available.length?`<form data-form="assign"><select aria-label="Repartidor disponible" required name="driver">${available.map(r=>opt(r.id,r.name)).join('')}</select><button class="op-primary">${o.driver?'Reasignar':'Asignar reparto'}</button></form>`:'<small>No hay repartidores libres.</small>'}
 ${o.driver?move('ready_for_pickup','Liberar pedido',true)+toDriver():''}${cancel}`;
}
function card(o){
 const trip=courier&&inTrip(o);
 const events=[{at:o.created,role:'cliente',to:'created'},...(o.events||[])];
 if(o.status!==events.at(-1).to)events.push({at:o.updated||o.created,to:o.status,role:'cliente'});
 return `<section class="op-card op-ticket ${trip?'op-active':''}" data-number="${h(o.number)}">
 <div class="op-pair"><div><b>${h(o.number)}</b><small>${time(o.created)}</small></div>${status(labels[o.status],o.status==='cancelled'?'off':['delivered','ready_for_pickup'].includes(o.status)?'ok':'')}</div>
 ${courier?`<div class="op-journey"><div>${icon('store',20)}<div><small>Recoge en</small><h3>${h(o.merchant)}</h3></div></div><div>${icon('map-pin',20)}<div><small>Entrega en ${h(model.city.name)}</small><h3>${h(o.point)}</h3></div></div></div>`:
 `<h3>${business?h(o.point):h(o.merchant)}</h3><p>${!business?h(o.point)+' · ':''}${h(o.driverName||'Sin asignar')} · ${o.minutes} min estimados</p>`}
 ${o.note?`<p class="op-note">Referencia · ${h(o.note)}</p>`:''}
 ${o.reason?`<p>Motivo · ${h(o.reason)}</p>`:''}
 <div class="op-lines">${o.items.map(i=>`<div class="op-pair"><div>${i.qty} × ${h(i.name)}<small>${h(i.labels.join(' · '))}</small></div>${courier?'':`<b>${money(i.unit*i.qty)}</b>`}</div>`).join('')}</div>
 <div class="op-pair"><small>${business?'Productos':'Total simulado'}</small><b>${money(business?o.subtotal:o.total)}</b></div>
 ${courier&&o.status!=='cancelled'?`<div class="op-pair op-gain"><span>${o.earning?'Ganancia':'Ganarías'}</span><b>${money(o.earning??Math.round(o.fee*.85))}</b></div>`:''}
 <details class="op-events"><summary>Ver seguimiento</summary>${events.map(e=>`<p>${time(e.at)} · ${h(labels[e.to])} · ${h(e.operator||roles[e.role]?.[0])}</p>`).join('')}</details>
 <div class="op-controls">${actions(o)}</div></section>`;
}
function filterOrders(){
 const rows=model.orders.filter(o=>{
   if((tab==='history')!==final(o))return false;
   if(scope!=='all'&&o.status!==scope)return false;
   return fold([o.number,o.merchant,o.point,o.driverName,...o.items.map(i=>i.name)].join(' ')).includes(fold(search.trim()));
 });
 rows.sort((a,b)=>courier?Number(inTrip(b))-Number(inTrip(a)):(tab==='history'?b.created-a.created:a.created-b.created));
 $('opResults').innerHTML=rows.map(card).join('')||`<div class="op-none">${icon(roles[role][1],38)}<h2>${scope!=='all'||search?'Sin coincidencias':tab==='history'?'Sin pedidos finalizados':courier?'Sin entregas disponibles':'Sin pedidos en curso'}</h2><p>${scope!=='all'||search?'Prueba con otra búsqueda o estado.':courier?'Las entregas aparecen cuando el proveedor marca el pedido como listo.':business?'Crea una prueba para este negocio desde la tienda.':'Los pedidos de '+h(model.city.name)+' aparecerán aquí.'}</p>${route('cliente','Ir a la tienda',business?{negocio:shop}:{})}</div>`;
}
function reviewTab(){
 const {comments,pending,stats}=model.feedback;
 const name=id=>model.shops.find(s=>s.id===id)?.name||'Comercio';
 const summary=Object.entries(stats).map(([id,r])=>`<section class="op-card"><small>${courier?'Mi reparto':h(name(id))}</small>
 <h2 class="trustScore">★ ${r.score.toFixed(1).replace('.',',')} de 5</h2><p>${quantity(r.votes,'entrega calificada','entregas calificadas')}</p></section>`).join('');
 const review=(r,checking)=>`<section class="op-card"><small>${h(name(r.shop))}</small><h3 class="trustScore">★ ${r.stars} de 5</h3>
 <p class="op-opinion">${h(r.body)}</p>
 ${admin?`<div class="op-controls">${checking?`<button class="op-primary" data-id="${h(r.ref)}" data-op="publish">Publicar texto</button>`:''}
 <form data-form="hide" data-id="${h(r.ref)}"><select name="reason" required aria-label="Motivo de moderación"><option value="">Motivo</option><option value="privacy">Datos personales</option><option value="abuse">Acoso o maltrato</option><option value="spam">Publicidad</option></select>
 <button class="op-sub">Ocultar texto</button></form></div>`:''}</section>`;
 return `<div class="op-reviews"><h2>${courier?'Tu calificación':'Reseñas de comercios'}</h2>
 <p>Solo cuentan las entregas completadas en este piloto. ${courier?'Tu promedio es privado.':'Las estrellas se conservan si se oculta un comentario.'}</p>
 ${summary?`<div class="op-cards">${summary}</div>`:'<div class="op-card">Sin calificaciones todavía. Al completar un pedido, el cliente puede calificar el comercio y el reparto.</div>'}
 ${admin?`<h3>Por revisar · ${pending.length}</h3><div class="op-cards">${pending.map(r=>review(r,true)).join('')||'<p>No hay comentarios pendientes.</p>'}</div>`:''}
 ${!courier&&comments.length?`<h3>Últimas reseñas publicadas</h3><div class="op-cards">${comments.map(r=>review(r,false)).join('')}</div>`:''}</div>`;
}
function render(){
 const tabs=business?[['active','Pedidos'],['menu','Catálogo'],['history','Historial']]:courier?[['active','Repartos'],['wallet','Ganancias'],['history','Historial']]:[['active','Pedidos'],['shops','Negocios'],['fleet','Repartidores'],['history','Historial']];
 const n=model.feedback.pending.length;
 tabs.push(['reviews',courier?'Mi calificación':'Reseñas'+(n?' ('+n+')':'')]);
 const table=['active','history'].includes(tab);
 const filter=tab==='history'?['delivered','cancelled']:Object.keys(labels).filter(s=>!['cancelled','delivered'].includes(s)&&(!courier||!['created','preparing'].includes(s)));
 $('workspace').innerHTML=profile()+`<main class="wrap op-main">${heading()}
 <div class="op-tools"><div class="op-tabs">${tabs.map(([id,title])=>`<button data-op="tab" data-id="${id}" aria-pressed="${tab===id}">${title}</button>`).join('')}</div>
 ${table?`<div class="op-filter"><label>${icon('search',17)}<input id="term" type="search" aria-label="Buscar pedido" value="${h(search)}" placeholder="Pedido, negocio o zona"></label>
 <select id="state" aria-label="Estado del pedido">${opt('all','Todos los estados',scope)}${filter.map(s=>opt(s,labels[s],scope)).join('')}</select></div>`:''}</div>
 ${table?'<div class="op-cards" id="opResults"></div>':({menu,shops:merchants,fleet:staff,wallet:transactions,reviews:reviewTab})[tab]()}
 <div class="op-foot"><a class="op-route" href="/piloto/directorio.html?ciudad=${city}">Directorio de ${h(model.city.name)} ↗</a>${icon('badge-check',16)} Prueba privada · Datos ficticios · Sin cobros · COP · Hora de Colombia <span id="sync" role="status"></span></div>
 ${model.orders.length>=250?'<small>Se muestran hasta 250 pedidos, con prioridad a los activos.</small>':''}</main>`;
 if(table)filterOrders();
 dirty=false;
}
function exportFile(){
 const rows=[['Ciudad','Pedidos','En curso','Entregados','Cancelados','Total entregado COP'],...model.totals.map(t=>[t.name,t.total,t.active,t.done,t.cancelled,t.volume])];
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 a.download='LUPIN-resumen-regional.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
const editing=()=>dirty||root.querySelector('details[open]')||['INPUT','SELECT'].includes(document.activeElement?.tagName);
async function refresh(auto=false){
 if(auto&&(waiting||editing()||document.hidden))return;
 const request=++serial;
 try{
   const next=await api('board');
   if(request!==serial||(auto&&editing()))return;
   if(!auto||JSON.stringify(next)!==JSON.stringify(model)){
     model=next;shop=next.shop;
     if(business){
       const url=new URL(location.href);url.searchParams.set('negocio',shop);
       try{history.replaceState(history.state,'',url)}catch{}
     }
     render();
   }
   $('sync').textContent='Al día · '+new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'America/Bogota'});
 }catch(e){
   if(request!==serial)return;
   if(!model&&e.message==='Solo disponible en la prueba privada.'){location.replace(link('cliente',city));return}
   if(!model)$('workspace').innerHTML=`<div class="op-none"><h2>No pudimos abrir este perfil</h2><p>${h(e.message)}</p>${route(role,'Reintentar')}</div>`;
   else $('sync').textContent='Sin actualizar. Revisa la conexión.';
   if(!auto)notify(e.message);
 }
}
async function apply(action,fields,message){
 if(waiting)return;
 waiting=true;serial++;root.setAttribute('aria-busy','true');
 try{
   await api(action,fields);await refresh();notify(message);
 }catch(e){notify(e.message);if(action==='move'&&fields.to!=='delivered')await refresh()}
 finally{waiting=false;root.removeAttribute('aria-busy')}
}
function move(el,to,extra={}){
 const number=el.closest('[data-number]').dataset.number;
 const order=model.orders.find(o=>o.number===number);
 return apply('move',{number,to,from:order.status,...extra},number+' · '+labels[to]);
}
export async function start(initial,params){
 city=initial;
 try{localStorage.setItem('lupin-demo-region',JSON.stringify(city))}catch{}
 shop=business?params.get('negocio')||undefined:undefined;
 driver=courier?params.get('conductor')||city+'-1':undefined;tab='active';
 root.innerHTML=switcher(city)+'<div class="ops" id="workspace">Cargando el panel…</div><div id="toast" hidden role="status"></div>';
 root.addEventListener('click',e=>{
   const el=e.target.closest('[data-op]');if(!el||waiting)return;
   const {op,id,to}=el.dataset;
   if(op==='tab'){tab=id;search='';scope='all';render()}
   if(op==='refresh')refresh();
   if(op==='export')exportFile();
   if(op==='shop')apply('setShop',{shop:id,open:!model.shops.find(s=>s.id===id).open},'Estado del negocio actualizado.');
   if(op==='online')apply('online',{online:!rider().online},'Disponibilidad actualizada.');
   if(op==='publish')apply('moderate',{ref:id,decision:'published'},'Comentario publicado.');
   if(op==='move')move(el,to);
 });
 root.addEventListener('input',e=>{
   if(e.target.id==='term'){search=e.target.value;filterOrders()}
   if(e.target.closest('form'))dirty=true;
 });
 root.addEventListener('change',e=>{
   const el=e.target;
   if(el.id==='region')location.href=link(role,el.value);
   if(el.id==='person')location.href=link(role,city,business?{negocio:el.value}:{conductor:el.value});
   if(el.id==='state'){scope=el.value;filterOrders()}
 });
 root.addEventListener('submit',e=>{
   e.preventDefault();if(waiting)return;
   const form=e.target,fields=Object.fromEntries(new FormData(form));
   const {form:type,id}=form.dataset;
   if(type==='product')apply('setProduct',{item:id,price:Number(fields.price),available:fields.available==='on'},'Catálogo actualizado.');
   if(type==='deliver')move(form,'delivered',fields);
   if(type==='assign')move(form,'assigned',fields);
   if(type==='hide')apply('moderate',{ref:id,decision:'hidden',reason:fields.reason},'Texto oculto. Se conservan las estrellas.');
   if(type==='cancel')move(form,'cancelled',fields);
 });
 await refresh();
 setInterval(()=>refresh(true),9000);
 window.addEventListener('focus',()=>refresh(true));
 document.addEventListener('visibilitychange',()=>refresh(true));
}
