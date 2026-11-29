const test=require('node:test'),a=require('node:assert/strict'),{spawn}=require('node:child_process'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
// Local fake provider on 127.0.0.1 and a throwaway fake key: nothing leaves this machine, no real service or key is involved.
test('/api/understand needs a server-side session: unauthenticated and forged identities never reach the provider; limits follow the account',async()=>{
 let providerHits=0;const fake=http.createServer((q,r)=>{providerHits++;q.resume();q.on('end',()=>{r.writeHead(200,{'Content-Type':'application/json'});r.end(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({customerText:'Ramesh',amountText:'100',direction:'credit',confidence:'high'})}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:20}}));});});
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));const fport=fake.address().port;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bk-und-')),port=20000+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port,origin=base;let server;
 server=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:String(port),BOLKHATA_DATA_DIR:dir,BOLKHATA_LLM_ENABLED:'1',BOLKHATA_LLM_API_KEY:'test-key-not-real',BOLKHATA_LLM_MODEL:'test-model',BOLKHATA_LLM_ENDPOINT:'http://127.0.0.1:'+fport+'/{model}',BOLKHATA_LLM_USD_CAP:'1',BOLKHATA_LLM_TOTAL_CAP:'50',BOLKHATA_LLM_PRICE_IN_PER_M:'0.1',BOLKHATA_LLM_PRICE_OUT_PER_M:'0.4',BOLKHATA_LLM_BUDGET_FILE:path.join(dir,'budget.json'),BOLKHATA_LLM_CLIENT_MINUTE_CAP:'2'},stdio:['ignore','pipe','pipe']});
 await new Promise((res,rej)=>{server.stdout.once('data',res);server.once('exit',rej);setTimeout(()=>rej(Error('start')),8000);});
 const post=(body,h={},c)=>fetch(base+'/api/understand',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(c?{Cookie:c}:{}),...h},body:JSON.stringify(body)});
 try{
  // no session: 401, whatever else is supplied
  a.equal((await post({text:'Ramesh ko 100'})).status,401);
  a.equal((await post({text:'Ramesh ko 100',user:'test-owner',account:'test-owner',userId:'1'},{'X-User':'test-owner','X-Account':'test-owner','Authorization':'Bearer x'})).status,401,'client-supplied identity is ignored');
  a.equal((await post({text:'Ramesh ko 100'},{Cookie:'bk_session='+'a'.repeat(64)})).status,401,'forged session cookie');
  a.equal((await post({text:'Ramesh ko 100'},{Origin:'https://evil.example'})).status,401,'still no session');
  a.equal(providerHits,0,'the paid provider was never reached');
  // sign in
  const cred={name:'test-owner',password:crypto.randomBytes(24).toString('hex')};const made=await fetch(base+'/api/account/create',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(cred)});a.equal(made.status,200);const cookie=made.headers.get('set-cookie').split(';')[0];
  // session but unsafe request shape
  a.equal((await post({text:'Ramesh 100'},{Origin:'https://evil.example'},cookie)).status,403,'cross-origin');
  const noOrigin=await fetch(base+'/api/understand',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({text:'Ramesh 100'})});a.equal(noOrigin.status,403,'Origin must be present and same-origin');
  a.equal((await fetch(base+'/api/understand',{method:'POST',headers:{'Content-Type':'text/plain',Origin:origin,Cookie:cookie},body:'{"text":"x"}'})).status,415);
  a.equal(providerHits,0);
  // authenticated: reaches the (fake) provider; a claimed other identity changes nothing
  const ok=await post({text:'Ramesh 100',user:'someone-else'},{},cookie);a.equal(ok.status,200);const j=await ok.json();a.equal(j.decision,'propose');a.equal(providerHits,1);
  // per-account limit (2/min) holds even though the client keeps changing the id/forwarded address it claims
  await post({text:'Ramesh 100'},{'X-Forwarded-For':'1.2.3.4'},cookie);const third=await (await post({text:'Ramesh 100',user:'fresh'},{'X-Forwarded-For':'5.6.7.8'},cookie)).json();a.deepEqual(third,{ok:false,reason:'budget'});a.equal(providerHits,2);
  // logout ends it
  await fetch(base+'/api/account/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie}});a.equal((await post({text:'Ramesh 100'},{},cookie)).status,401);a.equal(providerHits,2);
 }finally{server.kill();await new Promise(r=>server.once('exit',r));fake.close();fs.rmSync(dir,{recursive:true,force:true});}});
test('disabled service answers 501 only after sign-in, and 401 before',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bk-und2-')),port=21000+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port;const env={...process.env,PORT:String(port),BOLKHATA_DATA_DIR:dir};for(const k of Object.keys(env))if(k.startsWith('BOLKHATA_LLM'))delete env[k];
 const server=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env,stdio:['ignore','pipe','pipe']});await new Promise((res,rej)=>{server.stdout.once('data',res);setTimeout(()=>rej(Error('start')),8000);});
 try{const h={'Content-Type':'application/json',Origin:base};a.equal((await fetch(base+'/api/understand',{method:'POST',headers:h,body:'{"text":"x"}'})).status,401);
  const made=await fetch(base+'/api/account/create',{method:'POST',headers:h,body:JSON.stringify({name:'test-owner2',password:crypto.randomBytes(24).toString('hex')})});const c=made.headers.get('set-cookie').split(';')[0];
  a.equal((await fetch(base+'/api/understand',{method:'POST',headers:{...h,Cookie:c},body:'{"text":"x"}'})).status,501);}finally{server.kill();await new Promise(r=>server.once('exit',r));fs.rmSync(dir,{recursive:true,force:true});}});
