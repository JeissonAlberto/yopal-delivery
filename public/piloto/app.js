import {switcher,link} from './boot.js';
const root=document.getElementById('lupin');
const $=id=>document.getElementById(id);
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(id,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><use href="/piloto/icons.svg#${id}"></use></svg>`;
const money=n=>'$'+new Intl.NumberFormat('es-CO').format(n);
const clean=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const storageKey=key=>'lupin-demo-'+(city==='yopal'?'':city+'-')+key;
const load=(key,d)=>{try{return JSON.parse(localStorage.getItem(storageKey(key)))??d}catch{return d}};
const save=(key,v)=>{try{localStorage.setItem(storageKey(key),JSON.stringify(v))}catch{}};
const cityIds=['yopal','saravena','arauca','puerto-carreno'];
const initial=new URLSearchParams(location.search).get('ciudad');
let city='yopal',data,zone,cart,favorites,historyIds;
let startingShop=new URLSearchParams(location.search).get('negocio');
let startingZone=new URLSearchParams(location.search).get('zona');
const startingCity=cityIds.includes(initial)?initial:load('region','yopal');
const place=()=>data.city.name;
const slug=p=>p.id.slice(p.id.indexOf('prd-mch-'));
const destination=()=>point()+' · '+place();
let category='Todo', query='', budget=0, sort='main', onlyFav=false, shop='', busy=false;
let draftId, activeView='', lastFocus, current, toastTimer, detail, order;
const categories={'Todo':'layout-grid','Llanera':'beef','Hamburguesas':'hamburger','Pollo':'drumstick','Café y pan':'coffee','Mercado':'shopping-basket','Tecnología':'smartphone','Hogar':'drill','Mascotas':'paw-print','Motos':'motorbike'};
const priority=['03-1','01-1','04-3','02-1','09-1','03-2','01-2','04-1','03-3','09-2','10-2','02-2'].map(id=>'prd-mch-'+id);
const statuses={created:'Pedido recibido',preparing:'En preparación',ready_for_pickup:'Listo para recoger',on_the_way:'En camino',delivered:'Entregado',cancelled:'Cancelado',assigned:'Repartidor asignado'};
const find=id=>data.products.find(p=>p.id===id);
const point=()=>data.zones.find(z=>z.id===zone).name;
const rate=p=>p.rates[zone];
const price=p=>p.price+rate(p).fee+data.service;
const unit=line=>find(line.id).price+line.choices.reduce((n,c,i)=>n+find(line.id).options[i].choices[c].price,0);
const subtotal=()=>cart.reduce((n,line)=>n+unit(line)*line.qty,0);
const total=()=>cart.length?subtotal()+rate(find(cart[0].id)).fee+data.service:0;
const count=()=>cart.reduce((n,line)=>n+line.qty,0);
const selected=line=>line.choices.map((c,i)=>find(line.id).options[i].choices[c].label);
const photo=(p,cl='',loading='lazy')=>`<img class="${cl}" alt="" loading="${loading}" src="${h(p.image)}">`;
const validLine=a=>{let p=find(a?.id);return p&&Number.isInteger(a.qty)&&a.qty>0&&a.qty<=20&&Array.isArray(a.choices)&&a.choices.length===p.options.length&&a.choices.every((c,i)=>Number.isInteger(c)&&p.options[i].choices[c])};
async function api(body,market=city){
  const response=await fetch('/api/piloto?city='+encodeURIComponent(market),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,city:market})}:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error||'La solicitud falló. Intenta otra vez.');
  return result;
}
function notice(message) {
  const el=$('modal').open?$('feedback'):$('toast');
  el.textContent=message; el.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true},4200);
}
function openPanel(title,html,view,back=''){
  const d=$('modal'); activeView=view;
  if (!d.open) {lastFocus=document.activeElement;d.showModal();document.body.classList.add('locked')}
  $('panel').innerHTML=`<div class="panel-head">${back?`<button data-act="${back}" class="back">Volver</button>`:''}<h2 id="title">${h(title)}</h2><button data-act="close" class="round" aria-label="Cerrar">${icon('x')}</button></div>${html}`;
  $('feedback').hidden=true; d.scrollTop=0;
  d.querySelector('[data-act="close"]').focus({preventScroll:true});
}
function closePanel(){if(!busy)$('modal').close()}
function star(p){const on=favorites.includes(p.id);return `<button class="round fav ${on?'saved':''}" data-act="fav" data-id="${p.id}" aria-pressed="${on}" aria-label="Favorito, ${h(p.name)}">${icon('heart',19)}</button>`}
const rating=shop=>data.feedback?.stats?.[shop];
const average=r=>r?'★ '+r.score.toFixed(1).replace('.',',')+' · '+r.votes+(r.votes===1?' voto':' votos'):'Sin calificaciones';
function comments(id){
 const reviews=(data.feedback?.comments||[]).filter(r=>r.shop===id);
 if(!rating(id))return '<small class="trustNone">Este comercio aún no tiene calificaciones de prueba.</small>';
 return `<details class="trustBox"><summary>${average(rating(id))} · Reseñas</summary>
 <small>Solo entregas completadas en esta simulación.</small>
 ${reviews.map(r=>`<blockquote><b>★ ${r.stars} de 5 · Entrega verificada</b><p>${h(r.body)}</p></blockquote>`).join('')||'<p>Aún no hay comentarios publicados.</p>'}</details>`;
}
function feedbackForm(o){
 if(o.status!=='delivered')return '';
 if(o.review){
  const r=o.review;
  const note={published:'Comentario publicado.',hidden:'Comentario oculto. Tus estrellas siguen contando.',pending:'Comentario en revisión. Tus estrellas ya cuentan.',empty:'Se guardaron tus estrellas.',private:'Tu comentario queda en el recibo de prueba.'};
  return `<section class="trustBox"><b>Gracias por tu opinión</b><p>★ ${r.shopScore} comercio &nbsp; · &nbsp; ★ ${r.driverScore} reparto</p><small>${h(note[r.state])}</small></section>`;
 }
 const line=(key,title)=>`<fieldset><legend>${title}</legend><div class="starRow">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="${key}" value="${n}" required aria-label="${n} de 5"><span aria-hidden="true">★</span></label>`).join('')}</div></fieldset>`;
 return `<form id="rateOrder" class="trustBox"><small class="trustBadge">${icon('badge-check',16)} Entrega verificada · Prueba</small>
 <h3>¿Cómo te fue?</h3>${line('shopScore','El comercio')}${line('driverScore','El reparto')}
 <label class="commentField">Comentario sobre el comercio (opcional)
 <textarea name="body" rows="3" maxlength="400" placeholder="¿Qué te gustó? ¿Qué podría mejorar?"></textarea></label>
 <small>Un voto por entrega. Omite datos personales. ${data.operations?'El texto se revisa antes de publicarse.':'El texto se guarda solo en el recibo.'}</small>
 <button type="submit" class="accent wide">Enviar calificación</button></form>`;
}
async function sendReview(form){
 const fields=new FormData(form);
 const saved=await api({action:'review',id:order.id,shopScore:Number(fields.get('shopScore')),driverScore:Number(fields.get('driverScore')),body:fields.get('body').trim().replace(/\s+/gu,' ')});
 track(saved);
 try{const latest=await api();data.feedback=latest.feedback;results()}catch{notice('Calificación guardada. Recarga para actualizar el promedio.')}
}
function render(){
  root.innerHTML=`
  ${data.operations?switcher(city):''}
  <header><div class="wrap top">
    <button class="brand" data-act="reset" aria-label="Lupin Express, inicio"><span class="brand-icon">${icon('store',26)}</span><strong>LUPIN<em>express</em></strong></button>
    <button class="location" data-act="zone">${icon('map-pin',21)}<span><small id="currentCity"></small><strong id="point"></strong></span>${icon('chevron-down',16)}</button>
    <label class="search">${icon('search',21)}<input type="search" id="search" autocomplete="off" placeholder="Busca un producto o negocio" aria-label="Buscar por plato, producto o comercio"></label>
    <button class="my-orders" data-act="orders" aria-label="Mis pedidos">${icon('receipt-text')}<span>Mis pedidos</span></button>
    <button class="bag" data-act="bag" aria-label="Ver bolsa"><span>${icon('shopping-bag')}<b id="bagText">Bolsa</b></span><i id="count">0</i></button>
  </div></header>
  <main class="wrap">
   <div class="pilot">
    <div class="markets" id="markets" role="group" aria-label="Ciudad de entrega"></div>
    ${city==='saravena'&&data.operations?'<a class="op-route" href="/piloto/saravena.html">Iniciar prueba guiada ↗</a>':''}
    <a class="op-route" href="/piloto/directorio.html?ciudad=${city}">Ver negocios reales de ${h(place())} ↗</a>
   </div>
   <small style="margin:0 0 12px">Tienda de prueba · Productos, negocios y tiempos simulados · Sin cobros</small><section class="hero" id="hero">
    <div class="copy">
      <div class="kicker">${icon('wallet',18)} DOMICILIO Y SERVICIO INCLUIDOS</div>
      <h1>Pide a tu gusto<span>y a tu presupuesto.</span></h1>
      <button class="accent" data-act="budget">${icon('sliders-horizontal',18)} Elegir presupuesto</button>
    </div>
    <div id="heroItem"></div>
   </section>
   <nav aria-label="Categorías" id="categories"></nav>
   <div class="results-head">
     <div><h2 id="heading">Para ti</h2><small id="resultCount" aria-live="polite"></small></div>
     <div class="filters"><button id="budget" data-act="budget"></button>
     <button data-act="favorites" id="onlyFav" aria-label="Mis favoritos">${icon('heart',17)}<span>Favoritos</span></button>
     <label class="sort">${icon('arrow-up-down',17)}<select aria-label="Ordenar resultados" id="sort"><option value="main">Destacados</option><option value="low">Menor total</option><option value="fast">Más rápido</option><option value="score">Mejor calificados</option></select></label></div>
   </div>
   <div id="selection"></div><section id="grid" aria-label="Catálogo"></section>
   <footer><a id="compare" href="/piloto/comparar.html?ciudad=${city}">Comparar precios y tiempos</a><span>Precios en COP · Negocios y pedidos de ejemplo</span></footer>
  </main>
  <button id="mobileBag" class="bag" data-act="bag" hidden></button>
  <div id="toast" role="status" hidden></div><dialog id="modal" aria-labelledby="title"><div id="panel"></div><div id="feedback" role="alert" hidden></div></dialog>`;
  $('search').value=query;
  $('sort').value=sort;
  $('modal').addEventListener('close',()=>{document.body.classList.remove('locked');activeView='';lastFocus?.focus({preventScroll:true});sync()});
  $('modal').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  $('modal').addEventListener('click',e=>{if(e.target===$('modal')&&e.clientX<$('modal').getBoundingClientRect().left)closePanel()});
  $('search').oninput=e=>{query=e.target.value;results()};
  $('sort').onchange=e=>{sort=e.target.value;results()};
  results();badge();
}
function results(){
  $('point').textContent=point();
  $('compare').href='/piloto/comparar.html?ciudad='+city+'&zona='+encodeURIComponent(zone);
  $('currentCity').textContent=city==='arauca'?'Arauca · Capital':place()+' · '+data.city.department;
  $('markets').innerHTML=data.cities.map(c=>`<button type="button" data-act="city" data-id="${c.id}" aria-pressed="${c.id===city}">${c.id===city?icon('map-pin',16):''}${h(c.name)}</button>`).join('');
  const hero=data.products.find(p=>slug(p)==='prd-mch-03-1')||data.products[0];
  $('hero').hidden=!hero||!!(query||budget||shop||onlyFav||category!=='Todo');
  if(hero&&!$('hero').hidden) $('heroItem').innerHTML=`${photo(hero,'heroPic','eager')}<button class="productTag" data-act="item" data-id="${hero.id}"><span>${h(slug(hero)==='prd-mch-03-1'&&city==='yopal'?'Burger La Centauro':hero.name)}<b>${money(price(hero))} en total</b></span>${icon('plus',20)}</button>`;
  const prev=$('categories').scrollLeft;
  $('categories').innerHTML=Object.entries(categories).filter(([c])=>c==='Todo'||data.products.some(p=>p.category===c)).map(([c,i])=>`<button data-act="category" data-id="${c}" aria-pressed="${category===c}">${icon(i,19)}${c}</button>`).join('');
  $('categories').scrollLeft=prev;
  $('budget').innerHTML=icon('wallet',18)+(budget?money(budget):'Presupuesto');
  $('budget').setAttribute('aria-pressed',String(!!budget));$('onlyFav').setAttribute('aria-pressed',String(onlyFav));
  const filtered=data.products.filter(p=> (!shop||shop===p.shop) && (category==='Todo'||p.category===category)&&(!onlyFav||favorites.includes(p.id))&&(!budget||price(p)<=budget)&&clean(query).split(/\s+/).every(t=>clean([p.name,p.merchant,p.description,p.category].join(' ')).includes(t)));
  const rank=p=>priority.includes(slug(p))?priority.indexOf(slug(p)):100;
  filtered.sort((a,b)=>sort==='score'?((rating(b.shop)?.score||0)-(rating(a.shop)?.score||0)||(rating(b.shop)?.votes||0)-(rating(a.shop)?.votes||0)||price(a)-price(b)):sort==='fast'?rate(a).minutes-rate(b).minutes:sort==='low'?price(a)-price(b):rank(a)-rank(b));
  $('heading').textContent=shop?data.products.find(p=>p.shop===shop)?.merchant:query?'Resultados':onlyFav?'Tus favoritos':category!=='Todo'?category:budget?'Dentro de tu presupuesto':'Para ti en '+place();
  $('resultCount').textContent=`${filtered.length} ${filtered.length===1?'producto':'productos'} · Total por unidad con envío y servicio`;
  $('selection').innerHTML=(shop||query||onlyFav||category!=='Todo'||budget)?`<button data-act="reset" class="link">${icon('x',15)} Quitar filtros</button>`:'';
  if(!data.products.length){
    $('grid').innerHTML='<div class="empty"><h3>Sin productos disponibles</h3><p>Vuelve cuando abra un negocio o prueba otra ciudad.</p></div>';
    return;
  }
  $('grid').innerHTML=filtered.map((p,i)=>`<article>
    <button data-act="item" data-id="${p.id}" class="product">
      <div class="cover">${photo(p,'',i<4?'eager':'lazy')}<span>${icon('clock-3',15)} ${rate(p).minutes} min</span></div>
      <div class="info"><small>${h(p.merchant)}</small>${rating(p.shop)?`<small class="trustScore">${average(rating(p.shop))}</small>`:''}<h3>${h(p.name)}</h3>
      <div class="amount"><div><strong>${money(price(p))}</strong><small>Incluye envío y servicio</small></div><span>${icon('plus',22)}</span></div></div>
    </button>${star(p)}</article>`).join('')||`<div class="empty">${icon('search',34)}<h3>${onlyFav&&!favorites.length?'Todavía no tienes favoritos':'No encontramos coincidencias'}</h3><p>${onlyFav&&!favorites.length?'Usa el corazón para guardar un producto.':'Prueba otra búsqueda o cambia tu presupuesto.'}</p><button class="dark" data-act="reset">Ver todo</button></div>`;
}
function reset(){
  category='Todo'; shop='';query='';budget=0;onlyFav=false;sort='main';$('sort').value=sort;$('search').value='';results();
}
function badge(){
  $('count').textContent=count();$('bagText').textContent=count()?money(total()):'Bolsa';
  $('mobileBag').hidden=!count();
  $('mobileBag').innerHTML=`<span>${icon('shopping-bag')} Ver bolsa (${count()})</span>${money(total())}`;
}
function changed(){
  draftId=null;save('attempt',null);save('cart',cart);badge();
}
function chooseZone(){
  const p=cart.length?find(cart[0].id):null;
  const rows=data.zones.map(z=>{
    const r=p?.rates[z.id];
    const amounts=data.products.map(x=>x.rates[z.id].fee);
    const label=r?money(subtotal()+data.service+r.fee)+' total · '+r.minutes+' min':amounts.length?'Envío desde '+money(Math.min(...amounts)):'Sin oferta de prueba';
    return `<button data-act="point" class="row area" aria-pressed="${z.id===zone}" data-id="${z.id}">${icon('map-pin',18)}<span><b>${h(z.name)}</b><small>${label}</small></span>${zone===z.id?icon('check'):''}</button>`;
  }).join('');
  openPanel('Entrega en '+place(),`<p>${p?'Compara el total de tu bolsa por zona.':'Elige un punto de referencia para calcular el envío.'}</p><div class="rows">${rows}</div><p>${city==='arauca'?'Arauca capital':h(place())+' · '+h(data.city.department)}. Valores de ejemplo para entregas en la misma ciudad.</p><button class="link" data-act="city-picker">${icon('map',18)} Cambiar ciudad</button>`,'zone',returnToBag?'bag':'');
}
function chooseCity(){
  openPanel('Cambiar ciudad',`<p>Tu bolsa, tus favoritos y tus pedidos se conservan por separado en cada ciudad.</p><div class="rows">${data.cities.map(c=>`<button data-act="city" class="row area" data-id="${c.id}">${icon('map-pinned',18)}<span><b>${h(c.name)}</b><small>${h(c.department)}</small></span>${c.id===city?icon('check'):''}</button>`).join('')}</div>`,'cities','zone');
}
function chooseBudget(){
  openPanel('Tu presupuesto',`<p>¿Cuánto quieres gastar en total? Filtramos por el precio de una unidad con envío y servicio a ${h(destination())}.</p>
  <form id="budgetForm"><div class="suggest">${[20000,30000,40000,50000].map(v=>`<button type="button" data-act="amount" data-id="${v}">${money(v)}</button>`).join('')}</div>
  <label class="field">Máximo por pedido (COP)<input type="number" inputmode="numeric" min="1" max="99999999" id="limit" required placeholder="Ej. 30000" value="${budget||''}"></label>
  <button type="submit" class="dark wide">Mostrar opciones</button></form><button class="link centered" data-act="amount" data-id="0">Sin límite de precio</button>`,'budget');
}
function stepper(qty,key=''){
 return `<span class="step"><button data-act="less" data-id="${key}" aria-label="Quitar una unidad">${icon(qty===1&&key!==''?'trash-2':'minus',17)}</button><b>${qty}</b><button data-act="more" data-id="${key}" aria-label="Agregar una unidad">${icon('plus',17)}</button></span>`;
}
function breakdown(sub,fee,service,amount){
  return `<div class="breakdown"><div>Productos <b>${money(sub)}</b></div><div>Domicilio <b>${money(fee)}</b></div><div>Servicio <b>${money(service)}</b></div><div>Total <strong>${money(amount)}</strong></div></div>${budget&&amount>budget?`<p class="over">Superas tu presupuesto por ${money(amount-budget)}.</p>`:''}`;
}
function item(id) {
  current=find(id);detail={id,qty:1,choices:current.options.map(()=>0)};
  const p=current;
  openPanel('Detalle del producto',`<div class="detail">${photo(p,'detailPic','eager')}${star(p)}</div>
    <button class="link" data-act="shop" data-id="${p.shop}">${icon('store',18)} ${h(p.merchant)} ${icon('chevron-right',15)}</button>
    <h2>${h(p.name)}</h2><p>${h(p.description)}</p><div id="itemComments">${comments(p.shop)}</div>
    <div class="eta">${icon('clock-3',18)} ${rate(p).minutes} min aprox. · ${h(destination())}</div>
    ${p.options.map((o,i)=>`<label class="field">${h(o.name)}<select data-option="${i}">${o.choices.map((c,j)=>`<option value="${j}">${h(c.label)}</option>`).join('')}</select></label>`).join('')}
    <div class="row qty"><b>Cantidad</b><span id="detailQty"></span></div><div id="preview"></div>
    <button class="accent wide" data-act="add">Agregar a la bolsa</button>`,'item');
  preview();
  syncItem(p);
}
async function syncItem(p){
 if(!data.operations)return;
 const region=city;
 try{
  const latest=await api();
  const host=$('itemComments');
  if(!host||activeView!=='item'||current!==p||region!==city)return;
  if(JSON.stringify(data.feedback)===JSON.stringify(latest.feedback))return;
  const opened=host.querySelector('details[open]');
  data.feedback=latest.feedback;
  host.innerHTML=comments(p.shop);
  const details=host.querySelector('details');
  if(details&&opened)details.open=true;
  results();
 }catch{/* Leave the last known summary while offline. */}
}
function preview(){
  $('detailQty').innerHTML=stepper(detail.qty);
  let sub=detail.qty*unit(detail);
  if(cart.length&&find(cart[0].id).shop===current.shop)sub+=subtotal();
  $('preview').innerHTML=(cart.length&&find(cart[0].id).shop===current.shop?'<p>Incluye lo que tienes en tu bolsa.</p>':'')+breakdown(sub,rate(current).fee,data.service,sub+rate(current).fee+data.service);
}
function add(replace=false){
 if(cart.length&&!replace&&find(cart[0].id).shop!==current.shop) {
   openPanel('Cambiar de negocio',`<p>Tu bolsa contiene productos de ${h(find(cart[0].id).merchant)}. Cada pedido sale de un solo negocio.</p><button class="accent wide" data-act="replace">Reemplazar la bolsa</button><button class="link centered" data-act="bag">Conservar mi bolsa</button>`,'replace');return;
 }
 if(replace)cart=[];
 const existing=cart.find(l=>l.id===detail.id&&String(l.choices)===String(detail.choices));
 if(count()+detail.qty>30||(existing?.qty||0)+detail.qty>20) return notice('Máximo 20 por línea y 30 por pedido.');
 if(existing)existing.qty+=detail.qty;else cart.push(detail);
 changed();bag();
}
function bag(){
 if(!cart.length)return openPanel('Tu bolsa',`<div class="empty">${icon('shopping-bag',36)}<h3>Tu bolsa está vacía</h3><button class="dark" data-act="close">Explorar productos</button></div>`,'bag');
 const p=find(cart[0].id);
 openPanel('Tu bolsa',`<h3>${h(p.merchant)}</h3><button data-act="zone" class="link">${icon('map-pin',17)} ${h(destination())} · ${rate(p).minutes} min aprox. ${icon('chevron-down',16)}</button>
 ${cart.map((l,i)=>`<div class="line">${photo(find(l.id))}<div><strong>${h(find(l.id).name)}</strong><small>${h(selected(l).join(' · '))}</small><div class="row">${stepper(l.qty,i)} <b>${money(unit(l)*l.qty)}</b></div></div></div>`).join('')}
 <button class="link" data-act="shop" data-id="${p.shop}">${icon('plus',16)} Más de este negocio</button>
 ${breakdown(subtotal(),rate(p).fee,data.service,total())}
 <button data-act="checkout" class="accent wide">Revisar pedido</button>`,'bag');
}

function receipt(o){
  return `<div class="summary"><b>${h(o.merchant)}</b>
  <p>${icon('map-pin',17)} ${h(o.point)} · ${h(o.cityName||'Yopal')} · ${o.minutes} min estimados</p>
  ${o.items.map(l=>`<div class="row"><span>${l.qty} × ${h(l.name)}<small>${h(l.labels.join(' · '))}</small></span><b>${money(l.unit*l.qty)}</b></div>`).join('')}</div>
  ${breakdown(o.subtotal,o.fee,o.service,o.total)}`;
}
async function checkout(){
 const o=await api({action:'quote',items:cart,zone});
 if(o.total!==total())throw Error('Los precios cambiaron. Actualiza la página para ver el total vigente.');
 openPanel('Revisa tu pedido',`${receipt(o)}${data.operations?'<label class="field">Referencia ficticia para la entrega (opcional)<input maxlength="100" id="reference" autocomplete="off" placeholder="Ej. Portón azul · Sin datos personales"></label>':''}<p class="infoBox">Pago al recibir · Simulación. No se enviará a ningún comercio ni se cobrará dinero.</p><button class="accent wide" data-act="create">Confirmar prueba · ${money(o.total)}</button>`,'checkout','bag');
}
async function create(){
  if(!draftId){
    draftId=crypto.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
      const n=crypto.getRandomValues(new Uint8Array(1))[0]&15;
      return (c==='x'?n:(n&3)|8).toString(16);
    });save('attempt',draftId);
  }
  const o=await api({action:'create',items:cart,zone,total:total(),id:draftId,note:$('reference')?.value||''});
  historyIds=[o.id,...historyIds.filter(id=>id!==o.id)].slice(0,25);
  save('orders',historyIds);
  cart=[];changed();track(o);
}
async function orders(){
 const entries=await Promise.all(historyIds.map(id=>api({action:'read',id}).catch(()=>null)));
 openPanel('Mis pedidos',entries.length?`<p>Pruebas en ${h(place())} guardadas en este dispositivo</p>${entries.map(o=>o?`<button class="row order" data-act="track" data-id="${o.id}"><span><small>${o.number} · ${new Date(o.created).toLocaleDateString('es-CO')}</small><b>${h(o.merchant)}</b><small>${statuses[o.status]} · ${money(o.total)}${o.status==='delivered'?(o.review?' · ★ '+o.review.shopScore:' · Calificar'):''}</small></span>${icon('chevron-right')}</button>`:'<p>No se pudo recuperar una prueba.</p>').join('')}`:`<div class="empty">${icon('receipt-text',34)}<h3>Aquí verás tus pedidos</h3><p>Confirma una prueba para seguir su entrega.</p><button class="dark" data-act="close">Ver catálogo</button></div>`,'orders')
}
function follow(o){
 const steps=['created','preparing','ready_for_pickup','assigned','on_the_way','delivered'];
 const position=steps.indexOf(o.status),done=position<0||position===5;
 const next=position<2?'proveedor':'repartidor';
 const url=link(next,city,next==='proveedor'?{negocio:o.shop}:o.driver?{conductor:o.driver}:{});
 const action=next==='proveedor'?'Abrir proveedor':'Abrir repartidor';
 openPanel(o.number,`<h2 aria-live="polite">${statuses[o.status]}</h2><p>${h(o.merchant)} · ${h(o.point)} · ${h(o.cityName||'Yopal')}</p>
 ${o.note?`<p>Referencia · ${h(o.note)}</p>`:''}
 ${o.driverName&&o.status!=='cancelled'?`<p>Repartidor · ${h(o.driverName)}</p>`:''}
 ${o.reason?`<p>Motivo · ${h(o.reason)}</p>`:''}
 ${position>=0?`<ol class="progress">${steps.map((s,i)=>`<li class="${i<=position?'complete':''}">${icon(['receipt-text','chef-hat','package','motorbike','bike','circle-check'][i],19)}${statuses[s]}</li>`).join('')}</ol>`:''}
 ${feedbackForm(o)}
 ${done?'<button class="dark wide" data-act="repeat">Volver a pedir</button>':`<div class="pin">PIN de entrega <strong>${h(o.pin)}</strong></div>
 <div class="op-next"><p>Comparte el PIN con el repartidor al recibir. Para simular el siguiente paso, abre otro perfil en una pestaña nueva.</p>
 <a class="op-route" href="${h(url)}" target="_blank" rel="noopener">${action} ${icon('chevron-right',16)}</a>
 <button class="link" data-act="track" data-id="${o.id}">Actualizar estado</button></div>`}
 ${position===0?'<button class="link centered" data-act="cancel">Cancelar prueba</button>':''}
 <details><summary>Resumen · ${money(o.total)}</summary>${receipt(o)}</details><button class="link centered" data-act="orders">Mis pedidos</button>`,'track');
}
let updating=false;
async function sync(){
 if(!data?.operations||document.hidden||busy||updating)return;
 updating=true;
 const region=city,previous=order;
 try{
  if(activeView==='item'&&current){await syncItem(current);}
  else if(activeView==='track'&&order&&(!['delivered','cancelled'].includes(order.status)||order.review?.state==='pending')){
   const result=await api({action:'read',id:order.id});
   if(!busy&&activeView==='track'&&previous===order&&region===city&&JSON.stringify(order)!==JSON.stringify(result))track(result);
  }else if(!activeView){
   const latest=await api();
   if(region!==city||busy||activeView||(JSON.stringify(data.products)===JSON.stringify(latest.products)&&JSON.stringify(data.feedback)===JSON.stringify(latest.feedback)))return;
   const before=total(),n=count();
   data=latest;cart=cart.filter(validLine);
   if(!data.products.some(p=>p.shop===shop))shop='';
   if(!data.products.some(p=>p.category===category))category='Todo';
   if(n!==count()||before!==total()){changed();notice('El negocio actualizó el catálogo. Revisa tu bolsa.')}
   results();
  }
 }catch{if(!busy&&activeView==='track')notice('Sin conexión. Volveremos a consultar tu pedido.')}
 finally{updating=false}
}
setInterval(sync,8500);
window.addEventListener('focus',sync);
document.addEventListener('visibilitychange',sync);
function track(o){
 order=o;
 if(data.operations)return follow(o);
 const steps=Object.keys(statuses).slice(0,5);
 const position=steps.indexOf(o.status);
 const labels=['Cocina · Iniciar preparación','Cocina · Marcar listo','Repartidor · Salir a entregar','Repartidor · Verificar PIN'];
 const done=position<0||position===4;
 openPanel(o.number,`<h2>${statuses[o.status]}</h2><p>${h(o.merchant)} · ${h(o.point)} · ${h(o.cityName||'Yopal')}</p>
 ${position>=0?`<ol class="progress">${steps.map((s,i)=>`<li class="${i<=position?'complete':''}">${icon(['receipt-text','chef-hat','package','bike','circle-check'][i],19)}${statuses[s]}</li>`).join('')}</ol>`:''}
 ${feedbackForm(o)}
 ${done?`<button class="dark wide" data-act="repeat">Volver a pedir</button>`:`<div class="pin">PIN de entrega <strong>${o.pin}</strong></div>
 <section class="infoBox"><b>Simulador de entrega</b><p>Avanza como comercio y repartidor. Este pedido se guarda solo como prueba.</p>
 <form id="progressForm">${position===3?'<label class="field">PIN del cliente<input id="verify" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off"></label>':''}
 <button type="submit" class="dark wide">${labels[position]}</button></form></section>`}
 ${position===0?'<button class="link centered" data-act="cancel">Cancelar prueba</button>':''}
 <details><summary>Resumen · ${money(o.total)}</summary>${receipt(o)}</details><button class="link centered" data-act="orders">Mis pedidos</button>`,'track')
}
async function advance(cancel=false){
 const o=await api({action:cancel?'cancel':'advance',id:order.id,from:order.status,pin:$('verify')?.value});
 track(o);
}
function repeat(force=false){
 if(cart.length&&!force){
   openPanel('¿Reemplazar la bolsa?',`<p>Se reemplazarán los artículos de tu bolsa por los del pedido ${order.number}, con los precios de hoy.</p><button class="dark wide" data-act="confirm-repeat">Reemplazar</button><button class="link centered" data-act="bag">Conservar mi bolsa</button>`,'repeat');return;
 }
 if(!order.items.every(validLine))return notice('Un producto ya no está disponible. Elige otro en el catálogo.');
 cart=order.items.map(({id,qty,choices})=>({id,qty,choices}));changed();bag();
}
function limit(n){budget=n; closePanel();results()}
let returnToBag=false;
const actions={
 close:closePanel,reset(){reset();window.scrollTo(0,0)},
 zone(){if(activeView!=='cities')returnToBag=activeView==='bag';chooseZone()},
 'city-picker':chooseCity,city:switchCity,
 point(id){zone=id;save('zone',id);updateAddress();changed();results();if(returnToBag)bag();else closePanel()},
 budget:chooseBudget,amount:id=>limit(Number(id)),
 favorites(){onlyFav=!onlyFav;results()},
 category(id){category=id;shop='';results()},
 fav(id){
   const p=find(id);favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];
   save('stars',favorites);results();
   if(activeView==='item')document.querySelector('.detail .fav').outerHTML=star(p);
   notice(favorites.includes(id)?'Guardado en favoritos':'Eliminado de favoritos')
 },
 shop(id){closePanel();reset();shop=id;results();$('heading').scrollIntoView({block:'start'})},
 item,bag,add:()=>add(),replace:()=>add(true),less:id=>adjust(id,-1),more:id=>adjust(id,1),
 checkout,create,orders,track:async id=>track(await api({action:'read',id})),
 cancel:()=>advance(true),repeat:()=>repeat(),'confirm-repeat':()=>repeat(true)
};
function adjust(id,n){
 if(id===''){detail.qty=Math.min(20,Math.max(1,detail.qty+n));preview();return}
 const l=cart[Number(id)];
 if(n===1&&(count()===30||l.qty===20))return notice('Máximo 20 por línea y 30 por pedido.');
 l.qty+=n;cart=cart.filter(x=>x.qty>0);changed();bag();
}
async function act(fn){
 if(busy)return;
 busy=true;root.setAttribute('aria-busy','true');
 try{await fn()}catch(e){notice(e instanceof TypeError?'Verifica tu conexión y vuelve a intentar.':e.message)}
 finally{busy=false;root.removeAttribute('aria-busy')}
}
root.addEventListener('click',e=>{
 const b=e.target.closest('button[data-act]');
 if(!b||busy)return;
 const name=b.dataset.act;
 if(['close','shop','point','amount','reset'].includes(name)){actions[name](b.dataset.id);return}
 act(()=>actions[name](b.dataset.id));
});
root.addEventListener('change',e=>{
 const i=e.target.dataset.option;
 if(i!==undefined){detail.choices[i]=Number(e.target.value);preview()}
});
root.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='budgetForm')limit(Number($('limit').value));
 if(e.target.id==='progressForm')act(()=>advance());
 if(e.target.id==='rateOrder')act(()=>sendReview(e.target));
});
function updateAddress(){
   const path=new URL(location.href);
   path.searchParams.set('ciudad',city);
   path.searchParams.set('zona',zone);
   path.searchParams.delete('negocio');
   try{history.replaceState(history.state,'',path)}catch{}
}
function applyMarket(newData){
   data=newData;
   city=data.city.id;
   zone=load('zone',data.zones[0].id);
   if(data.zones.some(z=>z.id===startingZone)){
     if(zone!==startingZone) save('attempt',null);
     zone=startingZone;save('zone',zone);
   }
   startingZone=null;
   if(startingShop&&data.products.some(p=>p.shop===startingShop)){shop=startingShop}
   startingShop=null;
   cart=load('cart',[]);favorites=load('stars',[]);historyIds=load('orders',[]);draftId=load('attempt',null);
   if(!data.zones.some(z=>z.id===zone))zone=data.zones[0].id;
   if(!Array.isArray(cart)||!cart.every(validLine)||count()>30||cart.some(l=>find(l.id).shop!==find(cart[0].id).shop)){cart=[];save('cart',[]);draftId=null;save('attempt',null)}
   if(!Array.isArray(favorites))favorites=[];
   if(!Array.isArray(historyIds))historyIds=[];
   updateAddress();
   try{localStorage.setItem('lupin-demo-region',JSON.stringify(city))}catch{}
   order=detail=current=null;activeView='';lastFocus=null;returnToBag=false;
   render();
}
async function switchCity(id) {
  if(!data.cities.some(c=>c.id===id))return;
  if(id===city){chooseZone();return}
  const next=await api(null,id);
  const previous=place(),kept=cart.length>0;
  const returning=activeView==='cities';
  clearTimeout(toastTimer);
  document.body.classList.remove('locked');
  shop='';category='Todo';onlyFav=false;query='';
  applyMarket(next);
  if(returning)chooseZone();
  else {
    window.scrollTo(0,0);
    if(kept)notice('Guardamos tu bolsa de '+previous+'. Puedes volver cuando quieras.');
  }
}
async function boot(){
 try{applyMarket(await api(null,cityIds.includes(startingCity)?startingCity:'yopal'))}
 catch(e){
   root.innerHTML='<div class="empty"><h2>No pudimos cargar el catálogo</h2><button class="dark" id="retry">Intentar de nuevo</button></div>';
   $('retry').onclick=boot;
 }
}
boot();
