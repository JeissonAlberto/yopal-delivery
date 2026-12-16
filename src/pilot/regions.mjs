// Ubicaciones de referencia. Todos los importes y minutos son de prueba.
const markets = [
  {id:'yopal',name:'Yopal',department:'Casanare',prefix:'YPL'},
  {id:'saravena',name:'Saravena',department:'Arauca',prefix:'SRV',
    areas:[['centro','Centro',3500,5],['libertadores','Libertadores',4000,7],['modelo','Modelo',4000,8],['villas','Las Villas',4500,10],['santander','Real Santander',5000,11]],
    merchants:['Parrilla del Sarare','Fogón de la Sabana','Burger del Sarare','Pan y Café del Sarare','Ferretería del Sarare','Mercado del Sarare','Conexión Sarare','Huellas del Sarare','Moto Sarare']},
  {id:'arauca',name:'Arauca',department:'Arauca',prefix:'AUC',
    areas:[['miramar','Miramar',4000,7],['libertadores','Libertadores',4500,8],['cabana','Cabañas del Río',4500,10],['san-luis','San Luis',5000,11],['bosque','El Bosque',5500,12]],
    merchants:['Parrilla de Miramar','El Fogón del Río','Burger del Malecón','Pan y Café del Río','Ferretería Sabana','Mercado Araucano','Conexión Arauca','Huellas del Río','Moto Arauca']},
  {id:'puerto-carreno',name:'Puerto Carreño',department:'Vichada',prefix:'PCR',
    areas:[['centro','Centro',4500,8],['estadio','El Estadio',5000,10],['florida','La Florida',5500,11],['orinoco','Villa Orinoco',6000,13],['teresita','Santa Teresita',6500,15]],
    merchants:['Parrilla del Orinoco','Fogón del Vichada','Burger del Orinoco','Pan y Café del Puerto','Ferretería del Puerto','Mercado del Orinoco','Conexión Vichada','Huellas del Puerto','Moto Vichada']}
];
const shops=['mch-01','mch-02','mch-03','mch-04','mch-08','mch-09','mch-10','mch-11','mch-12'];
const preparation=[20,22,19,10,13,17,12,12,14];
export const cities=markets.map(({id,name,department,prefix})=>({id,name,department,prefix}));
export const cityId=o=>o.city??'yopal';
export function regionalCatalog(base,requested='yopal') {
 const config=markets.find(c=>c.id===requested);
 if(!config) throw Object.assign(new Error('Elige una de las cuatro ciudades del piloto.'),{status:400});
 const city=cities.find(c=>c.id===config.id);
 if(config.id==='yopal')return {...base,cities,city};
 const code=city.prefix.toLowerCase();
 const zones=config.areas.map(([slug,name])=>({id:code+'-'+slug,name}));
 const products=base.products.filter(p=>shops.includes(p.shop)).map(p=>{
   const shopIndex=shops.indexOf(p.shop);
   const rates=Object.fromEntries(config.areas.map(([slug,_,fee,travel],i)=>{
     const correction=shopIndex===2 ? 0 : (shopIndex+i)%3;
     return [code+'-'+slug,{fee:fee+(correction===2?500:0),minutes:preparation[shopIndex]+travel+correction}];
   }));
   return {...p, id:code+'-'+p.id, shop:code+'-'+p.shop, merchant:config.merchants[shopIndex],
     name:p.name.replace('del Río Cravo Sur','con patacón').replace('de Origen Casanareño','de Origen').replace('Básico Casanareño','Básico'),
     description:p.description.replace('guacamole casanareño','guacamole').replace('Café cosechado en las estribaciones de la cordillera oriental de Casanare.','Café de tueste medio preparado al momento y servido en termo.'),
     rates};
 });
 return {city,cities,zones,service:base.service,products};
}
