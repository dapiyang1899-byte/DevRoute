'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const {host,ports,reachable,wait}=require('./engine.cjs');
const dir=path.join(process.env.LOCALAPPDATA||__dirname,'DevRoute');
const exe=path.join(process.env.ProgramFiles||'','Clash Verge','verge-mihomo.exe');
const source={pool:path.join(process.env.APPDATA||'','io.github.clash-verge-rev.clash-verge-rev','clash-verge.yaml'),private:path.join(dir,'private.yaml')};
const workers=new Map();
function readNodes(kind,file=source[kind]){
 if(!file||!fs.existsSync(file)||fs.statSync(file).size>4194304)throw Error('No suitable local YAML');
 const code=fs.readFileSync(path.join(__dirname,'extract.py'),'utf8');
 const res=spawnSync('wsl.exe',['-d','Ubuntu-22.04','--','python3','-c',code,kind],{input:fs.readFileSync(file),windowsHide:true,timeout:12000,maxBuffer:4194304});
 if(res.status!==0)throw Error('YAML import rejected');
 return JSON.parse(res.stdout.toString());
}
function importPrivate(file){
 const nodes=readNodes('private',file);
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(source.private,JSON.stringify({proxies:nodes}),{flag:'wx',mode:0o600});
}
async function start(kind){
 if(workers.has(kind))return;
 if(!(kind in source)||!fs.existsSync(exe)||await reachable(ports[kind]))throw Error('Missing core or port busy');
 const nodes=readNodes(kind);
 const names=nodes.map(n=>n.name);
 const cfg={'mixed-port':ports[kind],'allow-lan':false,'bind-address':host,'log-level':'silent','geo-auto-update':false,ipv6:false,mode:'rule',proxies:nodes,
 'proxy-groups':names.length>1?[{name:'Backup',type:'fallback',proxies:names,url:'https://github.com/robots.txt',interval:300,lazy:true,'expected-status':200}]:[],
 rules:['MATCH,'+(names.length>1?'Backup':names[0])]};
 const base=path.join(dir,kind);
 fs.mkdirSync(base,{recursive:true});
 const tmp=path.join(base,'session.json');
 fs.writeFileSync(tmp,JSON.stringify(cfg),{mode:0o600});
 let child;
 try{
  child=spawn(exe,['-d',base,'-f',tmp],{windowsHide:true,stdio:'ignore'});
  workers.set(kind,child);
  const drop=()=>{if(workers.get(kind)===child)workers.delete(kind)};
  child.once('exit',drop);child.once('error',drop);
  for(let i=0;i<50&&workers.has(kind);i++){
   await wait(150);
   if(await reachable(ports[kind]))return;
  }
  child.kill();throw Error('Core startup failed');
 }finally{fs.rmSync(tmp,{force:true})}
}
function stop(){for(const p of workers.values()){try{p.kill()}catch{}}workers.clear()}
module.exports={dir,source,start,stop,workers,readNodes,importPrivate};
