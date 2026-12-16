// Los 15 guiones originales esperan un servidor y una BD compartida en el puerto 3000.
const {mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {spawn}=require('node:child_process');
const dir=mkdtempSync(join(tmpdir(),'lupin-ci-'));
Object.assign(process.env,{DB_FILE:join(dir,'suite.sqlite'),NODE_ENV:'test',BIND_HOST:'127.0.0.1',PILOT_ONLY:'0',PORT:'3000'});
const {ready}=require('../src/server');
const {db}=require('../src/db/database');
ready.then(()=>{
  const child=spawn(process.platform==='win32'?'npm.cmd':'npm',['run','test:scenarios'],{stdio:'inherit',shell:process.platform==='win32'});
  child.on('exit',code=>{
    db.close();
    rmSync(dir,{recursive:true,force:true});
    process.exit(code??1);
  });
});
