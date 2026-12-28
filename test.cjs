'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const {once}=require('node:events');
const {decide,envPort,host,relay,reachable}=require('./engine.cjs');
const failed={ok:0},pass={ok:2},partial={ok:1};
test('three failed rounds required, prefer independent backup, no automatic return',()=>{
 const r={main:failed,pool:pass,private:pass};
 let s={current:'main',failures:0};
 for(const expected of ['main','main','private']){
  s=decide(s.current,r,s.failures); assert.equal(s.current,expected)
 }
 assert.equal(decide(s.current,{...r,main:pass},0).current,'private')
});
test('partial health, hold, missing or failed backup',()=>{
 assert.equal(decide('main',{main:partial,pool:pass},5).failures,0);
 assert.equal(decide('main',{main:failed,pool:pass},3,false).current,'main');
 assert.equal(decide('main',{main:failed,private:partial},3).current,'main');
 assert.equal(decide('main',{main:pass},0,true,'private').rejected,true);
 assert.equal(decide('main',{pool:pass},0,true,'pool').current,'pool')
});
test('old connections remain pinned, new connections follow selection',async t=>{
 const sockets=[];
 async function open(server){
  server.listen(0,host);await once(server,'listening');t.after(()=>server.close());return server.address().port
 }
 const backend=mark=>open(net.createServer(c=>c.on('data',b=>c.write(mark+b))));
 const a=await backend('A'),b=await backend('B');let selected=a;
 const port=await open(relay(()=>selected));
 t.after(()=>sockets.forEach(c=>c.destroy()));
 function client(){const s=net.connect(port,host);sockets.push(s);return s}
 async function expect(c,v){c.write('!');assert.equal(String((await once(c,'data'))[0]),v)}
 const first=client();await expect(first,'A!');selected=b;await expect(first,'A!');await expect(client(),'B!')
});
test('closed destination is not usable',async()=>{
 const s=net.createServer().listen(0,host);await once(s,'listening');const p=s.address().port;
 await new Promise(r=>s.close(r));assert.equal(await reachable(p),false)
});
test('port configuration falls back on invalid values',()=>{
 process.env.DEVROUTE_TEST_PORT='18080';
 assert.equal(envPort('DEVROUTE_TEST_PORT',17980),18080);
 process.env.DEVROUTE_TEST_PORT='not-a-port';
 assert.equal(envPort('DEVROUTE_TEST_PORT',17980),17980);
 process.env.DEVROUTE_TEST_PORT='70000';
 assert.equal(envPort('DEVROUTE_TEST_PORT',17980),17980);
 delete process.env.DEVROUTE_TEST_PORT;
});
