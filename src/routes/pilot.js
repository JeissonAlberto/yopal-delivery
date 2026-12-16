const router = require('express').Router();
const { db } = require('../db/database');
const { catalog } = require('../pilot/catalog');
const { regionalCatalog } = require('../pilot/regions.mjs');
const demoBase = require('../pilot/catalog.json');
function selectCatalog(id='yopal'){
  return regionalCatalog(id==='yopal' ? catalog(db) : demoBase,id);
}
const { failure }=require('../pilot/core.mjs');
const { pilotStore, perform, customerCatalog }=require('../pilot/operations.mjs');
const operations=process.env.NODE_ENV!=='production' && process.env.PILOT_ONLY!=='1';
db.exec(`CREATE TABLE IF NOT EXISTS pilot_orders (
  id TEXT PRIMARY KEY NOT NULL, receipt TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pilot_settings (key TEXT PRIMARY KEY NOT NULL,value TEXT NOT NULL);`);
const store=pilotStore(db);
router.use((req,res,next)=>{res.set('Cache-Control','no-store'); next();});
router.get('/',async(req,res)=>{
  try { res.json(await customerCatalog(store,selectCatalog(req.query.city),operations)); }
  catch(e) {const {status,error}=failure(e); res.status(status).json({error});}
});
router.post('/',async(req,res)=>{
  try {
    if(!req.is('application/json')) return res.status(415).json({error:'Se requiere JSON.'});
    res.json(await perform(store,selectCatalog(req.body?.city),req.body,operations));
  } catch(e) {
    const {status,error}=failure(e);
    res.status(status).json({error});
  }
});
module.exports=router;
