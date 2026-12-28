'use strict';
const net=require('node:net');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const host='127.0.0.1';
function envPort(name,fallback){
 const value=Number(process.env[name]);
 return Number.isInteger(value)&&value>0&&value<65536?value:fallback;
}
const gateway=envPort('DEVROUTE_GATEWAY_PORT',17980);
const ports={
 main:envPort('DEVROUTE_MAIN_PORT',7890),
 verge:envPort('DEVROUTE_VERGE_PORT',7900),
 pool:envPort('DEVROUTE_POOL_PORT',17982),
 private:envPort('DEVROUTE_PRIVATE_PORT',17983),
};
const targets=['github.com','pypi.org'];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function reachable(port){
 return new Promise(resolve=>{
  const s=net.connect(port,host),done=ok=>{s.destroy();resolve(ok)};
  s.setTimeout(1400);s.once('connect',()=>done(true));s.once('timeout',()=>done(false));s.once('error',()=>done(false));
 });
}
async function check(port,site){
 try{
 const {stdout}=await exec('curl.exe',['-q','-s','--noproxy','localhost','--proxy','http://127.0.0.1:'+port,'--connect-timeout','5','--max-time','9','--output','NUL','--write-out','%{http_connect} %{http_code} %{time_total}','https://'+site+'/robots.txt'],{windowsHide:true,timeout:11000});
 const [connect,status,elapsed]=stdout.trim().split(' ');
 return {ok:connect==='200'&&status==='200',ms:Math.round(Number(elapsed)*1000)};
 }catch{return {ok:false,ms:null}}
}
async function probe(port){
 if(!await reachable(port))return {open:false,ok:0,ms:[]};
 const tests=await Promise.all(targets.map(t=>check(port,t)));
 return {open:true,ok:tests.filter(x=>x.ok).length,ms:tests.map(x=>x.ok?x.ms:null)};
}
function decide(current,results,previous,auto=true,requested=null){
 const failures=results[current]?.ok>0?0:previous+1;
 if(requested)return results[requested]?.ok===2?{current:requested,failures:0}:{current,failures,rejected:true};
 if(auto&&failures>=3){
  const next=['main','private','verge','pool'].find(k=>k!==current&&results[k]?.ok===2);
  if(next)return {current:next,failures:0};
 }
 return {current,failures};
}
// Pin an upstream at accept time. No data inspection, replay or direct fallback.
function relay(select){
 return net.createServer({allowHalfOpen:true},client=>{
  const port=select();
  if(!port||port===gateway){client.destroy();return}
  const upstream=net.createConnection({host,port,allowHalfOpen:true});
  function close(){client.destroy();upstream.destroy()}
  client.on('error',close);upstream.on('error',close);
  upstream.setTimeout(4500,close);
  upstream.on('connect',()=>{upstream.setTimeout(0);client.pipe(upstream);upstream.pipe(client)});
  client.on('close',()=>upstream.destroy());upstream.on('close',()=>client.destroy());
 });
}
module.exports={host,gateway,ports,envPort,wait,reachable,probe,decide,relay};
