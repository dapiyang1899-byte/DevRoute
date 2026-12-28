'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const crypto=require('node:crypto');
const {host,gateway,ports,wait,probe,decide,relay,reachable}=require('./engine.cjs');
const local=require('./local.cjs');
const {dir}=local;
fs.mkdirSync(dir,{recursive:true});
const file=name=>path.join(dir,name);
function save(name,value){
 const p=file(name),tmp=p+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,p)
}
function read(name){try{return JSON.parse(fs.readFileSync(file(name),'utf8'))}catch{return null}}
function active(){
 const s=read('state.json');
 if(!s||Date.now()-s.at>100000)return null;
 try{process.kill(s.pid,0);return s}catch{return null}
}
const labels={main:'主客户端',verge:'Clash 界面',pool:'独立节点池',private:'自建节点'};
async function serve(){
 let current='main',auto=true,failures=0,results={},next=0,stopping=false,last='',sequence=0;
 const server=relay(()=>local.source[current]&&!local.workers.has(current)?null:ports[current]);
 server.maxConnections=512;
 await new Promise((yes,no)=>{server.once('error',no);server.listen(gateway,host,yes)});
 function shutdown(){
  if(stopping)return;stopping=true;
  try{server.close()}catch{}
  local.stop();
  fs.rmSync(file('state.json'),{force:true});
  fs.rmSync(file('request.json'),{force:true});
  process.exit(0)
 }
 process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);process.on('exit',local.stop);
 process.on('uncaughtException',()=>shutdown());
 process.on('unhandledRejection',()=>shutdown());
 function publish(){
  save('state.json',{at:Date.now(),pid:process.pid,current,auto,failures,results,last,sequence});
 }
 async function ensure(kind){
  if(!['pool','private'].includes(kind))return true;
  if(!fs.existsSync(local.source[kind]))return false;
  try{await local.start(kind);return true}catch{return false}
 }
 async function test(kind){
  if(local.source[kind]&&!local.workers.has(kind))return {open:false,ok:0,ms:[]};
  if(kind==='verge'){
   if(!await reachable(ports.verge))return {open:false,ok:0,ms:[]};
   const verify="try{$s=@(Get-NetTCPConnection -State Listen -LocalPort "+ports.verge+" -ErrorAction Stop); if(!$s.Count){exit 1};foreach($l in $s){if((Get-Process -Id $l.OwningProcess -ErrorAction Stop).Name -notin @('verge-mihomo','verge-mihomo-alpha')){exit 1}};exit 0}catch{exit 1}";
   const valid=await new Promise(resolve=>require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',verify],{windowsHide:true,timeout:8000},e=>resolve(!e)));
   if(!valid)return {open:false,ok:0,ms:[]};
  }
  return probe(ports[kind])
 }
 async function measure(list){await Promise.all(list.map(async k=>results[k]=await test(k)))}
 function move(requested){
  const before=current;
  const action=decide(current,results,failures,auto,requested);
  if(action.rejected)return false;
  current=action.current;failures=action.failures;
  if(current!==before){
   last=new Date().toLocaleString()+' '+before+' -> '+current;
   fs.appendFileSync(file('switches.log'),last+'\n')
  }
  publish();return true
 }
 publish();
 while(!stopping){
  const cmd=read('request.json');
  if(cmd&&cmd.pid===process.pid&&cmd.id!==sequence&&Date.now()-cmd.at<60000){
   sequence=cmd.id;
   let ok=true;
   if(cmd.key==='stop')shutdown();
   else if(cmd.key==='auto'||cmd.key==='hold'){auto=cmd.key==='auto';failures=0}
   else if(cmd.key==='check'){
    await ensure('pool');await ensure('private');await measure(Object.keys(ports));
   }else if(Object.hasOwn(ports,cmd.key)){
    if(await ensure(cmd.key)){await measure([cmd.key]);ok=move(cmd.key)}else ok=false
   }else ok=false;
   publish(); save('reply.json',{id:cmd.id,ok});
  }
  if(Date.now()>=next){
   next=Date.now()+60000;
   await measure([current]);
   if(!results[current].ok&&auto&&failures>=2){
    await ensure('private');await ensure('pool');
    await measure(Object.keys(ports).filter(k=>k!==current));
   }
   move(null);
  }
  await wait(300)
 }
}
function show(){
 const s=active();
 if(!s){console.log('未启动或监测状态过期');return}
 console.log('\n统一入口 127.0.0.1:'+gateway+'   当前 '+labels[s.current]+'   '+(s.auto?'连续三轮失败后自动切换':'固定线路')+'   连续失败 '+s.failures);
 console.log('最近记录时间 '+new Date(s.at).toLocaleString()+'  ·  各线路结果以最近一次测试为准');
 for(const [k,p] of Object.entries(ports)){
  const r=s.results[k];
  console.log(s.current===k?'▶':' ',labels[k],p,' ',k==='private'&&!fs.existsSync(local.source.private)?'未导入':!r?'待测':!r.open?'未启动或不可用':r.ok+'/2  GitHub、PyPI '+r.ms.map(x=>x==null?'失败':x+' ms').join(' / '));
 }
 if(s.last)console.log('最近切换 '+s.last)
}
async function control(key){
 if(key==='import'){
  try{local.importPrivate(process.argv[3])}
  catch{throw Error('未导入。请检查单节点 YAML、WSL 的 PyYAML 以及是否已有 private.yaml。已有配置不会覆盖。')}
  console.log('已导入本机私有目录。即将检测，不主动切换。');
  key='check';
 }
 if(key==='status'){show();return}
 if(!active()&&key!=='stop'){
  if(await reachable(gateway))throw Error('统一入口被占用，请先检查端口。');
  const child=spawn(process.execPath,[__filename,'serve'],{detached:true,windowsHide:true,stdio:'ignore'});
  child.unref();
  for(let i=0;i<35&&!active();i++)await wait(200);
 }
 const s=active();
 if(!s){if(key==='stop')return;throw Error('启动失败')}
 if(key==='start'){show();return}
 const id=crypto.randomUUID();save('request.json',{id,key,pid:s.pid,at:Date.now()});
 for(let i=0;i<280;i++){
  await wait(250);
  if(key==='stop'&&!active()){console.log('已停止');return}
  const reply=read('reply.json');
  if(reply?.id===id){
   show();if(!reply.ok)throw Error('线路未通过两项检测，保留原线路。');
   if(process.argv[2]==='import'&&active()?.results?.private?.ok!==2)throw Error('文件已保存，连接未验证通过，暂不可用。');
   return
  }
 }
 throw Error('请求超时，请查看状态。')
}
function terminal(wsl){
 const url='http://'+host+':'+gateway;
 const vars={HTTP_PROXY:url,HTTPS_PROXY:url,ALL_PROXY:url};
 const env={...process.env,...vars};
 const args=wsl?['-d','Ubuntu-22.04','--cd','~','--','/usr/bin/env',...Object.entries(vars).flatMap(([k,v])=>[k+'='+v,k.toLowerCase()+'='+v]),'/bin/bash','-i']:['-NoLogo','-NoProfile','-NoExit'];
 spawnSync(wsl?'wsl.exe':'powershell.exe',args,{env,stdio:'inherit'})
}
async function menu(){
 const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});
 await control('start');
 try{for(;;){
  console.log('\n1 主客户端   2 Clash 界面   3 独立节点池   4 自建节点\n5 全部检测   6 开启自动     7 固定当前     8 状态\nW Windows 终端   L WSL 终端   S 停止服务   Q 关闭菜单并保留服务');
  const v=(await rl.question('请选择 > ')).trim().toLowerCase();
  if(v==='q')break;
  if(v==='w'||v==='l'){
   rl.pause();
   try{await control('start');terminal(v==='l')}finally{rl.resume()}
   continue
  }
  const key=({1:'main',2:'verge',3:'pool',4:'private',5:'check',6:'auto',7:'hold',8:'status',s:'stop'})[v];
  if(key){try{await control(key);if(key==='stop')break}catch(e){console.log(e.message)}}
 }}finally{rl.close()}
}
const key=process.argv[2]||'menu';
(key==='serve'?serve():key==='menu'?menu():control(key)).catch(e=>{console.error(e.message);process.exitCode=1});
