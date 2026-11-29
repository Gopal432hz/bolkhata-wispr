const test=require('node:test'),a=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const llm=require('../llm-extract'),H=require('../understand-handler'),B=require('../supabase-budget');
// Everything here is local and fake: a fake Supabase (Auth + RPC) and a fake provider. No network, no real key, no SQL is run.
const OWNER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',URL_='https://proj.supabase.co',ANON='anon-public-key-not-real',SERVICE='service-role-key-not-real';
const CAPS={call:5,usd:100000,ownerCall:3,ownerUsd:100000};
// Model of the draft SQL semantics (supabase/llm-budget.sql): global then owner caps, idempotent request ids, settle with overage halt.
function sqlModel(caps){const g={calls:0,micro:0,halted:false},owners={},res=new Map();
 return{g,owners,res,reserve(id,owner,worst){if(!id||!owner||!(worst>0))return{ok:false,reason:'bad_request'};const o=owners[owner]||(owners[owner]={calls:0,micro:0,halted:false});if(res.has(id))return{ok:false,reason:'duplicate_request'};if(g.halted||o.halted||g.calls+1>caps.call||g.micro+worst>caps.usd||o.calls+1>caps.ownerCall||o.micro+worst>caps.ownerUsd)return{ok:false,reason:'budget_total'};res.set(id,{owner,reserved:worst,status:'reserved'});g.calls++;g.micro+=worst;o.calls++;o.micro+=worst;return{ok:true};},
  settle(id,owner,actual,overage){const r=res.get(id);if(!r||r.owner!==owner)return{ok:false,reason:'unknown_request'};if(r.status==='settled')return{ok:true,replay:true};const o=owners[owner],d=actual-r.reserved,over=actual>r.reserved||!!overage;g.micro=Math.max(0,g.micro+d);g.halted=g.halted||over||g.micro>caps.usd;o.micro=Math.max(0,o.micro+d);o.halted=o.halted||over||o.micro>caps.ownerUsd;r.status='settled';return{ok:true,halted:over};}};}
function world({users={},caps=CAPS,authDown=false,rpcDown=false,provider,usage}={}){
 const sql=sqlModel(caps),log=[],hits={provider:0};users={tok_owner_aaaaaaaaaaaaaaaaaaaa:{id:OWNER,aud:'authenticated',email:'o@example.test'},tok_other_aaaaaaaaaaaaaaaaaaaa:{id:OTHER,aud:'authenticated'},tok_anon_aaaaaaaaaaaaaaaaaaaaa:{id:OWNER,aud:'authenticated',is_anonymous:true},...users};
 const fetch=async(url,o)=>{log.push({url,headers:o.headers,body:o.body});const u=new globalThis.URL(url);const j=x=>({ok:true,status:200,json:async()=>x});
  if(u.pathname==='/auth/v1/user'){if(authDown)throw new Error('down');const t=(o.headers.Authorization||'').replace('Bearer ','');const user=users[t];return user&&o.headers.apikey===ANON?j(user):{ok:false,status:401,json:async()=>({})};}
  if(u.pathname.startsWith('/rest/v1/rpc/')){if(rpcDown)return{ok:false,status:500,json:async()=>({})};if(o.headers.apikey!==SERVICE)return{ok:false,status:401,json:async()=>({})};const b=JSON.parse(o.body);return j(u.pathname.endsWith('llm_reserve')?sql.reserve(b.p_request_id,b.p_owner,b.p_worst):sql.settle(b.p_request_id,b.p_owner,b.p_actual,b.p_overage));}
  throw new Error('unexpected '+url);};
 const cfg={enabled:true,apiKey:'k-not-real',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:100,clientMinuteCap:100,dailyCap:100};
 const ok=JSON.stringify({customerText:'Ramesh',amountText:'100',direction:'credit',confidence:'high'});
 const extractor=llm.createExtractor(cfg,{budgetStore:B.createSupabaseBudget({url:URL_,serviceKey:SERVICE},{fetch}),provider:provider||(async()=>{hits.provider++;return usage?{text:ok,usage}:ok;})});
 const env={BOLKHATA_SUPABASE_URL:URL_,BOLKHATA_SUPABASE_ANON_KEY:ANON,BOLKHATA_SUPABASE_SERVICE_KEY:SERVICE,BOLKHATA_OWNER_IDS:OWNER};
 return{sql,log,hits,handler:H.createHandler({env,fetch,extractor}),env,fetch,extractor};}
async function serve(handler){const s=http.createServer(handler);await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port,host='127.0.0.1:'+port;return{host,close:()=>new Promise(r=>s.close(r)),
 post:(body,{token='tok_owner_aaaaaaaaaaaaaaaaaaaa',origin='https://'+host,ct='application/json',raw,headers={}}={})=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port,path:'/api/understand',method:'POST',headers:{...(ct?{'Content-Type':ct}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{}),...headers}},resp=>{let d='';resp.on('data',c=>d+=c);resp.on('end',()=>res({status:resp.statusCode,body:d?JSON.parse(d):null}));});r.on('error',rej);r.end(raw!==undefined?raw:JSON.stringify(body));})};}
const uid=n=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');

test('every rejection happens before any paid call: no bearer, invalid/forged/anonymous token, auth down, wrong origin/type, not allowlisted',async()=>{
 const w=world(),s=await serve(w.handler);try{
  a.equal((await s.post({text:'Ramesh 100'},{token:null})).status,401);
  a.equal((await s.post({text:'Ramesh 100'},{token:'bogus_token_aaaaaaaaaaaaaaaaaaaaaaaa'})).status,401);
  // a JWT whose payload CLAIMS the allowlisted owner is not believed: only Supabase Auth's answer counts
  const forged='eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({sub:OWNER,role:'authenticated'})).toString('base64url')+'.sig_sig_sig_sig_sig';
  a.equal((await s.post({text:'Ramesh 100'},{token:forged})).status,401);
  a.equal((await s.post({text:'Ramesh 100'},{token:'tok_anon_aaaaaaaaaaaaaaaaaaaaa'})).status,401,'anonymous sign-in is not an owner');
  a.equal((await s.post({text:'Ramesh 100'},{token:'tok_other_aaaaaaaaaaaaaaaaaaaa'})).status,403,'valid user, not on the allowlist');
  a.equal((await s.post({text:'Ramesh 100'},{origin:'https://evil.example'})).status,403);a.equal((await s.post({text:'Ramesh 100'},{origin:null})).status,403);
  a.equal((await s.post({text:'Ramesh 100'},{ct:'text/plain'})).status,415);
  a.equal(w.hits.provider,0);a.equal(w.sql.g.calls,0,'nothing reserved');
  const down=world({authDown:true}),s2=await serve(down.handler);try{a.equal((await s2.post({text:'Ramesh 100'})).status,503);a.equal(down.hits.provider,0);}finally{await s2.close();}
 }finally{await s.close();}});
test('identity comes only from Supabase Auth: body fields are rejected, never read; the reservation uses the verified id',async()=>{
 const w=world(),s=await serve(w.handler);try{
  for(const extra of [{owner:OTHER},{user:OTHER},{userId:OTHER},{account:'x'},{sub:OTHER},{token:'t'},{jwt:'j'}])a.equal((await s.post({text:'Ramesh 100',...extra})).status,400,JSON.stringify(extra));
  a.equal(w.hits.provider,0);
  const r=await s.post({text:'Ramesh 100',requestId:uid(1)},{headers:{'X-User-Id':OTHER,'X-Owner':OTHER}});a.equal(r.status,200);a.equal(r.body.decision,'propose');
  a.equal(w.sql.res.get(uid(1)).owner,OWNER);a.equal(Object.keys(w.sql.owners).join(),OWNER);
  const authCall=w.log.find(l=>l.url.endsWith('/auth/v1/user'));a.equal(authCall.headers.apikey,ANON);a.ok(!JSON.stringify(w.log.filter(l=>l.url.includes('/auth/')))?.includes(SERVICE),'service key never goes to Auth');
  const rpc=w.log.filter(l=>l.url.includes('/rpc/'));a.ok(rpc.length>=1);a.ok(rpc.every(l=>l.headers.apikey===SERVICE&&!JSON.stringify(l.body).includes(ANON)));
 }finally{await s.close();}});
test('not configured: no bearer is 401, a bearer is 501; nothing is called',async()=>{
 const h=H.createHandler({env:{},fetch:async()=>{throw new Error('must not be called');}}),s=await serve(h);try{a.equal((await s.post({text:'x'},{token:null})).status,401);a.equal((await s.post({text:'Ramesh 100'})).status,501);}finally{await s.close();}
 const half=H.createHandler({env:{BOLKHATA_SUPABASE_URL:URL_,BOLKHATA_SUPABASE_ANON_KEY:ANON,BOLKHATA_SUPABASE_SERVICE_KEY:SERVICE,BOLKHATA_OWNER_IDS:'not-a-uuid'},fetch:async()=>{throw new Error('no');}}),s2=await serve(half);try{a.equal((await s2.post({text:'Ramesh 100'})).status,501,'malformed allowlist allows nobody');}finally{await s2.close();}});
test('bounded, single-text requests only: size, shape, kind and request id',async()=>{
 const w=world(),s=await serve(w.handler);try{
  a.equal((await s.post({text:'x'.repeat(2000)})).status,413);a.equal((await s.post(null,{raw:'not json'})).status,400);a.equal((await s.post(['a'])).status,400);a.equal((await s.post({text:5})).status,400);
  a.equal((await s.post({text:'Ramesh 100',requestId:'nope'})).status,400);a.equal((await s.post({text:'Ramesh 100',kind:'other'})).status,400);a.equal(w.hits.provider,0);}finally{await s.close();}});
test('durable budget: duplicate request id never calls twice; per-owner and global caps; overage halts; unknown failure stays charged; settlement recorded',async()=>{
 const w=world({usage:{input:10,output:20}}),s=await serve(w.handler);try{
  const r1=await s.post({text:'Ramesh 100',requestId:uid(1)});a.equal(r1.body.decision,'propose');a.equal(w.hits.provider,1);a.equal(w.sql.res.get(uid(1)).status,'settled');a.equal(w.sql.g.micro,10*1+20*2);
  a.deepEqual((await s.post({text:'Ramesh 100',requestId:uid(1)})).body,{ok:false,reason:'duplicate_request'});a.equal(w.hits.provider,1);a.equal(w.sql.g.calls,1);
  await s.post({text:'Ramesh 100',requestId:uid(2)});await s.post({text:'Ramesh 100',requestId:uid(3)});const capped=await s.post({text:'Ramesh 100',requestId:uid(4)});a.deepEqual(capped.body,{ok:false,reason:'budget_total'},'owner cap 3');a.equal(w.hits.provider,3);}finally{await s.close();}
 const g=world({caps:{...CAPS,call:2,ownerCall:9}}),s2=await serve(g.handler);try{await s2.post({text:'Ramesh 100'});await s2.post({text:'Ramesh 100'});a.equal((await s2.post({text:'Ramesh 100'})).body.reason,'budget_total');a.equal(g.hits.provider,2,'global cap');}finally{await s2.close();}
 const over=world({usage:{input:99999,output:99999}}),s3=await serve(over.handler);try{a.equal((await s3.post({text:'Ramesh 100'})).body.decision,'propose','answer still returned');a.equal(over.sql.g.halted,true);a.equal(over.sql.owners[OWNER].halted,true);a.equal((await s3.post({text:'Ramesh 100'})).body.reason,'budget_total');a.equal(over.hits.provider,1);}finally{await s3.close();}
 const bad=world({provider:async()=>{throw new Error('provider down');}}),s4=await serve(bad.handler);try{const r=await s4.post({text:'Ramesh 100',requestId:uid(9)});a.equal(r.body.reason,'provider_error');a.equal(bad.sql.res.get(uid(9)).status,'reserved','never settled: stays charged at the reservation');a.equal(bad.sql.g.micro>0,true);}finally{await s4.close();}});
test('budget store unavailable fails closed: no reservation, no provider call',async()=>{
 const w=world({rpcDown:true}),s=await serve(w.handler);try{const r=await s.post({text:'Ramesh 100'});a.deepEqual(r.body,{ok:false,reason:'budget_total'});a.equal(w.hits.provider,0);}finally{await s.close();}});
test('Vercel-style pre-parsed body goes through the same checks',async()=>{
 const w=world();const res=()=>{const r={headers:{},statusCode:0,body:null,setHeader(k,v){r.headers[k]=v;},end(b){r.body=JSON.parse(b);}};return r;};
 const req=(body,over={})=>({method:'POST',headers:{authorization:'Bearer tok_owner_aaaaaaaaaaaaaaaaaaaa',origin:'https://app.example',host:'app.example','content-type':'application/json',...over},body});
 let r=res();await w.handler(req({text:'Ramesh 100',requestId:uid(7)}),r);a.equal(r.statusCode,200);a.equal(r.body.decision,'propose');a.equal(r.headers['Cache-Control'],'no-store');
 r=res();await w.handler(req({text:'Ramesh 100',owner:OTHER}),r);a.equal(r.statusCode,400);
 r=res();await w.handler(req('{"text":"x"}',{authorization:undefined}),r);a.equal(r.statusCode,401);
 r=res();await w.handler({...req({text:'x'}),method:'GET'},r);a.equal(r.statusCode,405);});
test('SQL draft is additive, service-role only, atomic and starts closed; nothing in it touches existing record tables or RLS',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'..','supabase','llm-budget.sql'),'utf8'),code=sql.replace(/--.*$/gm,'');
 a.match(code,/security definer/g);a.equal((code.match(/security definer/g)||[]).length,2);a.equal((code.match(/set search_path = public, pg_temp/g)||[]).length,2);a.ok((code.match(/for update/g)||[]).length>=5);
 a.match(code,/revoke all on function public\.llm_reserve\(uuid, uuid, bigint\) from public, anon, authenticated/);a.match(code,/revoke all on function public\.llm_settle\(uuid, uuid, bigint, boolean\) from public, anon, authenticated/);
 a.match(code,/grant execute on function public\.llm_reserve\(uuid, uuid, bigint\) to service_role/);a.match(code,/grant execute on function public\.llm_settle\(uuid, uuid, bigint, boolean\) to service_role/);
 for(const t of ['llm_budget_global','llm_budget_owner','llm_reservation']){a.match(code,new RegExp('alter table public\\.'+t+' enable row level security'));a.match(code,new RegExp('revoke all on [^;]*public\\.'+t));}
 a.doesNotMatch(code,/create policy|disable row level security|drop |truncate|delete from|grant [^;]* to (anon|authenticated|public)/i);
 a.doesNotMatch(code,/shop_snapshots|push_runtime|owner_push/);for(const m of code.matchAll(/(?:alter table|insert into|update|create table if not exists) public\.(\w+)/g))a.ok(['llm_budget_global','llm_budget_owner','llm_reservation'].includes(m[1]),m[1]);
 a.match(code,/call_cap bigint not null default 0/);a.match(code,/usd_cap_micro bigint not null default 0/);a.match(code,/request_id uuid primary key/);a.match(code,/duplicate_request/);});
test('Vercel function file is a plain CommonJS export of the shared handler; keyless Docker route is untouched',()=>{
 const fn=require('../api/understand.js');a.equal(typeof fn,'function');const srv=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');a.match(srv,/accounts\.authenticate\(req\)/);a.doesNotMatch(srv,/supabase/i);
 const docker=fs.readFileSync(path.join(__dirname,'..','Dockerfile'),'utf8');a.doesNotMatch(docker,/SUPABASE|API_KEY/);});
test('kinds route to their own validator on the same protected, budgeted path',async()=>{
 const w=world(),s=await serve(w.handler);try{
  // the fake provider answers with a transaction-shaped reply; the question and stock validators refuse it (invalid_response), proving separate schemas
  for(const kind of ['question','stock']){const r=await s.post({kind,text:'tell me about Sunita'});a.equal(r.status,200);a.deepEqual(r.body,{ok:false,reason:'invalid_response'},kind);}
  a.equal(w.hits.provider,2);a.equal(w.sql.g.calls,2,'each kind is reserved and charged like any other call');
  const own=world({provider:async r=>JSON.stringify({intent:'summary',customerText:null,confidence:'high'})}),s2=await serve(own.handler);try{const r=await s2.post({kind:'question',text:'mere shop ka haal batao'});a.deepEqual(r.body,{ok:true,decision:'propose',proposal:{intent:'summary',customerText:null}});}finally{await s2.close();}
 }finally{await s.close();}});
