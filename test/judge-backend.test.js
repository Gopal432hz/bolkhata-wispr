const test=require('node:test'),a=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const llm=require('../llm-extract'),J=require('../judge-core'),JS=require('../supabase-judge-budget'),OWNER=require('../understand-handler');
// Everything is local and fake: a JS model of supabase/judge-budget.sql, a fake provider, no network, no real key, no SQL run.
const URL_='https://judge.invalid',SERVICE='judge-service-key-not-real',SALT='test-salt-not-secret-1234567890',EXP='2026-12-13T18:30:00Z';
function model(over={},clock){const g=Object.assign({calls:0,micro:0,halted:false,callCap:300,usdCap:300000,expires:Date.parse(EXP),sessionCap:30,sessionPerMin:3,globalPerMin:10,ipPerHour:6},over),sessions=new Map(),res=new Map();const T=()=>clock.t;
 const m={g,sessions,res,
  create(th,ih,ttl){if(!/^[0-9a-f]{64}$/.test(th)||!/^[0-9a-f]{64}$/.test(ih)||!(ttl>=60&&ttl<=86400))return{ok:false,reason:'bad_request'};if(T()>=g.expires)return{ok:false,reason:'expired'};if(g.halted||g.calls>=g.callCap||g.micro>=g.usdCap)return{ok:false,reason:'budget_total'};const n=[...sessions.values()].filter(s=>s.ih===ih&&s.created>T()-3600000).length;if(n>=g.ipPerHour)return{ok:false,reason:'rate_limited'};const exp=Math.min(T()+ttl*1000,g.expires);sessions.set(th,{ih,created:T(),exp,revoked:false,calls:0});return{ok:true,expires_at:new Date(exp).toISOString(),evaluation_ends_at:new Date(g.expires).toISOString()};},
  check(th){const s=sessions.get(th);if(T()>=g.expires)return{ok:false,reason:'expired'};if(!s)return{ok:false,reason:'no_session'};if(s.revoked)return{ok:false,reason:'revoked'};if(T()>=s.exp)return{ok:false,reason:'session_expired'};return{ok:true,expires_at:new Date(s.exp).toISOString(),evaluation_ends_at:new Date(g.expires).toISOString(),calls:s.calls,call_cap:g.sessionCap};},
  revoke(th){const s=sessions.get(th);if(s)s.revoked=true;return{ok:true};},
  reserve(th,id,worst){if(!(worst>0)||!id)return{ok:false,reason:'bad_request'};if(T()>=g.expires)return{ok:false,reason:'expired'};const s=sessions.get(th);if(!s)return{ok:false,reason:'no_session'};if(s.revoked)return{ok:false,reason:'revoked'};if(T()>=s.exp)return{ok:false,reason:'session_expired'};if(res.has(id))return{ok:false,reason:'duplicate_request'};if(g.halted||g.calls+1>g.callCap||g.micro+worst>g.usdCap)return{ok:false,reason:'budget_total'};if(s.calls+1>g.sessionCap)return{ok:false,reason:'session_cap'};const mine=[...res.values()].filter(r=>r.th===th&&r.at>T()-60000).length;if(mine>=g.sessionPerMin)return{ok:false,reason:'rate_limited'};const all=[...res.values()].filter(r=>r.at>T()-60000).length;if(all>=g.globalPerMin)return{ok:false,reason:'rate_limited'};res.set(id,{th,reserved:worst,status:'reserved',at:T()});g.calls++;g.micro+=worst;s.calls++;return{ok:true};},
  settle(th,id,actual,overage){const r=res.get(id);if(!r||r.th!==th)return{ok:false,reason:'unknown_request'};if(r.status==='settled')return{ok:true,replay:true};const d=actual-r.reserved,over=actual>r.reserved||!!overage;g.micro=Math.max(0,g.micro+d);g.halted=g.halted||over||g.micro>g.usdCap;r.status='settled';r.actual=actual;return{ok:true,halted:over};}};return m;}
function world({over={},rpcDown=null,settleDown=false,provider,usage,startT=Date.parse('2026-12-01T00:00:00Z')}={}){
 const clock={t:startT},db=model(over,clock),log=[],hits={provider:0};
 const fetch=async(url,o)=>{const u=new globalThis.URL(url);log.push({path:u.pathname,headers:o.headers,body:o.body});const ok=x=>({ok:true,status:200,json:async()=>x});
  if(!u.pathname.startsWith('/rest/v1/rpc/'))throw new Error('unexpected '+url);if(o.headers.apikey!==SERVICE)return{ok:false,status:401,json:async()=>({})};
  const name=u.pathname.split('/').pop();if(rpcDown&&rpcDown.includes(name))return rpcDown.odd?ok({ok:'yes'}):{ok:false,status:500,json:async()=>({})};if(settleDown&&name==='judge_settle')return{ok:false,status:500,json:async()=>({})};
  const b=JSON.parse(o.body);switch(name){case'judge_create_session':return ok(db.create(b.p_token_hash,b.p_ip_hash,b.p_ttl_seconds));case'judge_session_check':return ok(db.check(b.p_token_hash));case'judge_revoke_session':return ok(db.revoke(b.p_token_hash));case'judge_reserve':return ok(db.reserve(b.p_token_hash,b.p_request_id,b.p_worst));case'judge_settle':return ok(db.settle(b.p_token_hash,b.p_request_id,b.p_actual,b.p_overage));}throw new Error('rpc '+name);};
 const store=JS.createJudgeStore({url:URL_,serviceKey:SERVICE},{fetch});
 const cfg={enabled:true,apiKey:'k-not-real',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:1000,clientMinuteCap:1000,dailyCap:1000};
 const ok=JSON.stringify({customerText:'Ramesh',amountText:'100',direction:'credit',confidence:'high'});
 const extractor=llm.createExtractor(cfg,{budgetStore:store,provider:provider||(async()=>{hits.provider++;return usage?{text:ok,usage}:ok;})});
 const env={BOLKHATA_JUDGE_ENABLED:'1',BOLKHATA_JUDGE_SUPABASE_URL:URL_,BOLKHATA_JUDGE_SUPABASE_SERVICE_KEY:SERVICE,BOLKHATA_JUDGE_IP_SALT:SALT};
 const h=J.create({env,store,extractor,now:()=>clock.t});return{clock,db,log,hits,env,store,extractor,h};}
async function serve(w){const s=http.createServer((q,r)=>{if(q.url==='/api/judge-start')return w.h.start(q,r);if(q.url==='/api/judge-understand')return w.h.understand(q,r);if(q.url==='/api/understand')return(w.owner||(w.owner=OWNER.createHandler({env:{}})))(q,r);r.statusCode=404;r.end();});await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port,host='127.0.0.1:'+port;
 const call=(p,body,{method='POST',ct='application/json',origin='http://'+host,cookie,ip='203.0.113.7',headers={},raw}={})=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port,path:p,method,headers:{...(ct?{'Content-Type':ct}:{}),...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),...(ip?{'x-vercel-forwarded-for':ip}:{}),...headers}},resp=>{let d='';resp.on('data',c=>d+=c);resp.on('end',()=>res({status:resp.statusCode,body:d?JSON.parse(d):null,headers:resp.headers}));});r.on('error',rej);r.end(raw!==undefined?raw:(body===undefined?'':JSON.stringify(body)));});
 return{host,close:()=>new Promise(r=>s.close(r)),call,start:(o,b)=>call('/api/judge-start',b,o),ask:(b,o)=>call('/api/judge-understand',b,o),
  async session(o){const r=await call('/api/judge-start',{},o);a.equal(r.status,200,JSON.stringify(r.body));return r.headers['set-cookie'][0].split(';')[0];}};}
const uid=n=>'bbbbbbbb-bbbb-4bbb-8bbb-'+String(n).padStart(12,'0');
const ALL=process.env;process.env.BOLKHATA_JUDGE_ALLOW_HTTP='1'; // plain http only for these local tests; production requires https

test('session start: random server-issued cookie (Secure/HttpOnly/SameSite on https), only a token hash is stored, no token in the body, trusted IP header only, raw IP never stored',async()=>{
 const w=world(),s=await serve(w);try{
  const r=await s.start({ip:'198.51.100.9',headers:{'x-forwarded-for':'1.2.3.4'}},{});a.equal(r.status,200);a.equal(r.body.ok,true);a.equal(typeof r.body.sessionExpiresAt,'string');a.equal(r.body.evaluationEndsAt,EXP.replace('Z','.000Z'));a.deepEqual(Object.keys(r.body).sort(),['evaluationEndsAt','ok','sessionExpiresAt']);
  const c=r.headers['set-cookie'][0];a.match(c,/^bk_judge=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=7200$/);a.doesNotMatch(JSON.stringify(r.body),/bk_judge|[A-Za-z0-9_-]{43}/);
  const token=c.split('=')[1].split(';')[0];const sess=[...w.db.sessions.entries()];a.equal(sess.length,1);a.equal(sess[0][0],crypto.createHash('sha256').update(token).digest('hex'),'DB holds the hash, not the token');a.notEqual(sess[0][0],token);
  a.equal(sess[0][1].ih,J.ipHash(SALT,'198.51.100.9'),'salted hash of the trusted-header address, not X-Forwarded-For');a.ok(!JSON.stringify([...w.db.sessions]).includes('198.51.100.9')&&!JSON.stringify(w.log).includes('198.51.100.9'),'the raw address is never stored or sent');a.notEqual(J.ipHash('other-salt-1234567890123',"198.51.100.9"),sess[0][1].ih);
  // https: __Host- prefix and Secure
  const h=await s.start({headers:{'x-forwarded-proto':'https'},origin:null,ip:'198.51.100.10'},{}).catch(e=>e);a.equal(h.status,403,'https needs an https Origin');
  const hs=await s.call('/api/judge-start',{},{origin:'https://'+s.host,headers:{'x-forwarded-proto':'https'},ip:'198.51.100.11'});a.equal(hs.status,200);a.match(hs.headers['set-cookie'][0],/^__Host-bk_judge=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=7200; Secure$/);
  // no trusted address -> fail closed, no session
  const n0=w.db.sessions.size;const noip=await s.call('/api/judge-start',{},{ip:null});a.equal(noip.status,503);a.equal(w.db.sessions.size,n0);
 }finally{await s.close();}});
test('start demo double-click/race: a live session is reused (no second session, no extra IP-rate use); {new:true} revokes the old one and issues a new one; 7th creation per IP per hour is refused',async()=>{
 const w=world(),s=await serve(w);try{
  const cookie=await s.session();const [r1,r2,r3]=await Promise.all([s.start({cookie},{}),s.start({cookie},{}),s.start({cookie},{})]);for(const r of [r1,r2,r3]){a.equal(r.status,200);a.equal(r.body.reused,true);a.equal(r.headers['set-cookie'],undefined);}a.equal(w.db.sessions.size,1);
  const fresh=await s.start({cookie},{new:true});a.equal(fresh.status,200);a.equal(w.db.sessions.size,2);const newCookie=fresh.headers['set-cookie'][0].split(';')[0];a.notEqual(newCookie,cookie);
  a.equal((await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie})).status,401,'the old session is revoked');a.equal((await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(2)},{cookie:newCookie})).status,200);
  for(let i=0;i<4;i++)a.equal((await s.start({},{})).status,200);a.equal((await s.start({},{})).status,429,'6 sessions per IP hash per hour');a.equal((await s.start({ip:'203.0.113.99'},{})).status,200,'another address is unaffected');
  w.clock.t+=3600001;a.equal((await s.start({},{})).status,200,'the hourly window passes');}finally{await s.close();}});
test('invalid requests never reach the provider: method, origin, Sec-Fetch-Site, content type, size, shape, extra fields, kind, request id; missing/forged/malformed cookie',async()=>{
 const w=world(),s=await serve(w);try{
  const cookie=await s.session(),good={kind:'transaction',text:'Ramesh 100',requestId:uid(1)};
  a.equal((await s.ask(undefined,{method:'GET',cookie})).status,405);a.equal((await s.call('/api/judge-start',undefined,{method:'GET'})).status,405);a.equal((await s.ask(good,{method:'PUT',cookie})).status,405);
  a.equal((await s.ask(good,{cookie,origin:'https://evil.example'})).status,403);a.equal((await s.ask(good,{cookie,origin:null})).status,403,'Origin is required');a.equal((await s.ask(good,{cookie,headers:{'sec-fetch-site':'cross-site'}})).status,403);a.equal((await s.ask(good,{cookie,headers:{'sec-fetch-site':'same-site'}})).status,403);
  a.equal((await s.ask(good,{cookie,ct:'text/plain'})).status,415);a.equal((await s.ask(good,{cookie,ct:'application/x-www-form-urlencoded',raw:'text=x'})).status,415);a.equal((await s.ask(good,{cookie,ct:null})).status,415);
  a.equal((await s.ask({kind:'transaction',text:'x'.repeat(2000)},{cookie})).status,413);a.equal((await s.ask(null,{cookie,raw:'not json'})).status,400);a.equal((await s.ask(['a'],{cookie})).status,400);a.equal((await s.ask({kind:'transaction',text:5},{cookie})).status,400);
  for(const extra of [{ledger:{}},{customers:['a']},{history:[]},{balances:{}},{owner:'x'},{user:'x'},{token:'t'},{sessionId:'s'},{account:'a'}])a.equal((await s.ask({...good,...extra},{cookie})).status,400,JSON.stringify(extra));
  a.equal((await s.ask({...good,kind:'delete'},{cookie})).status,400);a.equal((await s.ask({...good,requestId:'nope'},{cookie})).status,400);
  // session problems
  a.equal((await s.ask(good,{})).status,401,'no cookie');a.equal((await s.ask(good,{cookie:'bk_judge='+'A'.repeat(43)})).status,401,'forged well-formed cookie: unknown to the database');a.equal((await s.ask(good,{cookie:'bk_judge=short'})).status,401);a.equal((await s.ask(good,{cookie:'other=1; bk_judge='})).status,401);
  a.equal((await s.ask(good,{cookie:'__Host-bk_judge='+cookie.split('=')[1]})).status,401,'wrong cookie name on http');
  a.equal(w.hits.provider,0,'no paid call on any invalid request');
  // the one valid call still works
  const ok=await s.ask(good,{cookie});a.equal(ok.status,200);a.equal(ok.body.decision,'propose');a.equal(w.hits.provider,1);}finally{await s.close();}});
test('CSRF: a cross-origin page cannot spend the guest budget even holding the cookie value; same-origin only',async()=>{
 const w=world(),s=await serve(w);try{const cookie=await s.session();
  for(const origin of ['https://evil.example','http://evil.example','null','http://127.0.0.1:1','http://'+s.host+'.evil.example'])a.equal((await s.ask({kind:'transaction',text:'Ramesh 100'},{cookie,origin})).status,403,origin);
  a.equal((await s.start({origin:'https://evil.example'},{})).status,403);a.equal(w.hits.provider,0);a.equal(w.db.g.calls,0,'nothing reserved');}finally{await s.close();}});
test('expiry: after the evaluation end both routes refuse (server precheck and database clock); a session cannot outlive the evaluation; expired sessions refuse',async()=>{
 const w=world(),s=await serve(w);try{
  const cookie=await s.session();a.equal((await s.ask({kind:'transaction',text:'Ramesh 100'},{cookie})).status,200);
  // database clock ahead of the server's (clock skew): the database is the authority and refuses before any paid call
  w.db.g.expires=w.clock.t-1;let calls=w.hits.provider;const r=await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(5)},{cookie});a.equal(r.status,410);a.deepEqual(r.body,{ok:false,reason:'expired'});a.equal(w.hits.provider,calls);
  w.db.g.expires=Date.parse(EXP);
  // server precheck at the evaluation end
  w.clock.t=Date.parse(EXP);const e1=await s.ask({kind:'transaction',text:'Ramesh 100'},{cookie});a.equal(e1.status,410);a.deepEqual(e1.body,{ok:false,reason:'expired'});const e2=await s.start({},{});a.equal(e2.status,410);a.equal(w.hits.provider,calls);
  // session expiry (not the evaluation)
  const w2=world(),s2=await serve(w2);try{const c2=await s2.session();w2.clock.t+=7200001;const x=await s2.ask({kind:'transaction',text:'Ramesh 100'},{cookie:c2});a.equal(x.status,401);a.equal(x.body.reason,'session_expired');a.equal(w2.hits.provider,0);}finally{await s2.close();}
  // a session started near the end is cut at the evaluation end
  const w3=world({startT:Date.parse(EXP)-600000}),s3=await serve(w3);try{await s3.session();const row=[...w3.db.sessions.values()][0];a.equal(row.exp,Date.parse(EXP));}finally{await s3.close();}
 }finally{await s.close();}});
test('request ids: a repeated id is refused (409) and never calls the provider twice or charges twice',async()=>{
 const w=world(),s=await serve(w);try{const cookie=await s.session();const r1=await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie});a.equal(r1.status,200);const calls=w.db.g.calls;
  const r2=await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie});a.equal(r2.status,409);a.deepEqual(r2.body,{ok:false,reason:'duplicate_request'});a.equal(w.hits.provider,1);a.equal(w.db.g.calls,calls);
  const [p,q]=await Promise.all([s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(2)},{cookie}),s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(2)},{cookie})]);a.deepEqual([p.status,q.status].sort(),[200,409]);a.equal(w.hits.provider,2);}finally{await s.close();}});
test('limits: per-session 3/min and 30 calls, global 10/min; refused calls are not charged; windows reopen with the clock',async()=>{
 const w=world(),s=await serve(w);try{const cookie=await s.session();let n=0;const ask=(c)=>s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(++n)},{cookie:c||cookie});
  for(let i=0;i<3;i++)a.equal((await ask()).status,200);const calls=w.db.g.calls,micro=w.db.g.micro;const slow=await ask();a.equal(slow.status,429);a.deepEqual(slow.body,{ok:false,reason:'rate_limited'});a.equal(w.db.g.calls,calls);a.equal(w.db.g.micro,micro,'refused = not charged');a.equal(w.hits.provider,3);
  let total=3;for(let k=0;k<12;k++){w.clock.t+=61000;for(let i=0;i<3&&total<30;i++){a.equal((await ask()).status,200);total++;}}
  const cap=await ask();a.equal(cap.status,429);a.deepEqual(cap.body,{ok:false,reason:'session_cap'});a.equal(w.db.sessions.values().next().value.calls,30);
  // global 10 per minute across many sessions
  const w2=world(),s2=await serve(w2);try{const cookies=[];for(let i=0;i<5;i++)cookies.push(await s2.session({ip:'203.0.113.'+(10+i)}));let k=0,okc=0,lim=0;for(let r=0;r<3;r++)for(const c of cookies){const x=await s2.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(100+k++)},{cookie:c});if(x.status===200)okc++;else{a.equal(x.body.reason,'rate_limited');lim++;}}a.equal(okc,10);a.equal(lim,5);w2.clock.t+=61000;a.equal((await s2.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(900)},{cookie:cookies[0]})).status,200);}finally{await s2.close();}
 }finally{await s.close();}});
test('global caps are durable and parallel-safe: parallel requests from many sessions stop at the call cap and at the dollar cap; a new process (fresh handler) cannot bypass them',async()=>{
 const w=world({over:{callCap:5,globalPerMin:1000,sessionPerMin:1000}}),s=await serve(w);try{const cookies=[];for(let i=0;i<6;i++)cookies.push(await s.session({ip:'203.0.113.'+(20+i)}));
  const out=await Promise.all(Array.from({length:12},(_,i)=>s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(200+i)},{cookie:cookies[i%6]})));
  a.equal(out.filter(x=>x.status===200).length,5,'exactly the cap');a.equal(w.hits.provider,5);for(const x of out.filter(x=>x.status!==200)){a.equal(x.status,429);a.equal(x.body.reason,'budget_total');}a.equal(w.db.g.calls,5);
  // "restart": a brand-new handler/extractor over the same database still refuses
  const fresh=J.create({env:w.env,store:w.store,extractor:llm.createExtractor({enabled:true,apiKey:'k',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:1000,clientMinuteCap:1000,dailyCap:1000},{budgetStore:w.store,provider:async()=>{w.hits.provider++;return'{}';}}),now:()=>w.clock.t});
  const s2=http.createServer((q,r)=>fresh.understand(q,r));await new Promise(r=>s2.listen(0,'127.0.0.1',r));const port=s2.address().port;
  const again=await new Promise(res=>{const rq=http.request({host:'127.0.0.1',port,path:'/api/judge-understand',method:'POST',headers:{'Content-Type':'application/json',Origin:'http://127.0.0.1:'+port,Cookie:cookies[0]}},resp=>{let d='';resp.on('data',c=>d+=c);resp.on('end',()=>res({status:resp.statusCode,body:JSON.parse(d)}));});rq.end(JSON.stringify({kind:'transaction',text:'Ramesh 100',requestId:uid(300)}));});
  a.equal(again.status,429);a.equal(w.hits.provider,5);await new Promise(r=>s2.close(r));}finally{await s.close();}
 // dollar cap: worst case per call is reserved, so the cap stops BEFORE it is exceeded
 const cfgWorst=Math.ceil((llm.requestTokens({maxOutputTokens:300},'Ramesh 100'))*1+300*2),cap=cfgWorst*3+1;
 const w2=world({over:{usdCap:cap,globalPerMin:1000,sessionPerMin:1000}}),s2=await serve(w2);try{const c=await s2.session();let ok=0,last=null;for(let i=0;i<8;i++){const x=await s2.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(400+i)},{cookie:c});if(x.status===200)ok++;else last=x;}a.equal(ok,3);a.equal(last.body.reason,'budget_total');a.ok(w2.db.g.micro<=cap);}finally{await s2.close();}});
test('database trouble fails closed and never charges: reserve down/odd, create down, check down; settle failure keeps the reservation; actual usage reconciles; overage halts',async()=>{
 for(const [name,rpc] of [['reserve 500',['judge_reserve']],['create down',['judge_create_session']]]){const w=world({rpcDown:rpc}),s=await serve(w);try{
  if(name==='create down'){a.equal((await s.start({},{})).status,503);a.equal(w.db.sessions.size,0);}
  else{const cookie=await s.session();const r=await s.ask({kind:'transaction',text:'Ramesh 100'},{cookie});a.equal(r.status,503);a.deepEqual(r.body,{ok:false,reason:'unavailable'},'database trouble is never reported as an exhausted allowance');a.equal(w.hits.provider,0);a.equal(w.db.g.calls,0);a.equal(w.db.g.micro,0);}}finally{await s.close();}}
 const odd=world({rpcDown:Object.assign(['judge_reserve'],{odd:true})}),so=await serve(odd);try{const c=await so.session();const r=await so.ask({kind:'transaction',text:'Ramesh 100'},{cookie:c});a.equal(r.status,503);a.equal(odd.hits.provider,0);}finally{await so.close();}
 const chk=world({rpcDown:['judge_session_check']}),sc=await serve(chk);try{const c=await sc.session();const r=await sc.start({cookie:c},{});a.equal(r.status,503);}finally{await sc.close();}
 // settle failure: the answer still returns; the worst-case reservation stays recorded
 const w=world({settleDown:true,usage:{input:10,output:20}}),s=await serve(w);try{const c=await s.session();const r=await s.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie:c});a.equal(r.status,200);a.equal(r.body.decision,'propose');const row=w.db.res.get(uid(1));a.equal(row.status,'reserved','never settled');a.ok(w.db.g.micro>10+40,'the worst case stays charged');}finally{await s.close();}
 const w2=world({usage:{input:10,output:20}}),s2=await serve(w2);try{const c=await s2.session();await s2.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie:c});a.equal(w2.db.res.get(uid(1)).status,'settled');a.equal(w2.db.g.micro,10+40,'reconciled to actual usage');}finally{await s2.close();}
 const w3=world({usage:{input:99999,output:99999}}),s3=await serve(w3);try{const c=await s3.session();a.equal((await s3.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(1)},{cookie:c})).status,200);a.equal(w3.db.g.halted,true);a.equal((await s3.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(2)},{cookie:c})).body.reason,'budget_total');a.equal(w3.hits.provider,1);}finally{await s3.close();}
 const f=world({provider:async()=>{throw new Error('provider down');}}),sf=await serve(f);try{const c=await sf.session();const r=await sf.ask({kind:'transaction',text:'Ramesh 100',requestId:uid(9)},{cookie:c});a.equal(r.body.reason,'provider_error');a.equal(f.db.res.get(uid(9)).status,'reserved','unknown failure stays charged');}finally{await sf.close();}});
test('no user data in the budget database and no cloud/other-session access: only hashes, counts and money cross the RPC boundary; only judge RPCs are called; sessions are isolated',async()=>{
 const w=world(),s=await serve(w);try{const a1=await s.session({ip:'203.0.113.31'}),b1=await s.session({ip:'203.0.113.32'});const TEXT='SECRET-CUSTOMER-NAME-Priya 777 rupaye';
  await s.ask({kind:'transaction',text:'Ramesh 100 '+TEXT.slice(0,10),requestId:uid(1)},{cookie:a1});await s.ask({kind:'question',text:'tell me about '+TEXT.slice(0,20),requestId:uid(2)},{cookie:b1});
  const all=JSON.stringify(w.log.map(l=>l.body))+JSON.stringify([...w.db.sessions])+JSON.stringify([...w.db.res]);a.doesNotMatch(all,/Ramesh|Priya|SECRET|tell me|rupaye/,'no user text in any budget-database traffic or rows');
  for(const l of w.log){a.match(l.path,/^\/rest\/v1\/rpc\/judge_(create_session|session_check|revoke_session|reserve|settle)$/);a.equal(l.headers.apikey,SERVICE);}
  a.ok(!w.log.some(l=>/auth|shop_snapshots|llm_|owner/.test(l.path)),'no Supabase auth, owner tables, snapshots or owner budget');
  // session B's reservation cannot be settled or reused by session A
  const rid=uid(2);const hA=J.hashToken(a1.split('=')[1]),hB=J.hashToken(b1.split('=')[1]);a.equal(w.db.res.get(rid).th,hB);a.deepEqual(w.db.settle(hA,rid,1,false),{ok:false,reason:'unknown_request'});
  a.equal((await s.ask({kind:'transaction',text:'Ramesh 100',requestId:rid},{cookie:a1})).status,409,'another session cannot reuse its request id');}finally{await s.close();}});
test('the owner route is unchanged and the guest cookie opens nothing there; judge routes never accept an owner bearer',async()=>{
 const w=world(),s=await serve(w);try{const cookie=await s.session();const r=await s.call('/api/understand',{text:'Ramesh 100'},{cookie});a.equal(r.status,401,'guest cookie is not owner auth');a.equal(w.hits.provider,0);
  const b=await s.ask({kind:'transaction',text:'Ramesh 100'},{headers:{Authorization:'Bearer '+'x'.repeat(40)}});a.equal(b.status,401,'a bearer token is not a guest session');
  for(const f of ['understand-handler.js','supabase-auth.js','supabase-budget.js','api/understand.js','server.js']){const src=fs.readFileSync(path.join(__dirname,'..',f),'utf8');a.doesNotMatch(src,/judge/i,f+' has no judge code');}
  const owner=fs.readFileSync(path.join(__dirname,'..','understand-handler.js'),'utf8');a.match(owner,/accounts|bearerToken/);}finally{await s.close();}});
test('not configured: with no environment both judge routes answer 501 (after the free checks) and nothing is called',async()=>{
 const calls=[];const h=J.create({env:{},fetch:async(u)=>{calls.push(u);throw new Error('no');}});const s=http.createServer((q,r)=>q.url==='/s'?h.start(q,r):h.understand(q,r));await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;
 const go=(p,hd)=>new Promise(res=>{const rq=http.request({host:'127.0.0.1',port,path:p,method:'POST',headers:{'Content-Type':'application/json',Origin:'http://127.0.0.1:'+port,...hd}},resp=>{let d='';resp.on('data',c=>d+=c);resp.on('end',()=>res({status:resp.statusCode,body:JSON.parse(d)}));});rq.end('{}');});
 try{a.equal((await go('/s',{})).status,501);a.equal((await go('/u',{Cookie:'bk_judge='+'A'.repeat(43)})).status,501);a.deepEqual(calls,[]);
  for(const bad of [{BOLKHATA_JUDGE_IP_SALT:'short'},{BOLKHATA_JUDGE_ENABLED:'0'},{BOLKHATA_JUDGE_EXPIRES_AT:'not a date'}]){const h2=J.create({env:{...bad,BOLKHATA_JUDGE_ENABLED:bad.BOLKHATA_JUDGE_ENABLED||'1',BOLKHATA_JUDGE_SUPABASE_URL:URL_,BOLKHATA_JUDGE_SUPABASE_SERVICE_KEY:SERVICE,BOLKHATA_JUDGE_IP_SALT:bad.BOLKHATA_JUDGE_IP_SALT||SALT},fetch:async()=>{throw new Error('no');}});a.equal(h2.parts().ready,false,JSON.stringify(bad));}}finally{await new Promise(r=>s.close(r));}});
test('SQL draft: new tables/functions only, RLS on with no client policies, service-role-only execute, database-clock caps with the approved values, fails closed, no user text columns',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'..','supabase','judge-budget.sql'),'utf8'),code=sql.replace(/--.*$/gm,'');
 for(const t of ['judge_budget_global','judge_session','judge_reservation']){a.match(code,new RegExp('alter table public\\.'+t+' enable row level security'));a.match(code,new RegExp('revoke all on [^;]*public\\.'+t+'[^;]* from public, anon, authenticated'));}
 a.equal((code.match(/security definer/g)||[]).length,5);a.equal((code.match(/set search_path = public, pg_temp/g)||[]).length,5);
 for(const f of ['judge_create_session(text, text, int)','judge_session_check(text)','judge_revoke_session(text)','judge_reserve(text, uuid, bigint)','judge_settle(text, uuid, bigint, boolean)']){a.ok(code.includes('revoke all on function public.'+f+' from public, anon, authenticated'),f);a.ok(code.includes('grant execute on function public.'+f+' to service_role'),f);}
 a.doesNotMatch(code,/create policy|disable row level security|drop |truncate|grant [^;]* to (anon|authenticated|public)/i);a.doesNotMatch(code,/llm_budget|llm_reservation|shop_snapshots|owner_push|push_runtime|auth\.users/);
 for(const m of code.matchAll(/(?:alter table|insert into|update|create table if not exists) public\.(\w+)/g))a.ok(['judge_budget_global','judge_session','judge_reservation'].includes(m[1]),m[1]);
 a.match(code,/call_cap bigint not null default 300/);a.match(code,/usd_cap_micro bigint not null default 300000/);a.match(code,/expires_at timestamptz not null default '2026-12-13T18:30:00Z'/);a.match(code,/session_call_cap int not null default 30/);a.match(code,/session_per_minute int not null default 3/);a.match(code,/global_per_minute int not null default 10/);a.match(code,/ip_sessions_per_hour int not null default 6/);
 a.doesNotMatch(code.match(/create table if not exists public\.judge_session\([\s\S]*?\);/)[0],/\btext_|prompt|note|name|message|ip text|raw_ip/i);a.match(code,/ip_hash text not null check \(ip_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
 for(const fn of ['judge_reserve','judge_create_session','judge_session_check']){const body=code.slice(code.indexOf('function public.'+fn));a.match(body.slice(0,1800),/now\(\)/);}a.match(code,/now\(\) >= g\.expires_at/);a.match(code,/for update/);a.match(code,/duplicate_request/);});
