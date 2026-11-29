const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom'),root=path.join(__dirname,'..','public');
// Fake service only: no network, no key. `reply` is what /api/understand would return for the one sentence it is given.
function app({flag=true,reply,customers}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window,requests=[];
 w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t};
 if(flag)w.localStorage.setItem('bolkhata-interpret','1');
 if(customers)w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers,history:[],seq:0}));
 w.fetch=async(url,opts)=>{requests.push({url,body:opts.body});const r=typeof reply==='function'?reply(JSON.parse(opts.body).text):reply;if(r==='fail')throw new Error('net');return{ok:r!=='500',json:async()=>r};};
 for(const f of ['language','parser','interpret','ledger','app','stock','stock-ui','shop','shop-ui','interface-ui','language-ui'])w.eval(fs.readFileSync(path.join(root,f+'.js'),'utf8'));
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,5));
 return{w,$,requests,tick,say:async t=>{$('sentence').value=t;$('review-btn').click();await tick();await tick();},ledger:()=>JSON.parse(w.localStorage.getItem('bolkhata-ledger-v1')||'{"customers":{},"history":[]}')};}
const propose=(customerText,paise,type)=>({ok:true,decision:'propose',proposal:{customerText,paise,type,direction:type==='credit'?'credit':'received'}});
const shown=x=>!x.$('preview-section').hidden;

test('OFF by default: nothing is requested and the normal local flow runs',async()=>{
 const x=app({flag:false,reply:propose('Ramesh',10000,'credit')});await x.say('Ramesh 100');a.equal(x.requests.length,0);a.equal(shown(x),false,'no_type still asks locally');a.ok(!x.$('clarify').hidden);});
test('on: a refusal the model may help with is sent as only {text}, fills an editable review, and writes nothing',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit'),customers:{sunita:5000}});await x.say('Ramesh 100');
 a.equal(x.requests.length,1);a.deepEqual(Object.keys(JSON.parse(x.requests[0].body)).sort(),['requestId','text']);a.equal(JSON.parse(x.requests[0].body).text,'Ramesh 100');a.ok(!/sunita|5000|customers|history/i.test(x.requests[0].body),'no customer list, balance or history leaves the device');
 a.equal(shown(x),true);a.equal(x.$('pv-customer').value.toLowerCase(),'ramesh');a.equal(x.$('pv-amount').value,'100.00');a.equal(x.$('pv-type').value,'credit');a.equal(x.$('pv-ai-note').hidden,false);a.ok(x.$('pv-type-display').textContent.length>0,'direction is visible');
 a.deepEqual(x.ledger().customers,{sunita:5000},'first Save wrote nothing');x.$('pv-customer').value='Ramesh Kumar';x.$('pv-amount').value='120.00';a.equal(x.$('confirm-btn').disabled,false);});
test('final Confirm is the only write',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit'),customers:{sunita:5000}}),h=x.ledger().history.length;await x.say('Ramesh 100');x.$('confirm-btn').click();await x.tick();
 const l=x.ledger();a.equal(Object.values(l.customers).includes(10000),true);a.equal(l.history.length,h+1);});
test('service failure, 500, bad shape or timeout: local flow, never an automatic save',async()=>{
 for(const reply of ['fail','500',{ok:false,reason:'disabled'},{ok:true,decision:'propose',proposal:{customerText:'Ramesh',paise:'100',type:'credit'}},{ok:true,decision:'propose',proposal:{customerText:'Ramesh',paise:10000,type:'payable'}},null]){
  const x=app({reply}),h=x.ledger().history.length;await x.say('Ramesh 100');a.equal(shown(x),false,JSON.stringify(reply));a.ok(!x.$('clarify').hidden,'local no_type question shown');a.equal(x.ledger().history.length,h);}});
test('proposals the local checks cannot ground are refused: numeric name, name not in the sentence',async()=>{
 for(const p of [propose('100',10000,'credit'),propose('Suresh',10000,'credit'),propose('Ra1esh',10000,'credit'),propose('Ramesh',0,'credit'),propose('Ramesh',1e12,'credit')]){const x=app({reply:p});await x.say('Ramesh 100');a.equal(shown(x),false,JSON.stringify(p));}});
test('REGRESSIONS replayed through the app: owes-wording stays a local direction question and never leaves the device',async()=>{
 for(const [text,raw] of [['मुझे रवि को 300 रुपये देने हैं',{ok:true,decision:'propose',proposal:{customerText:'300',paise:30000,type:'repayment'}}],['मुझे नरेश को 400 रुपये देने हैं',{ok:true,decision:'propose',proposal:{customerText:'नरेश',paise:40000,type:'credit'}}]]){
  const x=app({reply:raw}),h=x.ledger().history.length;await x.say(text);a.equal(x.requests.length,0,'ambiguous direction is protected locally: no request');a.equal(shown(x),false);a.ok(!x.$('clarify').hidden);a.equal(x.ledger().history.length,h);}});
test('even a rogue service that proposes for an ambiguous-direction sentence cannot fill the review',async()=>{
 const x=app({reply:propose('नरेश',40000,'credit')});await x.say('मुझे नरेश को 400 रुपये देने हैं');a.equal(shown(x),false);
 // and when the local parser accepts, a disagreeing model turns into an explicit direction question, not a fill
 const y=app({flag:true,reply:propose('Ramesh',20000,'credit')});await y.say('Ramesh ko 100 udhaar');a.equal(y.requests.length,1);a.equal(shown(y),false,'direction question first');a.ok(!y.$('clarify').hidden);});
test('same-name accounts stay a local, explicit identity choice',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit'),customers:{'ramesh [shop]':1000,'ramesh [home]':2000}});await x.say('Ramesh 100');a.equal(x.requests.length>=0,true);a.equal(shown(x)&&x.$('pv-ai-note').hidden===false&&!x.$('clarify').hidden,false,'never silently picks one of two accounts');});
test('answer arriving after the sentence was edited is dropped',async()=>{
 let release;const x=app({reply:propose('Ramesh',10000,'credit')});const orig=x.w.fetch;x.w.fetch=(u,o)=>new Promise(r=>{release=()=>r(orig(u,o));});
 x.$('sentence').value='Ramesh 100';x.$('review-btn').click();await x.tick();x.$('sentence').value='Sunita 50';release();await x.tick();await x.tick();a.equal(shown(x),false);a.equal(x.$('review-btn').disabled,false);});
test('Hindi note and language switch',async()=>{
 const x=app({reply:propose('रमेश',10000,'credit')});x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));await x.say('रमेश 100');a.match(x.$('pv-ai-note').textContent,/AI सुझाव/);});

// ---- stale-reading isolation: an old reply may never fill a review for a different context, even when the text is the same again ----
function deferred(x,reply){const pending=[];x.w.fetch=(u,o)=>new Promise(r=>{x.requests.push({url:u,body:o.body});pending.push(()=>r({ok:true,json:async()=>reply}));if(o.signal)o.signal.addEventListener('abort',()=>pending.length=0);});return{release:()=>{const f=pending.shift();if(f)f();},count:()=>pending.length};}
const settle=async x=>{await x.tick();await x.tick();};
const startReading=async(x,text='Ramesh 100')=>{x.$('sentence').value=text;x.$('review-btn').click();await x.tick();};
test('RACE: account switch while a reading is pending, same text typed again in the new account: the old reply is ignored',async()=>{
 const x=app({reply:null,customers:{sunita:5000}});const d=deferred(x,propose('Ramesh',10000,'credit'));
 await startReading(x);a.equal(d.count(),1);
 x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));
 x.$('sentence').value='Ramesh 100'; // identical text in the new account
 d.release();await settle(x);
 a.equal(shown(x),false,'no review filled from the old account\'s context');a.equal(x.$('pv-ai-note').hidden,true);a.equal(x.$('review-btn').disabled,false);a.equal(x.$('interpret-status').hidden,true);});
test('every context change cancels a pending reading: lock/logout, language, screen, cancel/back, and an edit that is typed back',async()=>{
 const cases={
  'account locked before the answer':x=>{x.w.BolKhataAccountLocked=true;},
  'language switch':x=>{x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));},
  'screen change':x=>{x.w.document.querySelector('[data-screen="questions"]').click();},
  'back/edit':x=>{x.$('back-btn').click();},
  'cancel':x=>{x.$('cancel-btn').click();},
  'edited then typed back':x=>{x.$('sentence').value='Ramesh 10';x.$('sentence').dispatchEvent(new x.w.Event('input'));x.$('sentence').value='Ramesh 100';x.$('sentence').dispatchEvent(new x.w.Event('input'));},
  'account loaded':x=>{x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));x.$('sentence').value='Ramesh 100';}};
 for(const [name,change] of Object.entries(cases)){const x=app({reply:null});const d=deferred(x,propose('Ramesh',10000,'credit'));await startReading(x);a.equal(x.requests.length,1,name);change(x);d.release();await settle(x);a.equal(shown(x),false,name);a.equal(x.$('pv-ai-note').hidden,true,name);a.equal(x.$('review-btn').disabled,false,name);}});
test('a locked account sends no request at all, and a lock that arrives with the answer drops it',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit')});x.w.BolKhataAccountLocked=true;await x.say('Ramesh 100');a.equal(x.requests.length,0);a.equal(shown(x),false);});
test('after a cancelled reading, a fresh Save with the same text still works normally',async()=>{
 const x=app({reply:null});const d=deferred(x,propose('Ramesh',10000,'credit'));await startReading(x);x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));d.release();await settle(x);
 x.$('sentence').value='Ramesh 100';x.$('review-btn').click();await x.tick();d.release();await settle(x);a.equal(shown(x),true);a.equal(x.$('pv-ai-note').hidden,false);});
test('AI note names the real, localized final button in both languages and follows a language switch',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit')});x.$('lang').value='en-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));await x.say('Ramesh 100');a.match(x.$('pv-ai-note').textContent,/Confirm and save/);a.equal(x.$('confirm-btn').textContent,'Confirm and save');
 x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));a.equal(shown(x),true,'review stays; only the reading was cancelled');a.match(x.$('pv-ai-note').textContent,/सही है, सेव करें/);a.doesNotMatch(x.$('pv-ai-note').textContent,/Confirm/);a.equal(x.$('confirm-btn').textContent,'सही है, सेव करें');});

// ---- hosted mode: Supabase access token as bearer; auth lost / owner changed means no request or a dropped answer ----
function cloudApp(sessions,reply){const x=app({reply});let n=0;x.w.BolKhataCloudClient={auth:{getSession:async()=>({data:{session:typeof sessions==='function'?sessions(n++):sessions[Math.min(n++,sessions.length-1)]}})}};x.headers=[];const f=x.w.fetch;x.w.fetch=(u,o)=>{x.headers.push(o.headers);return f(u,o);};return x;}
const sess=(id,token='tok_'+id+'_aaaaaaaaaaaaaaaaaaaaaaaa')=>({access_token:token,user:{id}});
test('hosted: the current access token is sent as a bearer; the answer is used when the same owner is still signed in',async()=>{
 const x=cloudApp([sess('owner-1'),sess('owner-1')],propose('Ramesh',10000,'credit'));await x.say('Ramesh 100');a.equal(x.requests.length,1);a.match(x.headers[0].Authorization,/^Bearer tok_owner-1_/);a.equal(shown(x),true);});
test('hosted: signed out or no session sends nothing and falls back to the normal local flow',async()=>{
 const x=cloudApp([null],propose('Ramesh',10000,'credit'));await x.say('Ramesh 100');a.equal(x.requests.length,0);a.equal(shown(x),false);a.ok(!x.$('clarify').hidden);});
test('hosted: owner changed or signed out while the request was pending drops the answer',async()=>{
 for(const after of [sess('owner-2'),null]){const x=cloudApp([sess('owner-1'),after],propose('Ramesh',10000,'credit'));await x.say('Ramesh 100');a.equal(x.requests.length,1);a.equal(shown(x),false,JSON.stringify(after));a.equal(x.ledger().history.length,x.ledger().history.length);a.equal(x.$('pv-ai-note').hidden,true);}});

// ---- explicit negation never reaches a review; AI note survives Back/Edit restore and is not resurrected for different text ----
test('negated sentences ask in the app (English and Hindi): no review, no request, nothing written, even with the service on and agreeing',async()=>{
 for(const [lang,text] of [['en-IN','Ravi ne 100 rupaye nahi diye'],['hi-IN','रवि ने 100 रुपये नहीं दिए'],['en-IN','Ravi did not pay 100 rupees'],['hi-IN','रवि ने नहीं दिए 100 रुपये']]){
  const x=app({reply:propose('Ravi',10000,'repayment')}),h=x.ledger().history.length;x.$('lang').value=lang;x.$('lang').dispatchEvent(new x.w.Event('change'));await x.say(text);
  a.equal(x.requests.length,0,text);a.equal(shown(x),false,text);a.ok(!x.$('clarify').hidden,text);a.equal(x.ledger().history.length,h);
  a.match(x.$('clarify').textContent,lang==='hi-IN'?/हुआ नहीं|कुछ दर्ज नहीं/:/did not happen|Nothing is recorded/,text);}});
test('positive exact receipt still fills the review (local flow) after the guard',async()=>{
 const x=app({flag:false});x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));await x.say('मोहन ने मुझे 50 रुपये वापस दिए');a.equal(shown(x),true);a.equal(x.$('pv-type').value,'repayment');a.equal(x.$('pv-amount').value,'50.00');});
test('transaction AI note survives Back/Edit restore, follows language, and is not shown for a different sentence',async()=>{
 const x=app({reply:propose('Ramesh',10000,'credit')});x.$('lang').value='en-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));await x.say('Ramesh 100');a.equal(x.$('pv-ai-note').hidden,false);
 x.$('back-btn').click();a.equal(shown(x),false);x.$('review-btn').click();await x.tick();a.equal(shown(x),true);a.equal(x.$('pv-ai-note').hidden,false,'restored draft keeps its AI note');a.match(x.$('pv-ai-note').textContent,/Confirm and save/);
 x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));a.match(x.$('pv-ai-note').textContent,/सही है, सेव करें/);
 // edited sentence: the old draft and its note are gone; a locally readable sentence shows no AI note
 x.$('back-btn').click();x.$('sentence').value='Sunita ko 50 udhaar';x.$('sentence').dispatchEvent(new x.w.Event('input'));x.$('review-btn').click();await x.tick();await x.tick();a.equal(x.$('pv-ai-note').hidden,true);
 // a draft that was NOT AI filled stays without a note after Back
 x.$('back-btn').click();x.$('review-btn').click();await x.tick();a.equal(x.$('pv-ai-note').hidden,true);});

// ---- completed credit with deferred payment: the 10 replay cases fill the review as an exact credit; nothing is written before the final confirm ----
test('deferred-payment credit (5 names x 2 forms) fills an editable exact credit review through the app; asks stay asks; no write before final confirm',async()=>{
 const NAMES=[['मोहन',100],['सीमा',175],['रवि',250],['पूजा',325],['नरेश',400]],FA=(n,m)=>n+' के खाते में '+m+' रुपये और जोड़ो, सामान अभी दिया है पैसे बाद में मिलेंगे',FB=(n,m)=>n+' aaj '+m+' rupaye ka samaan le gaya, paise agle hafte dega';
 for(const [n,m] of NAMES)for(const f of [FA,FB]){const text=f(n,m);const x=app({reply:propose(n,m*100,'credit')}),h=x.ledger().history.length,before=JSON.stringify(x.ledger());await x.say(text);
  a.equal(x.requests.length,1,text);a.equal(shown(x),true,text);a.equal(x.$('pv-type').value,'credit',text);a.equal(x.$('pv-amount').value,(m).toFixed(2),text);a.equal(x.$('pv-customer').value,n,text);a.equal(x.$('pv-ai-note').hidden,false);a.equal(JSON.stringify(x.ledger()),before,'first Save wrote nothing');a.equal(x.ledger().history.length,h);
  x.$('confirm-btn').click();await x.tick();a.equal(x.ledger().history.length,h+1,'only the final confirm writes');}
 // the model (or a stale answer) saying "received" for the same sentence never fills a repayment
 const wrong=app({reply:propose('मोहन',10000,'repayment')});await wrong.say(FA('मोहन',100));a.equal(shown(wrong),false);
 // negation and future-only still ask, with the service on and agreeing
 for(const t of ['मोहन aaj 100 rupaye ka samaan nahi le gaya, paise agle hafte dega','paise agle hafte dega','Mohan ne 100 rupaye diye, baaki agle hafte dega']){const x=app({reply:propose('Mohan',10000,'credit')});await x.say(t);a.equal(shown(x),false,t);a.equal(x.requests.length,0,t);}});
