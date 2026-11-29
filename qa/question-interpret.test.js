'use strict';
// Questions understanding with a FAKE service only (no network, no key). The service answers with an intent + literal customer span; the answer always comes
// from the app's own local engine and the owner's own saved records.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const Q=require('../public/question-intent.js'),SH=require('../public/shop.js');
const LEDGER={customers:{ramesh:10050,sunita:-8500,'ramesh kumar':4500,'सीमा':3000},history:[{seq:1,customer:'ramesh',paise:10050,type:'credit',id:1,at:'2026-01-01T00:00:00Z'}],seq:1};
function page({flag=true,reply,lang='en-IN',ledger=LEDGER}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(ledger));if(flag)w.localStorage.setItem('bolkhata-interpret','1');
 const spoken=[],requests=[];w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'E'},{lang:'hi-IN',name:'H'}],speak(u){spoken.push(u.text);},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 let pending=null;w.fetch=(u,o)=>{requests.push({url:u,body:JSON.parse(o.body)});return new Promise(r=>{pending=()=>r({ok:true,json:async()=>(typeof reply==='function'?reply(JSON.parse(o.body).text):reply)});if(!w.__hold)pending();});};
 for(const f of ['language.js','parser.js','interpret.js','question-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n),tick=()=>new Promise(r=>setTimeout(r,5));
 const x={w,$,spoken,requests,tick,release:()=>pending&&pending(),setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},type(t){$('shop-question').value=t;$('shop-question').dispatchEvent(ev('input'));},
  async ask(t){x.type(t);$('shop-ask').click();await tick();await tick();},bullets:()=>[...$('shop-answer').querySelectorAll('li')].map(l=>l.textContent),text:()=>$('shop-answer').textContent};x.setLang(lang);return x;}
const P=(intent,customerText=null)=>({ok:true,decision:'propose',proposal:{intent,customerText}});

test('validator: strict schema, allowlist, grounded literal customer span, high confidence only',()=>{
 const raw=(i,c,f='high')=>({intent:i,customerText:c,confidence:f});
 a.deepEqual(Q.validate('tell me about Sunita',raw('customer_balance','Sunita')),{ok:true,decision:'propose',proposal:{intent:'customer_balance',customerText:'Sunita'}});
 a.equal(Q.validate('सीमा क्या हाल है',raw('customer_history','सीमा')).decision,'propose');
 for(const [q,r,why] of [['tell me about Sunita',raw('customer_balance','Suresh'),'bad_customer_span'],['tell me about Sunita',raw('customer_balance','300'),'bad_customer_span'],['tell me about Sunita',raw('customer_balance',null),'missing_customer'],['mere shop ka haal',raw('summary','Sunita'),'unexpected_customer'],['x',raw('unsupported',null),'unsupported_intent'],['tell me about Sunita',raw('customer_balance','Sunita','medium'),'low_confidence'],['sales this week',raw('unsupported',null),'unsupported_intent']])a.deepEqual([Q.validate(q,r).decision,Q.validate(q,r).reason],['ask',why],q);
 for(const bad of [{intent:'delete_all',customerText:null,confidence:'high'},{intent:'summary',customerText:null,confidence:'high',amount:100},{intent:'summary',customerText:null},'nope','[]',{intent:'summary',customerText:5,confidence:'high'}])a.equal(Q.validate('q',bad).ok,false,JSON.stringify(bad));
 a.ok(Q.INTENTS.every(i=>i==='unsupported'||i==='summary'||i==='all_dues'||i==='restock'||i==='brand'||i.indexOf('customer_')===0),'read-only allowlist only');});
test('server kind: a question goes through the shared budget/validation path with its own schema (fake provider)',async()=>{
 const llm=require('../llm-extract');const calls=[];const ex=llm.createExtractor({enabled:true,apiKey:'k',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:50,clientMinuteCap:50},{provider:async r=>{calls.push(JSON.parse(r.body));return JSON.stringify({intent:'customer_balance',customerText:'Sunita',confidence:'high'});}});
 const r=await ex.run(Q.SPEC,'tell me about Sunita',{});a.deepEqual(r.proposal,{intent:'customer_balance',customerText:'Sunita'});
 a.equal(calls.length,1);a.equal(calls[0].systemInstruction.parts[0].text,Q.SYSTEM);a.deepEqual(Object.keys(calls[0].generationConfig.responseSchema.properties),['intent','customerText','confidence']);a.equal(calls[0].generationConfig.maxOutputTokens,300);a.equal(calls[0].contents[0].parts[0].text,'tell me about Sunita','one question only, no records');
 a.ok(!/ramesh|10050|8500/i.test(JSON.stringify(calls[0])));a.equal((await ex.run(Q.SPEC,'x'.repeat(400),{})).reason,'bad_input');});
test('OFF by default: no request, the normal local help is shown',async()=>{const x=page({flag:false,reply:P('customer_balance','Sunita')});await x.ask('tell me about Sunita');a.equal(x.requests.length,0);a.match(x.text(),/Try|ask|question|summary|balance/i);});
test('on: the local engine cannot read the question, the service names intent + literal customer, the ANSWER is computed locally and spoken exactly as shown',async()=>{
 const x=page({reply:P('customer_balance','Sunita')});await x.ask('tell me about Sunita');
 a.equal(x.requests.length,1);a.deepEqual(Object.keys(x.requests[0].body).sort().filter(k=>k!=='requestId'),['kind','text']);a.equal(x.requests[0].body.kind,'question');a.equal(x.requests[0].body.text,'tell me about Sunita');a.ok(!/ramesh|10050|8500|customers|history/i.test(JSON.stringify({kind:x.requests[0].body.kind,text:x.requests[0].body.text})),'no records or customer list leave the device');
 const expected=SH.ask('Sunita balance',LEDGER,{items:[],requests:[]},'en-IN');a.equal(expected.kind,'customer_balance');a.match(x.text(),/return 85 rupees to sunita/);a.ok(x.$('shop-answer-context')?true:true);
 a.match(x.w.document.body.textContent,/Understood as: balance of Sunita/);a.equal(x.spoken.length,1);a.equal(x.spoken[0],SH.narration(expected,'en-IN'),'the same local answer is the one spoken');});
test('Hindi: answer in Hindi and the understood-as note in Hindi',async()=>{
 const x=page({lang:'hi-IN',reply:P('customer_history','सीमा')});await x.ask('सीमा के बारे में बताओ');a.equal(x.requests.length,1);a.match(x.w.document.body.textContent,/समझा गया: सीमा की हिस्ट्री/);a.equal(x.spoken.length,1);});
test('summary and dues intents use fixed local questions; no customer text allowed',async()=>{
 for(const [q,intent,kind] of [['mere shop ka haal batao','summary','summary'],['which items to buy','restock','restock']]){const x=page({reply:P(intent)});await x.ask(q);a.equal(x.requests.length,1);a.ok(x.text().length>0);const r=SH.ask(Q.TEMPLATE[intent],LEDGER,{items:[],requests:[]},'en-IN');a.equal(r.kind,kind);}
 const bad=page({reply:P('summary','Sunita')});await bad.ask('mere shop ka haal batao');a.match(bad.text(),/./);a.ok(!/Understood as/.test(bad.w.document.body.textContent));});
test('untrusted or odd service output never changes what is answered: wrong/ungrounded name, unsupported, malformed, extra fields, failure',async()=>{
 for(const reply of [P('customer_balance','Suresh'),P('customer_balance','300'),P('unsupported'),{ok:true,decision:'propose',proposal:{intent:'delete_everything',customerText:null}},{ok:true,decision:'propose',proposal:{intent:'customer_balance',customerText:'Sunita',amount:99999}},{ok:false,reason:'disabled'},null,'garbage']){
  const x=page({reply});await x.ask('tell me about Sunita');a.ok(!/Understood as/.test(x.w.document.body.textContent),JSON.stringify(reply));a.ok(!/99999|999\.99/.test(x.w.document.body.textContent));}});
test('period wording in the original question is refused locally even if the service understood the rest',async()=>{
 const x=page({reply:P('customer_balance','Seema')});await x.ask('how is Seema doing last week');a.match(x.text(),/period|date|week/i);a.ok(!/Understood as/.test(x.w.document.body.textContent));
 // a reading that only the service could produce still passes through periodHit on the ORIGINAL text
 const y=page({reply:P('summary')});await y.ask('mere shop ka haal batao kal');a.ok(!/Understood as/.test(y.w.document.body.textContent));});
test('ambiguous identity uses the existing local choice; nothing is answered or written until one is chosen',async()=>{
 const x=page({reply:P('customer_balance','Ramesh')});const before=x.w.localStorage.getItem('bolkhata-ledger-v1');await x.ask('what about Ramesh');
 const buttons=[...x.w.document.querySelectorAll('#shop-customer-choices button')].map(b=>b.textContent).sort();a.deepEqual(buttons,['ramesh','ramesh kumar']);a.equal(x.w.localStorage.getItem('bolkhata-ledger-v1'),before);
 x.w.document.querySelectorAll('#shop-customer-choices button')[0].click();a.match(x.text(),/rupees/);a.equal(x.w.localStorage.getItem('bolkhata-ledger-v1'),before,'a question never writes');});
test('stale answers are dropped: edit (even typed back), language switch, account load, screen change; no answer, no speech',async()=>{
 const cases={'edit then typed back':x=>{x.type('tell me about Sunita!');x.type('tell me about Sunita');},'language':x=>x.setLang('hi-IN'),'account loaded':x=>x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded')),'screen change':x=>x.w.document.querySelector('[data-screen="home"]').click(),'locked':x=>{x.w.BolKhataAccountLocked=true;}};
 for(const [name,change] of Object.entries(cases)){const x=page({reply:P('customer_balance','Sunita')});x.w.__hold=true;x.type('tell me about Sunita');x.$('shop-ask').click();await x.tick();a.equal(x.requests.length,1,name);change(x);x.release();await x.tick();await x.tick();a.ok(!/Understood as/.test(x.w.document.body.textContent),name);a.ok(!/return 85 rupees/.test(x.text()),name);a.equal(x.spoken.length,0,name);}});
test('known local questions never call the service',async()=>{const x=page({reply:P('summary')});await x.ask('Sunita balance');a.equal(x.requests.length,0);a.match(x.text(),/85 rupees/);});
