// One private, owner-operated walkthrough using the same catalog and receipts as the four dashboards.
const $=id=>document.getElementById(id);
const stage=$('stage');
const h=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=x=>'$'+new Intl.NumberFormat('es-CO').format(x);
const icon=id=>`<svg aria-hidden="true"><use href="/piloto/icons.svg#${id}"></use></svg>`;
const option=(id,text,current)=>`<option value="${h(id)}" ${id===current?'selected':''}>${h(text)}</option>`;
const button=(id,name)=>`<button type="button" data-do="${id}" class="btn">${h(name)} ${icon('chevron-right')}</button>`;
const line=(label,value)=>`<div class="line"><span>${h(label)}</span><strong>${h(value)}</strong></div>`;
const tip=text=>`<p class="fact">${icon('badge-check')}${h(text)}</p>`;
const header=(topic,title,desc)=>`<div class="overline">${icon('map-pin')} Saravena · ${h(topic)}</div><h1 tabindex="-1">${h(title)}</h1><p>${h(desc)}</p>`;
const queryKey='lupin-srv-guia-1', historyKey='lupin-demo-saravena-orders', notesKey='lupin-srv-lista-1';
function read(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
function save(k,x){try{localStorage.setItem(k,JSON.stringify(x));return true}catch{return false}}
function error(msg){$('error').hidden=!msg;$('error').textContent=msg;if(msg)$('error').scrollIntoView({block:'nearest'})}
const onDirectory=()=>location.hash==='#comercios';
let busy=false,menu,receipt,amount,request,drivers=[],directory=[],productId='srv-prd-mch-03-1',zone='srv-centro';
const sku=['03','02','09','04','01'];
const eligible=()=>sku.map(n=>menu.products.find(p=>p.id==='srv-prd-mch-'+n+'-1')).filter(Boolean);
async function api(body){
 const response=await fetch('/api/piloto?city=saravena',{method:body?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(15000),
   ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,city:'saravena'})}:{})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(new Error(data.error||'No se pudo guardar el cambio.'),{status:response.status});
 return data;
}
function remember(id){
 const list=read(historyKey,[]);
 save(historyKey,[id,...(Array.isArray(list)?list:[]).filter(x=>x!==id)].slice(0,25));
 save(queryKey,{id});
}
async function loadReceipt(id){
 const o=await api({action:'read',id});
 if(o.city!=='saravena'||o.note!=='Ensayo guiado de Saravena')throw Error('Esta referencia corresponde a otro recorrido.');
 receipt=o;remember(o.id);
 if(o.status==='ready_for_pickup'){
   const admin=await api({action:'board',role:'admin'});
   drivers=admin.fleet.filter(r=>r.online&&!admin.orders.some(t=>t.driver===r.id&&['assigned','on_the_way'].includes(t.status)));
 }
}
async function quote(){
 const p=eligible().find(p=>p.id===productId)||eligible()[0];
 if(!p)throw Error('No hay productos de prueba disponibles. Abre un negocio desde el panel del proveedor.');
 productId=p.id;
 const basket={zone,items:[{id:p.id,qty:1,choices:p.options.map(()=>0)}]};
 const newAmount=await api({action:'quote',...basket});
 amount=newAmount;request={...basket,total:amount.total};
}
async function refresh(){
 menu=await api();
 if(!menu.operations)throw Error('Este recorrido necesita los cuatro perfiles del piloto privado. Abre la tienda para usar el simulador básico.');
 const saved=read(queryKey,null);
 if(saved?.id){
   try{await loadReceipt(saved.id);return}
   catch(e){
     if(e.status!==404)throw e;
     if(saved.draft){productId=saved.draft.items[0].id;zone=saved.draft.zone;}
     save(queryKey,null);
   }
 }
 receipt=null;
 await quote();
}
const states=['created','preparing','ready_for_pickup','assigned','on_the_way','delivered'];
const steps=[['shopping-bag','Compra'],['chef-hat','Cocina'],['motorbike','Reparto'],['badge-check','Entrega'],['star','Opinión']];
function trail(current){
 return `<ol class="steps" aria-label="Avance del pedido">${steps.map(([image,name],i)=>`<li ${i===current?'aria-current="step"':i<current?'class="ok"':''}><i>${icon(i<current?'check':image)}</i>${name}</li>`).join('')}</ol>`;
}
function price(o){
 return line('Producto',money(o.subtotal))+line('Domicilio',money(o.fee))+line('Servicio',money(o.service))+`<div class="line total"><span>Total en COP</span><strong>${money(o.total)}</strong></div>`;
}
function dish(o){
 const item=o.items[0],p=menu.products.find(p=>p.id===item.id);
 const image=p?.image||'/piloto/fotos/'+item.id.replace(/^srv-/,'')+'.webp';
 const settings=receipt?line('Destino',o.point)+line('Referencia',o.number):`<div class="fields"><label>Producto<select id="product">${eligible().map(p=>option(p.id,({'03':'Hamburguesa','02':'Sancocho','01':'Plato mixto','09':'Mercado','04':'Pan de arroz'})[p.id.slice(-4,-2)]||p.name,productId)).join('')}</select></label><label>Zona de entrega<select id="zone">${menu.zones.map(z=>option(z.id,z.name,zone)).join('')}</select></label></div>`;
 return `<article class="sheet"><div class="dish"><img src="${h(image)}" alt="${h(item.name)}"><span class="chip">${icon('clock-3')} ${o.minutes} min estimados</span></div>
 <div class="inside"><div class="tag">${h(o.merchant)} · Simulación</div><h2>${h(item.name)}</h2>${item.labels.length?`<p>${h(item.labels.join(' · '))}</p>`:''}${settings}${receipt?`<details class="details"><summary>Desglose · ${money(o.total)}</summary><div class="group">${price(o)}</div></details>`:''}</div></article>`;
}
const ratings=(name,title)=>`<fieldset><legend>${title}</legend><div class="stars">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="${name}" aria-label="${title}, ${n} de 5" value="${n}" required><span aria-hidden="true">★</span></label>`).join('')}</div></fieldset>`;
function outcome(o){
 const elapsed=Math.max(0,Math.round((o.updated-o.created)/1000));
 const r=o.review;
 const state={published:'Publicado en la prueba',hidden:'Oculto por moderación',empty:'Sin comentario',pending:'En revisión'};
 return `<h2>Prueba completada</h2>${tip('Entrega confirmada con PIN. El pedido ya figura en el historial de la tienda de prueba.')}
 ${line('Comercio','★ '+r.shopScore+' de 5')}${line('Reparto','★ '+r.driverScore+' de 5')}${line('Comentario',state[r.state])}
 ${line('Tiempo de ensayo',Math.floor(elapsed/60)+' min '+elapsed%60+' s')}<p class="hint">El tiempo mide tus pasos en pantalla. El reparto real sigue pendiente de medir.</p>
 <a class="btn" href="#comercios">Elegir comercios para visitar ${icon('chevron-right')}</a>
 <div class="tools"><button data-do="reset">Otro pedido</button><button data-do="exportOrder">Exportar resultado</button></div>`;
}
function renderOrder(){
 const o=receipt||amount;
 $('compare').href='/piloto/comparar.html?'+new URLSearchParams({ciudad:'saravena',zona:o.zone,producto:o.items[0].id.replace(/^srv-/,'')});
 let n=0,role='Comprador',title='Tu primer pedido',desc='Prueba los cuatro perfiles sin cambiar de pestaña. Los comercios y los precios de este pedido son ficticios.';
 let html='';
 if(!receipt){
  html=`<h2>Resumen del pedido</h2>${price(o)}${button('start','Iniciar pedido de prueba')}${tip('Sin cobro ni despacho. Al confirmar, el pedido aparecerá en los paneles de la simulación.')}`;
 }else if(o.status==='created'||o.status==='preparing'){
  const prep=o.status==='preparing';
  n=1;role='Proveedor';title=prep?'Preparando el pedido':'Tienes un pedido';desc='Ahora operas como el comercio. Comprueba el producto y el valor antes de marcarlo como listo.';
  html=`<h2>${h(o.merchant)}</h2>${line('Pedido',o.number)}${line('Unidades',o.items[0].qty)}${line('Valor del producto',money(o.subtotal))}${button('move',prep?'Listo para recoger':'Aceptar y preparar')}`;
 }else if(o.status==='ready_for_pickup'){
  n=2;role='Administrador';title='Asigna el reparto';desc='Elige un repartidor de prueba que esté en línea y libre en Saravena.';
  html=`<h2>Repartidores disponibles</h2>${line('Destino',o.point)}${line('Envío',money(o.fee))}${drivers.length?`<label>Repartidor<select id="driver">${drivers.map(r=>option(r.id,r.name,drivers[0].id)).join('')}</select></label>${button('move','Asignar pedido')}`:'<p>Todos están ocupados o desconectados. Abre el panel de reparto para revisar la disponibilidad.</p><a href="/?rol=repartidor&ciudad=saravena">Ver repartos</a>'}`;
 }else if(o.status==='assigned'){
  n=2;role='Repartidor';title='Recoge el pedido';desc='Verifica el número con el proveedor antes de salir hacia el punto de entrega.';
  html=`<h2>${h(o.driverName)} · Reparto</h2>${line('Recogida',o.merchant)}${line('Referencia',o.number)}${line('Destino',o.point)}${button('move','Confirmar recogida')}`;
 }else if(o.status==='on_the_way'){
  n=3;role='Repartidor';title='Confirma la entrega';desc='Para esta simulación puedes consultar el PIN del comprador y probar qué ocurre al ingresar uno incorrecto.';
  html=`<h2>Entrega en ${h(o.point)}</h2><details class="pin"><summary>Ver PIN del comprador de prueba</summary><strong>${h(o.pin)}</strong></details>
  <form class="group" id="deliver"><label>PIN del comprador<input type="text" name="pin" inputmode="numeric" autocomplete="off" maxlength="4" required pattern="[0-9]{4}" placeholder="4 dígitos"></label>
  <button class="btn">Confirmar entrega ${icon('badge-check')}</button></form><p class="hint">En la aplicación Android, el PIN solo se muestra al comprador mientras la entrega está pendiente.</p>`;
 }else if(o.status==='delivered'&&!o.review){
  n=4;title='¿Cómo te fue?';desc='Califica una sola vez el comercio y el reparto por separado. Tu voto cuenta en la tienda de prueba.';
  html=`<h2>Entrega verificada</h2><form id="review" class="group">${ratings('shopScore','Comercio')}${ratings('driverScore','Reparto')}
  <label>Comentario del comercio (opcional)<textarea name="body" maxlength="400" rows="3" placeholder="¿Qué se puede mejorar?"></textarea></label>
  <p class="hint">Evita datos personales y enlaces. El texto pasará a revisión.</p><button class="btn">Guardar calificación</button></form>`;
 }else if(o.status==='delivered'&&o.review.state==='pending'){
  n=4;role='Administrador';title='Revisa el comentario';desc='Las estrellas se conservan aunque ocultes el texto. Las opiniones críticas también son válidas.';
  html=`<h2>Moderación</h2>${line('Comercio','★ '+o.review.shopScore+' de 5')}<p class="doc">${h(o.review.body)}</p>${button('publish','Publicar en la prueba')}
  <details class="details"><summary>Ocultar comentario</summary><form id="hide" class="group"><label>Motivo<select required name="reason"><option value="">Elige el motivo</option><option value="privacy">Datos personales</option><option value="abuse">Maltrato</option><option value="spam">Publicidad</option></select></label><button>Ocultar texto</button></form></details>`;
 }else if(o.status==='delivered'){
  n=5;title='Pedido entregado y calificado';desc='Ya recorriste la compra, la preparación, el despacho y la entrega. Guarda el resultado o prepara las visitas a negocios de Saravena.';
  html=outcome(o);
 }else{
  title='Pedido cancelado';desc='El pedido quedó en el historial y no se puede calificar.';html=`<h2>Prueba cerrada</h2>${button('reset','Preparar otro pedido')}`;
 }
 if(receipt&&n<5&&o.status!=='cancelled')html+=`<div class="tools"><button class="textLink" data-do="refresh">Actualizar estado</button>${['created','preparing','ready_for_pickup','assigned'].includes(o.status)?'<details><summary>Cancelar prueba</summary><button data-do="cancel">Confirmar cancelación</button></details>':''}</div>`;
 stage.innerHTML=header(role,title,desc)+(o.status==='cancelled'?'':trail(n))+`<div class="layout ${receipt?'running':''}">${dish(o)}<section class="sheet inside receipt">${html}</section></div>`;
}
async function mutate(action,fields={}){
 const o=receipt;
 if(action==='start'){
   const draft=read(queryKey,null);
   const id=draft?.draft&&JSON.stringify(draft.draft)===JSON.stringify(request)?draft.id:crypto.randomUUID();
   if(draft?.id&&draft.id!==id){await refresh();return}
   if(!save(queryKey,{id,draft:request}))throw Error('Permite el almacenamiento local para poder retomar el pedido y evitar duplicados.');
   const order=await api({action:'create',id,...request,note:'Ensayo guiado de Saravena'});
   remember(order.id);receipt=order;return;
 }
 if(action==='reset'){save(queryKey,null);receipt=null;await refresh();return}
 if(action==='refresh'){await refresh();return}
 if(action==='review'){
   receipt=await api({action:'review',id:o.id,shopScore:Number(fields.shopScore),driverScore:Number(fields.driverScore),body:fields.body.trim().replace(/\s+/gu,' ')});return;
 }
 if(action==='publish'||action==='hide'){
  await api({action:'moderate',role:'admin',ref:o.review.ref,decision:action==='publish'?'published':'hidden',reason:fields.reason||''});
 }else{
  const from=o.status,base={action:'move',number:o.number,from};
  if(action==='cancel')await api({...base,role:'admin',to:'cancelled',reason:'Solicitud del cliente'});
  else if(['created','preparing'].includes(from))await api({...base,role:'proveedor',shop:o.shop,to:states[states.indexOf(from)+1]});
  else if(from==='ready_for_pickup')await api({...base,role:'admin',driver:$('driver').value,to:'assigned'});
  else await api({...base,role:'repartidor',driver:o.driver,to:states[states.indexOf(from)+1],pin:fields.pin});
 }
 await loadReceipt(o.id);
}


// Local visit list. No call to the commerce or activation of ordering.
const stages=['Sin revisar','Para visitar','En conversación','Interesado','Descartado'];
let marked=read(notesKey,{}),limit=20,shortlist=false;
if(!marked||typeof marked!=='object'||Array.isArray(marked))marked={};
const state=x=>stages.includes(marked[x.id])?marked[x.id]:stages[0];
const chosen=()=>directory.filter(x=>stages.slice(1,4).includes(state(x)));
const normalized=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
async function fetchDirectory(){
 if(directory.length)return;
 const r=await fetch('/piloto/comercios.json',{signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('No se pudo cargar el directorio.');
 directory=(await r.json()).filter(x=>x.city==='saravena'&&/^[\da-f]+$/.test(x.id)&&x.source.startsWith('https://'));
 const focus=['Comidas rápidas','Restaurantes','Mercados y tiendas','Cafés, pan y postres'];
 const rank=c=>focus.includes(c)?focus.indexOf(c):5;
 directory.sort((a,b)=>rank(a.category)-rank(b.category)||a.name.localeCompare(b.name,'es'));
}
function displayList(){
 const q=normalized($('search').value),cat=$('category').value;
 const picks=chosen();
 const matches=(shortlist?picks:directory).filter(x=>(!cat||cat===x.category)&&normalized(x.name+' '+x.address+' '+x.category).includes(q));
 $('summary').textContent=matches.length+(matches.length===1?' resultado · ':' resultados · ')+picks.length+' en tu lista';
 $('export').disabled=!picks.length;
 $('filter').setAttribute('aria-pressed',String(shortlist));
 $('filter').textContent=shortlist?'Ver todos':'Mi lista ('+picks.length+')';
 $('rows').innerHTML=matches.slice(0,limit).map(x=>`<article class="candidate"><div>
 <span class="tag">${h(x.category)}</span><h3>${h(x.name)}</h3><p>${h(x.address)}</p>
 <a target="_blank" rel="noreferrer noopener" href="${h(x.source)}">Ver fuente ↗</a></div>
 <label>Seguimiento<select aria-label="Seguimiento de ${h(x.name)}" data-visit="${h(x.id)}">${stages.map(s=>option(s,s,state(x))).join('')}</select></label></article>`).join('')||`<p class="inside">${shortlist?'Elige «Ver todos» y marca un comercio para visitar.':'Prueba otra categoría o palabra.'}</p>`;
 $('more').hidden=matches.length<=limit;
}
function renderDirectory(){
 const cats=[...new Set(directory.map(x=>x.category))].sort((a,b)=>a.localeCompare(b,'es'));
 stage.innerHTML=header('Visitas','Comercios de Saravena',directory.length+' fichas públicas en '+cats.length+' categorías. Confirma la información y la autorización con cada comercio antes de vender.')+`
 <section class="details sheet inside"><h3>Prepara tu primera visita</h3>
 <p>Elige un local de comidas rápidas, un restaurante y una tienda. Pregunta por sus productos más pedidos, precios, horarios y tiempo de preparación.</p>
 <div class="tools"><p class="hint">La lista se guarda en este navegador. Marcar un negocio no lo contacta ni activa ventas.</p><button id="export" data-do="exportList">Exportar lista CSV</button></div></section>
 <div class="filters"><label>Buscar<input id="search" type="search" placeholder="Nombre o dirección"></label><label>Categoría<select id="category">${option('','Todas las categorías','')}${cats.map(c=>option(c,c,'')).join('')}</select></label><button id="filter" data-do="filter">Mi lista</button></div>
 <p class="counter" id="summary" aria-live="polite"></p><section class="sheet" id="rows" aria-label="Directorio local"></section>
 <button id="more" data-do="more" class="details">Mostrar más</button>`;
 displayList();
}
function csv(name,rows){
 const cell=v=>'"'+String(v??'').replace(/^\s*[=+\-@\t\r]/,x=>"'"+x).replaceAll('"','""')+'"';
 const file=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function exportOrder(){
 const o=receipt;
 csv('LUPIN_Saravena_'+o.number+'.csv',[
 ['Tipo','Ciudad','Pedido','Zona','Producto','Subtotal COP','Domicilio COP','Servicio COP','Total COP','Estimación simulada en minutos','Duración del ensayo en segundos','Comercio (1 a 5)','Reparto (1 a 5)'],
 ['Simulación sin cobro','Saravena',o.number,o.point,o.items[0].name,o.subtotal,o.fee,o.service,o.total,o.minutes,Math.round((o.updated-o.created)/1000),o.review.shopScore,o.review.driverScore]]);
}
function lock(value){
 busy=value;stage.setAttribute('aria-busy',String(value));
 stage.querySelectorAll('button,select,input,textarea').forEach(el=>{if(value&&!el.disabled){el.dataset.locked='1';el.disabled=true}else if(!value&&el.dataset.locked){el.disabled=false;delete el.dataset.locked}});
}
async function run(fn){
 if(busy)return;
 const directoryView=onDirectory();
 const before=receipt?.status;
 lock(true);error('');
 try{
  await fn();
  if(onDirectory()!==directoryView)return;
  if(directoryView)renderDirectory();
  else renderOrder();
  if(receipt?.status!==before){
    const head=stage.querySelector('h1');head.focus({preventScroll:true});
    head.scrollIntoView({block:'start'});
  }
 }catch(e){
   if(onDirectory()!==directoryView)return;
   const msg=e instanceof TypeError||e.name==='TimeoutError'?'Conexión interrumpida. Actualiza para comprobar el estado antes de repetir.':e.message;
   if(!directoryView&&receipt&&e.status===409){
    try{await loadReceipt(receipt.id);renderOrder()}catch{}
   }
   if(!receipt||directoryView||!stage.querySelector('.receipt')){
     stage.innerHTML=header('Piloto privado','Revisa la conexión','Puedes volver a consultar la prueba sin crear un pedido nuevo.')+`<div class="details"><button data-do="refresh">Volver a cargar</button> <a href="/?ciudad=saravena">Abrir tienda</a></div>`;
   }
   error(msg);
 }finally{
  lock(false);
  if(directoryView!==onDirectory())openPage();
 }
}
function openPage(){
 const directoryView=onDirectory();
 for(const [id,selected] of [['guide',!directoryView],['directory',directoryView]]){
  if(selected)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current');
 }
 if(!busy)run(directoryView?fetchDirectory:refresh);
}
stage.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b||busy)return;
 const action=b.dataset.do;
 if(action==='refresh')return openPage();
 if(action==='exportOrder')return exportOrder();
 if(action==='exportList')return csv('LUPIN_visitas_Saravena.csv',[['Comercio','Categoría','Dirección','Seguimiento','Fuente','Fecha de la ficha'],...chosen().map(x=>[x.name,x.category,x.address,state(x),x.source,x.period])]);
 if(action==='more'){limit+=20;return displayList()}
 if(action==='filter'){shortlist=!shortlist;limit=20;$('search').value='';$('category').value='';return displayList()}
 if(['move','publish','cancel','start','reset'].includes(action))run(()=>mutate(action));
});
stage.addEventListener('submit',e=>{
 e.preventDefault();
 const fields=Object.fromEntries(new FormData(e.target));
 if(['deliver','review','hide'].includes(e.target.id))run(()=>mutate(e.target.id,fields));
});
stage.addEventListener('input',e=>{if(e.target.id==='search'){limit=20;displayList()}});
stage.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='category'){limit=20;displayList();return}
 if(el.dataset.visit){
  const id=el.dataset.visit;
  if(stages.includes(el.value))marked[id]=el.value;
  if(!save(notesKey,marked))error('No se pudo guardar la selección. Expórtala antes de cerrar la página.');
  displayList();stage.querySelector('[data-visit="'+id+'"]')?.focus({preventScroll:true});return;
 }
 if(['product','zone'].includes(el.id)){
  productId=$('product').value;zone=$('zone').value;
  run(quote).then(()=>$(el.id)?.focus({preventScroll:true}));
 }
});
window.addEventListener('hashchange',openPage);
openPage();
