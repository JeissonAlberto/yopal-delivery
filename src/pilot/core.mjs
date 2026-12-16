// Núcleo del piloto compartido entre Express/SQLite y la vista privada con D1.
// El precio, los adicionales y el estado se validan exclusivamente en el servidor.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const next = {created:'preparing',preparing:'ready_for_pickup',ready_for_pickup:'on_the_way',on_the_way:'delivered'};
function check(condition, message, status=400) {
  if (!condition) throw Object.assign(new Error(message),{status});
}
export function quote(catalog, body) {
  const zone=catalog.zones.find(z=>z.id===body.zone);
  check(zone, 'Elige un destino dentro de la ciudad seleccionada.');
  check(Array.isArray(body.items)&&body.items.length>=1&&body.items.length<=30,'Revisa los productos de tu bolsa.');
  let shop, merchant, fee, minutes, subtotal=0, count=0;
  const items=body.items.map(line=>{
    const p=catalog.products.find(p=>p.id===line?.id);
    check(p,'Un producto se agotó o el negocio cerró. Vuelve al catálogo.',409);
    check(!shop||p.shop===shop,'Tu bolsa debe ser de un solo negocio.');
    shop=p.shop; merchant=p.merchant;
    ({fee,minutes}=p.rates[zone.id]);
    const qty=line.qty;
    count+=qty;
    check(Number.isInteger(qty)&&qty>=1&&qty<=20&&count<=30,'Máximo 20 por línea y 30 artículos por pedido.');
    const choices=line.choices??[];
    check(Array.isArray(choices)&&choices.length===p.options.length,'Revisa las opciones del producto.');
    let unit=p.price;
    const labels=p.options.map((o,i)=>{
      const option=o.choices[choices[i]];
      check(Number.isInteger(choices[i])&&option,'Elige una opción disponible.');
      unit+=option.price;
      return option.label;
    });
    subtotal+=qty*unit;
    return {id:p.id,name:p.name,qty,choices,labels,unit};
  });
  const service=catalog.service;
  return {city:catalog.city.id,cityName:catalog.city.name,department:catalog.city.department,zone:zone.id,point:zone.name,shop,merchant,items,subtotal,fee,service,total:subtotal+fee+service,minutes};
}
export async function runPilot(store,catalog,body) {
  check(body && typeof body==='object','Indica la operación.');
  const {action,id}=body;
  if (action==='quote') return quote(catalog,body);
  check(typeof id==='string'&&uuid.test(id),'Referencia de prueba no válida.');
  if (action==='create') {
    const details=quote(catalog,body);
    check(body.total===details.total,'Cambió el total. Actualiza la página y revisa tu bolsa.',409);
    const pin=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000);
    const note=typeof body.note==='string'?body.note.trim().slice(0,100):'';
    const receipt={...details,note,id,number:catalog.city.prefix+'-'+id.slice(0,8).toUpperCase(),pin,created:Date.now()};
    await store.insert(receipt);
    const saved=await store.read(id);
    check(saved,'El número de prueba ya está en uso. Vuelve a armar la bolsa.',409);
    check((saved.city??'yopal')===catalog.city.id && saved.total===details.total && saved.zone===details.zone && (saved.note||'')===note &&
      JSON.stringify(saved.items)===JSON.stringify(details.items),'Referencia ya utilizada. Revisa tus pedidos.',409);
    return saved;
  }
  const order=await store.read(id);
  check(order && (order.city??'yopal')===catalog.city.id,'Este pedido de prueba ya no está disponible.',404);
  if (action==='read') return order;
  check(action==='advance'||action==='cancel','Acción no disponible.');
  const to=action==='cancel' ? 'cancelled' : next[order.status];
  check(to&&body.from===order.status&&(action!=='cancel'||order.status==='created'),
    'El estado cambió. Vuelve a abrir el pedido.',409);
  if (to==='delivered') check(body.pin===order.pin,'Ese PIN no coincide. Revisa el código del pedido.');
  check(await store.change(id,order.status,to),'El estado cambió. Abre el pedido de nuevo.',409);
  return store.read(id);
}
export function failure(error) {
  const status=[400,404,409].includes(error?.status) ? error.status : 500;
  return {status,error:status===500?'No se pudo procesar la solicitud. Intenta de nuevo.':error.message};
}
