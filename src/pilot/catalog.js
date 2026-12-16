// Subconjunto de los comercios de ejemplo para una compra sin datos personales.
const {calculateDistanceKm, calculateDeliveryFare, estimateDeliveryTimeMinutes, detectYopalZone} = require('../services/geo');
const {PRICING} = require('../config');
const zones = [
  ['centro', 'Parque Santander', 5.3377, -72.3958],
  ['campina', 'La Campiña', 5.3480, -72.4010],
  ['unicentro', 'Unicentro', 5.3475, -72.4045],
  ['sur', 'Llano Lindo', 5.3140, -72.3995],
  ['sirivana', 'Vía Sirivana', 5.3180, -72.3800]
];
const sections = {
  'mch-01':'Llanera', 'mch-02':'Llanera', 'mch-03':'Hamburguesas',
  'mch-04':'Café y pan', 'mch-09':'Mercado', 'mch-10':'Tecnología',
  'mch-08':'Hogar', 'mch-11':'Mascotas', 'mch-12':'Motos'
};
function catalog(db) {
  const products = db.prepare(`
    SELECT p.id, p.name, p.description, p.price, p.options_json, p.image_url,
           m.id AS shop, m.name AS merchant, m.lat, m.lng, m.prep_time_avg
      FROM products p JOIN merchants m ON p.merchant_id=m.id
     WHERE p.is_available=1 AND m.is_open=1 AND p.id LIKE 'prd-mch-%'
     ORDER BY p.id`).all()
     .filter(p=>sections[p.shop] && p.id!=='prd-mch-11-2');
  return {
    zones: zones.map(([id,name])=>({id,name})),
    service: PRICING.SERVICE_FEE,
    products: products.map(({lat,lng,prep_time_avg,options_json,image_url,...p})=>{
      const rates = Object.fromEntries(zones.map(([id,name,y,x])=>{
        const km=calculateDistanceKm(lat,lng,y,x);
        const zone=detectYopalZone(y,x);
        return [id, {fee:calculateDeliveryFare(km,zone), minutes:estimateDeliveryTimeMinutes(prep_time_avg,km)}];
      }));
      const options = JSON.parse(options_json || '[]').map(group=>({
        name:group.name,
        choices:group.choices.filter(label=>!label.includes('Cerveza')).map(label=>{
          const add=label.match(/\(\+\$([\d.]+)\)/);
          return {label, price:add ? Number(add[1].replaceAll('.','')) : 0};
        })
      }));
      return {...p, category:p.id==='prd-mch-03-3'?'Pollo':sections[p.shop], rates, options, image:'/piloto/fotos/'+p.id+'.webp'};
    })
  };
}
module.exports={catalog};
