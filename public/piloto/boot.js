const params=new URLSearchParams(location.search);
const pathRoles={client:'cliente',merchant:'proveedor',driver:'repartidor',admin:'admin'};
const path=location.pathname.split('/')[1];
const fromUrl=params.get('rol')||pathRoles[path]||'cliente';
const ids=['yopal','saravena','arauca','puerto-carreno'];
export const role=['cliente','proveedor','repartidor','admin'].includes(fromUrl)?fromUrl:'cliente';
export const roles={cliente:['Cliente','shopping-bag'],proveedor:['Proveedor','store'],repartidor:['Repartidor','motorbike'],admin:['Administrador','layout-grid']};
export const link=(r,city,params={})=>'/?'+new URLSearchParams({rol:r,ciudad:city,...params}).toString();
export const icon=(id,size=19)=>`<svg aria-hidden="true" width="${size}" height="${size}"><use href="/piloto/icons.svg#${id}"></use></svg>`;
export const escapeHTML=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
export function switcher(city){
 return `<div class="role-band"><div class="wrap"><div class="role-links" role="navigation" aria-label="Perfiles de la prueba">${Object.entries(roles).map(([id,[name,symbol]])=>`<a href="${escapeHTML(link(id,city))}" ${role===id?'aria-current="page"':''}>${icon(symbol,17)}${name}</a>`).join('')}</div><span>${icon('badge-check',15)} Prueba privada</span></div></div>`;
}
function start(){
 const dl=document.createElement('link');dl.rel='stylesheet';dl.href='/piloto/roles.css';document.head.appendChild(dl);
 document.title='LUPIN Express · '+roles[role][0];
 const page=document.getElementById('lupin');
 let saved;
 try{saved=JSON.parse(localStorage.getItem('lupin-demo-region'))}catch{}
 const target=params.get('ciudad')||saved;
 const city=ids.includes(target)?target:'yopal';
 if(role==='cliente')import('./app.js').catch(()=>page.textContent='No se pudo cargar la tienda. Recarga la página.');
 else import('./panel.js').then(m=>m.start(city,params)).catch(()=>page.textContent='No se pudo abrir el panel. Recarga la página.');
}
start();
