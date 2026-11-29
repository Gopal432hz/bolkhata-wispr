'use strict';
// New installs start EMPTY (no injected sample). The only way to clear ledger+stock is the explicit, confirmed reset in Settings. Fake data only; no provider.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const LEDGER={customers:{ramesh:10050,sunita:-8500},history:[{id:'h1',seq:1,customer:'ramesh',paise:10050,type:'credit',note:'x',dueDate:'',at:'2026-11-29T00:00:00.000Z',undone:false},{id:'h2',seq:2,customer:'sunita',paise:8500,type:'repayment',note:'y',dueDate:'',at:'2026-11-29T00:00:00.000Z',undone:false}],seq:2};
const STOCK={nextId:3,items:[{id:1,item:'aata',brand:'',pack:'',quantity:'',note:'n',done:false}],requests:[{id:2,brand:'Maggi',item:'',pack:'',count:2,note:'n'}]};
const OTHER={'bolkhata-reminders-v1':JSON.stringify([{text:'call',date:'2026-12-01',done:false}]),'bolkhata-voice-engine':'local','bolkhata-interpret':'1','bolkhata-account-mode':'1','sb-test-auth-token':'{"access_token":"fake"}','bolkhata-llm-budget':'{"calls":3}'};
const PAY0=JSON.stringify({schema:1,nextN:1,reminders:[]}),PAY1=JSON.stringify({schema:1,nextN:2,reminders:[{id:'p1',khata:'ramesh',due:'2026-12-01',paise:5000}]});
const WINDOWS=[];require('node:test').after(()=>WINDOWS.forEach(w=>{try{w.close();}catch(e){/* ignore */}}));
function page({storage={},lang='en-IN',account=false,locked=false}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};WINDOWS.push(w);
 for(const [k,v] of Object.entries(storage))w.localStorage.setItem(k,v);
 const cancels=[];w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){cancels.push(1);}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 let hold=false,release=null,reqs=0;w.fetch=(u,o)=>{if(String(u).includes('understand')){reqs++;return new Promise(r=>{release=()=>r({ok:true,json:async()=>({ok:true,decision:'propose',proposal:{customerText:'Ramesh',paise:10000,type:'credit',direction:'credit'}})});if(!hold)release();});}return Promise.resolve({ok:true,json:async()=>({})});};
 if(account){w.BolKhataAccountMode=true;}if(locked)w.BolKhataAccountLocked=true;
 for(const f of ['language.js','parser.js','interpret.js','question-intent.js','stock-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','payment-reminders.js','payment-reminders-ui.js','interpret-optin-ui.js','settings-ui.js','reset-ui.js','interface-ui.js','language-ui.js'])try{w.eval(fs.readFileSync(path.join(root,f),'utf8'));}catch(e){if(!/payment-reminders/.test(f))throw e;}
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,5));
 return {w,$,tick,cancels,reqs:()=>reqs,hold(){hold=true;},release:()=>release&&release(),get:k=>w.localStorage.getItem(k),snapshot(){const o={};for(let i=0;i<w.localStorage.length;i++){const k=w.localStorage.key(i);o[k]=w.localStorage.getItem(k);}return o;},setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));}};}
function pg(o){const x=page(o);x.setLang((o&&o.lang)||'en-IN');return x;}
const LISTS=['customer-list','history-list','all-customer-balances','stock-list','brand-list'];const lists=x=>LISTS.map(id=>x.$(id)?x.$(id).textContent:'').join(' ');
const FULL=Object.assign({'bolkhata-ledger-v1':JSON.stringify(LEDGER),'bolkhata-stock-v1':JSON.stringify(STOCK),'bolkhata-payment-reminders-v1':PAY0},OTHER);

test('a NEW install starts empty: no injected sample ledger or stock, nothing on screen, nothing written, still empty after reload',()=>{
 const x=pg();a.equal(x.get('bolkhata-ledger-v1'),null,'nothing is written on first load');a.equal(x.get('bolkhata-stock-v1'),null);
 a.doesNotMatch(lists(x),/demo: |ramesh|sunita/i,'no sample customers or notes');
 const src=fs.readFileSync(path.join(root,'app.js'),'utf8');a.doesNotMatch(src,/seedDemo/);a.equal(x.w.document.getElementById('reset-btn'),null,'the old reset-to-sample button is gone');
 const y=pg({storage:x.snapshot()});a.equal(y.get('bolkhata-ledger-v1'),null);a.doesNotMatch(lists(y),/demo: |ramesh|sunita/i);});
test('loading never wipes: existing records, other keys and the account stay exactly as they were across reloads',()=>{
 const x=pg({storage:FULL});const before=x.snapshot();const y=pg({storage:before});a.deepEqual(y.snapshot(),before);a.equal(y.get('bolkhata-ledger-v1'),FULL['bolkhata-ledger-v1']);});
test('Settings shows the clear control with plain explanation in both languages; nothing is cleared by opening or cancelling',()=>{
 const x=pg({storage:FULL});a.ok(x.$('reset-card').closest('#settings-section'));a.equal(x.$('reset-title').textContent,'Clear ledger and stock');a.match(x.$('reset-help').textContent,/login account, reminders and settings are not touched/);a.match(x.$('reset-help').textContent,/cannot be undone/);
 x.setLang('hi-IN');a.equal(x.$('reset-title').textContent,'खाता-बही और स्टॉक खाली करें');a.match(x.$('reset-help').textContent,/वापस नहीं किया जा सकता/);x.setLang('en-IN');
 const before=x.snapshot();x.$('reset-open').click();a.equal(x.$('reset-confirm-panel').hidden,false);a.match(x.$('reset-summary').textContent,/2 customer\(s\), 2 ledger entries, 1 stock item\(s\) and 1 brand request\(s\)/);a.equal(x.$('reset-open').hidden,true);
 x.setLang('hi-IN');a.match(x.$('reset-summary').textContent,/2 ग्राहक, 2 एंट्री, 1 स्टॉक सामान और 1 ब्रांड अनुरोध/);a.equal(x.$('reset-confirm').textContent,'हां, खाली करें');
 x.$('reset-cancel').click();a.equal(x.$('reset-confirm-panel').hidden,true);a.equal(x.$('reset-open').hidden,false);a.deepEqual(x.snapshot(),before,'cancel changes nothing');});
test('explicit reset clears ONLY ledger and stock; every other key (reminders, voice/AI/account settings, auth, budget) is byte-identical; reload stays empty',async()=>{
 const x=pg({storage:FULL});const before=x.snapshot();x.$('reset-open').click();x.$('reset-confirm').click();
 const after=x.snapshot();a.equal(after['bolkhata-ledger-v1'],JSON.stringify({customers:{},history:[],seq:0}));a.equal(after['bolkhata-stock-v1'],JSON.stringify({nextId:1,items:[],requests:[]}));
 for(const k of Object.keys(before))if(!['bolkhata-ledger-v1','bolkhata-stock-v1'].includes(k))a.equal(after[k],before[k],k+' untouched');a.deepEqual(Object.keys(after).sort(),Object.keys(before).sort(),'no key added or removed');
 a.match(x.$('reset-result').textContent,/Cleared the ledger and stock on this device\. Everything else was left as it was\./);a.equal(x.$('reset-confirm-panel').hidden,true);
 a.match(lists(pg({storage:before})),/ramesh/i,'control: the lists do show records when they exist');a.doesNotMatch(lists(x),/ramesh|sunita|aata|maggi/i,'screens reloaded from the empty records');
 const y=pg({storage:after});a.deepEqual(y.snapshot(),after,'reload: still empty, nothing re-created');a.doesNotMatch(lists(y),/ramesh|sunita|demo: /i);
 const src=fs.readFileSync(path.join(root,'reset-ui.js'),'utf8');a.doesNotMatch(src,/localStorage\.clear|\.clear\(\)|auth\.|signOut|delete /,'no wholesale clear, sign-out or delete');a.equal((src.match(/removeItem\(/g)||[]).length,1,'removeItem exists only inside the rollback helper');a.match(src,/function restore\(k, v\)[^}]*removeItem/);a.deepEqual([...src.matchAll(/localStorage\.setItem\((\w+(?:\.\w+)?)/g)].map(m=>m[1]),['k','KEYS.ledger','KEYS.stock'],'writes: only the two record keys, plus the rollback helper that restores those same two keys');});test('Hindi: the same flow and result message',()=>{
 const x=pg({storage:FULL,lang:'hi-IN'});x.$('reset-open').click();x.$('reset-confirm').click();a.match(x.$('reset-result').textContent,/खाली कर दिए गए। बाकी सब वैसा ही है/);a.equal(x.get('bolkhata-reminders-v1'),OTHER['bolkhata-reminders-v1']);});
test('payment reminders depend on ledger customers: the reset is BLOCKED with an actionable choice; nothing is deleted or corrupted',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=pg({storage:Object.assign({},FULL,{'bolkhata-payment-reminders-v1':PAY1}),lang});const before=x.snapshot();x.$('reset-open').click();
  a.equal(x.$('reset-blocked-panel').hidden,false);a.equal(x.$('reset-confirm-panel').hidden,true);a.match(x.$('reset-blocked-text').textContent,lang==='en-IN'?/1 payment reminder\(s\) refer to customers in this ledger\. Nothing was cleared\. Remove those payment reminders on the Reminders screen first/:/1 भुगतान रिमाइंडर इस खाता-बही के ग्राहकों से जुड़े हैं। कुछ खाली नहीं हुआ/);
  a.ok(x.$('reset-confirm').offsetParent===null||x.$('reset-confirm-panel').hidden,'no confirm button is offered');x.$('reset-open-reminders').click();a.equal(x.$('reminder-section').classList.contains('page-hidden'),false,'the button opens the Reminders screen');a.deepEqual(x.snapshot(),before,'nothing changed');}});
test('records changed while the question was open: confirm refuses and asks again; locked account refuses; unreadable records refuse; already-empty says so',()=>{
 const x=pg({storage:FULL});x.$('reset-open').click();x.w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(Object.assign({},LEDGER,{seq:3})));const mid=x.snapshot();x.$('reset-confirm').click();a.deepEqual(x.snapshot(),mid);a.match(x.$('reset-result').textContent,/records changed while this question was open/);
 const l=pg({storage:FULL,locked:true});const lb=l.snapshot();l.$('reset-open').click();a.equal(l.$('reset-confirm-panel').hidden,true);a.match(l.$('reset-result').textContent,/Sign in first/);a.deepEqual(l.snapshot(),lb);
 const bad=pg({storage:Object.assign({},FULL,{'bolkhata-stock-v1':'{broken'})});const bb=bad.snapshot();bad.$('reset-open').click();a.match(bad.$('reset-result').textContent,/cannot be read/);a.deepEqual(bad.snapshot(),bb);
 const e=pg({storage:{'bolkhata-ledger-v1':JSON.stringify({customers:{},history:[],seq:0})}});e.$('reset-open').click();a.match(e.$('reset-result').textContent,/already empty/);});
test('reset cancels pending AI reading, voice and answers: a late AI answer cannot fill a review after the reset',async()=>{
 const x=pg({storage:Object.assign({},FULL,{'bolkhata-interpret':'1'})});x.hold();x.$('sentence').value='Ramesh 100';x.$('review-btn').click();await x.tick();a.equal(x.reqs(),1);
 const c0=x.cancels.length;x.$('reset-open').click();x.$('reset-confirm').click();x.release();await x.tick();await x.tick();
 a.equal(x.$('preview-section').hidden,true,'no review filled after the reset');a.equal(x.$('review-btn').disabled,false);a.ok(x.cancels.length>c0,'speech cancelled');a.equal(x.get('bolkhata-ledger-v1'),JSON.stringify({customers:{},history:[],seq:0}));});
test('a screen change closes an open confirmation; nothing runs without pressing the confirm button',()=>{
 const x=pg({storage:FULL});const before=x.snapshot();x.$('reset-open').click();a.equal(x.$('reset-confirm-panel').hidden,false);x.w.document.querySelector('[data-screen="ledger"]').click();a.equal(x.$('reset-confirm-panel').hidden,true);a.deepEqual(x.snapshot(),before);});

// ---- transactional two-key write ----
function failing(x,rules){ // rules: function(key,value,n,realSet) -> throw to fail; counts writes per page
 const proto=Object.getPrototypeOf(x.w.localStorage);const real=proto.setItem;let n=0;x.writes=[];
 proto.setItem=function(k,v){n++;x.writes.push(k);rules(k,v,n,x.w.__after);return real.call(this,k,v);};x.restoreSet=()=>{proto.setItem=real;};return x;}
function events(x){x.ev=[];for(const n of ['bolkhata-updated','bolkhata-account-loaded'])x.w.document.addEventListener(n,()=>x.ev.push(n));return x;}
test('first write fails: nothing changed, no save/reload event, other keys untouched, clear message',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=pg({storage:FULL,lang});events(x);x.$('reset-open').click();const before=x.snapshot();failing(x,(k)=>{if(k==='bolkhata-ledger-v1')throw new Error('quota');});
  x.$('reset-confirm').click();x.restoreSet();a.deepEqual(x.snapshot(),before,'ledger, stock and every other key unchanged');a.deepEqual(x.ev,[],'no cloud-save or reload event after a failed reset');
  a.match(x.$('reset-result').textContent,lang==='en-IN'?/put back exactly as they were\. Nothing was changed and nothing was sent to your account/:/ठीक वैसे ही वापस रख दिए गए जैसे थे/);a.equal(x.$('reset-confirm-panel').hidden,true);}});
test('second write fails: the already-cleared ledger is restored byte-for-byte; no event; nothing sent',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=pg({storage:FULL,lang});events(x);x.$('reset-open').click();const before=x.snapshot();failing(x,(k)=>{if(k==='bolkhata-stock-v1')throw new Error('quota');});
  x.$('reset-confirm').click();const writes=x.writes.slice();x.restoreSet();a.deepEqual(writes,['bolkhata-ledger-v1','bolkhata-stock-v1','bolkhata-ledger-v1','bolkhata-stock-v1'],'ledger written, stock write failed, both keys put back (only the two record keys are ever written)');a.deepEqual(x.snapshot(),before);a.equal(x.get('bolkhata-ledger-v1'),FULL['bolkhata-ledger-v1']);a.equal(x.get('bolkhata-stock-v1'),FULL['bolkhata-stock-v1']);a.deepEqual(x.ev,[]);
  a.match(x.$('reset-result').textContent,lang==='en-IN'?/put back exactly as they were/:/वापस रख दिए गए/);}});
test('an absent key is rolled back to absent, not to an invented empty value',()=>{
 const st=Object.assign({},FULL);delete st['bolkhata-stock-v1'];const x=pg({storage:st});events(x);x.$('reset-open').click();const before=x.snapshot();failing(x,(k)=>{if(k==='bolkhata-stock-v1')throw new Error('quota');});x.$('reset-confirm').click();x.restoreSet();a.deepEqual(x.snapshot(),before);a.equal(x.get('bolkhata-stock-v1'),null);a.deepEqual(x.ev,[]);});
test('rollback itself fails: a clear, actionable partial-state error; still no save/reload event; other keys untouched',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=pg({storage:FULL,lang});events(x);x.$('reset-open').click();const before=x.snapshot();
  failing(x,(k,v,n)=>{if(k==='bolkhata-stock-v1')throw new Error('quota');if(k==='bolkhata-ledger-v1'&&n>=3)throw new Error('quota during rollback');});
  x.$('reset-confirm').click();x.restoreSet();const t=x.$('reset-result').textContent;a.match(t,lang==='en-IN'?/may now be partly cleared\. Reload this page and check the Ledger and Stock screens.*restore them from your account backup under Photos \/ backup\. Nothing was sent to your account/:/आधा खाली हो सकता है। यह पेज दोबारा खोलें.*बैकअप से वापस लाएं/);a.doesNotMatch(t,/put back exactly|ठीक वैसे ही वापस/,'never claims a clean rollback');
  a.deepEqual(x.ev,[],'the cloud is not told about a half-cleared state');for(const k of Object.keys(before))if(!['bolkhata-ledger-v1','bolkhata-stock-v1'].includes(k))a.equal(x.get(k),before[k],k+' untouched');a.equal(x.$('reset-result').hidden,false);}});
test('malformed stored values are refused as unreadable and NEVER erased (customers null, history/stock/payment shapes, bad balances, wrong types)',()=>{
 const bad={'customers null':{'bolkhata-ledger-v1':'{"customers":null,"history":[],"seq":0}'},'customers array':{'bolkhata-ledger-v1':'{"customers":[],"history":[],"seq":0}'},'history object':{'bolkhata-ledger-v1':'{"customers":{},"history":{},"seq":0}'},'history items not objects':{'bolkhata-ledger-v1':'{"customers":{},"history":[1,2],"seq":0}'},'fractional balance':{'bolkhata-ledger-v1':'{"customers":{"a":1.5},"history":[],"seq":0}'},'string balance':{'bolkhata-ledger-v1':'{"customers":{"a":"100"},"history":[],"seq":0}'},'ledger json null':{'bolkhata-ledger-v1':'null'},'ledger array':{'bolkhata-ledger-v1':'[]'},'ledger number':{'bolkhata-ledger-v1':'5'},
  'stock items null':{'bolkhata-stock-v1':'{"items":null,"requests":[]}'},'stock requests string':{'bolkhata-stock-v1':'{"items":[],"requests":"x"}'},'stock array':{'bolkhata-stock-v1':'[]'},'stock broken json':{'bolkhata-stock-v1':'{x'},'stock nextId text':{'bolkhata-stock-v1':'{"items":[],"requests":[],"nextId":"7"}'},
  'payment reminders object':{'bolkhata-payment-reminders-v1':'{"reminders":{}}'},'payment null':{'bolkhata-payment-reminders-v1':'null'},'payment broken':{'bolkhata-payment-reminders-v1':'}'}};
 for(const [name,over] of Object.entries(bad)){const x=pg({storage:Object.assign({},FULL,over)});events(x);const before=x.snapshot();let threw=null;try{x.$('reset-open').click();}catch(e){threw=e;}
  a.equal(threw,null,name+' does not throw');a.match(x.$('reset-result').textContent,/cannot be read or have an unexpected shape/,name);a.equal(x.$('reset-confirm-panel').hidden,true,name);a.equal(x.$('reset-blocked-panel').hidden,true,name);a.deepEqual(x.snapshot(),before,name+': nothing erased');a.deepEqual(x.ev,[]);}
 // values that changed to malformed between the question and the confirm are caught at confirm too
 const x=pg({storage:FULL});x.$('reset-open').click();x.w.localStorage.setItem('bolkhata-stock-v1','{"items":null,"requests":[]}');const mid=x.snapshot();x.$('reset-confirm').click();a.deepEqual(x.snapshot(),mid);
 // well-formed minimal shapes are accepted
 const ok=pg({storage:{'bolkhata-ledger-v1':'{"customers":{"a":100},"history":[]}','bolkhata-stock-v1':'{"items":[],"requests":[]}'}});ok.$('reset-open').click();a.equal(ok.$('reset-confirm-panel').hidden,false);});

// ---- account mode against the REAL sync engine contract (window.BolKhataAutoAccount.engine, #auto-status, bolkhata-updated, bolkhata-account-v2-<owner>) ----
const OWNER='owner-1';
const SNAP={'bolkhata-ledger-v1':JSON.stringify(LEDGER),'bolkhata-stock-v1':JSON.stringify(STOCK),'bolkhata-reminders-v1':'[]','bolkhata-payment-reminders-v1':PAY0};
const EMPTY_L=JSON.stringify({customers:{},history:[],seq:0}),EMPTY_S=JSON.stringify({nextId:1,items:[],requests:[]});
async function accountPage({lang='en-IN',write,remote,storage={}}={}){
 const x=pg({storage,lang,account:true});const w=x.w;
 for(const f of ['account-state.js','snapshot.js','account-merge.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const cloud={rev:1,payload:Object.assign({},SNAP),writes:[]};x.cloud=cloud;
 const fetchRemote=async()=>remote?remote(cloud):{revision:cloud.rev,payload:cloud.payload};
 const wr=write||(async(owner,rev,payload)=>{cloud.writes.push({owner,rev,payload});cloud.rev=rev+1;cloud.payload=payload;return {revision:rev+1};});
 const E=w.BolKhataAccountState.engine(w.localStorage,w.BolKhataSnapshot.valid,w.BolKhataSnapshot.restore,w.BolKhataMerge.snapshots);
 const status=x.$('auto-status');let timer=null;
 // same wiring as account-auto-ui.js: bolkhata-updated -> E.changed() -> status text -> flush; flush -> status text by result
 async function flush(){const r=await E.flush(wr,fetchRemote);status.textContent=r.status==='saved'?'Saved to your private account. Revision '+(r.revision||E.state().revision)+'.':r.status==='conflict'?'Another device changed this account. Your pending copy is safe here.':r.status==='pending'?'Saved on this device. Cloud upload pending'+(r.error?': '+r.error:'.'):'Account ready.';return r;}
 w.BolKhataAutoAccount={flush,open:async()=>{},engine:E};x.E=E;x.flush=flush;
 w.document.addEventListener('bolkhata-updated',()=>{if(!E.owner())return;E.changed();status.textContent='Saved on this device. Uploading to your account...';clearTimeout(timer);timer=setTimeout(flush,20);});
 await E.open(OWNER,fetchRemote);w.document.dispatchEvent(new w.Event('bolkhata-account-loaded'));
 x.cacheKey='bolkhata-account-v2-'+OWNER;x.state=()=>E.state();x.sleep=ms=>new Promise(r=>setTimeout(r,ms));return x;}
test('contract: the sync module exposes the engine and status selector this reset relies on',()=>{
 const src=fs.readFileSync(path.join(root,'account-auto-ui.js'),'utf8');a.match(src,/window\.BolKhataAutoAccount=\{flush:flush,open:open,engine:E\}/);a.match(src,/\$\('auto-status'\)\.textContent=/);a.match(src,/document\.addEventListener\('bolkhata-updated',function\(\)\{if\(!E\.owner\(\)\|\|window\.BolKhataAccountLocked\)return;try\{E\.changed\(\)/);
 const st=fs.readFileSync(path.join(root,'account-state.js'),'utf8');a.match(st,/return 'bolkhata-account-v2-'\+owner/);a.match(st,/return \{open:open,changed:changed,flush:flush,close:close,adopt:adopt,acceptCloud:acceptCloud,state:state,suspend:suspend,owner:function\(\)\{return active;\}\}/);
 a.match(fs.readFileSync(path.join(root,'index.html'),'utf8'),/id="auto-status"/);});
test('account reset, upload succeeds: truthful pending first, then "uploaded" only once the engine\'s uploaded copy is the cleared copy; cloud received the cleared snapshot',async()=>{
 for(const lang of ['en-IN','hi-IN']){const x=await accountPage({lang});a.equal(x.state().dirty,false);x.$('reset-open').click();a.equal(x.$('reset-account-note').hidden,false);x.$('reset-confirm').click();
  a.equal(x.state().dirty,true,'the engine saw the change');a.match(x.$('reset-account-status').textContent,lang==='en-IN'?/Uploading the cleared copy.*old online copy still exists/:/अपलोड हो रही है.*पुरानी ऑनलाइन कॉपी बनी रहती है/);a.equal(x.$('reset-retry').hidden,false);
  await x.sleep(900);a.equal(x.state().dirty,false);a.equal(x.state().base['bolkhata-ledger-v1'],EMPTY_L);a.equal(x.state().base['bolkhata-stock-v1'],EMPTY_S);a.equal(x.cloud.writes.length,1);a.equal(x.cloud.writes[0].payload['bolkhata-ledger-v1'],EMPTY_L);
  a.match(x.$('reset-account-status').textContent,lang==='en-IN'?/Done: your online account copy is cleared too \(revision 2\)/:/ऑनलाइन खाते की कॉपी भी खाली हो गई \(संस्करण 2\)/);a.equal(x.$('reset-retry').hidden,true);a.match(x.$('auto-status').textContent,/Saved to your private account\. Revision 2/);
  a.equal(x.get('bolkhata-reminders-v1'),'[]');a.equal(x.get('sb-test-auth-token'),null);}});
test('upload fails (network): stays PENDING with the old online copy named, then "still uploading" with a Retry button; retry succeeds',async()=>{
 let fail=true;const x=await accountPage({write:async(o,rev,payload)=>{if(fail)throw new Error('network down');x.cloud.writes.push({rev,payload});x.cloud.rev=rev+1;return {revision:rev+1};}});
 x.$('reset-open').click();x.$('reset-confirm').click();await x.sleep(900);a.equal(x.state().dirty,true,'still pending');a.match(x.$('auto-status').textContent,/Cloud upload pending: network down/);a.match(x.$('reset-account-status').textContent,/Uploading the cleared copy/);a.doesNotMatch(x.$('reset-account-status').textContent,/Done:/);
 const real=x.w.Date.now;x.w.Date.now=()=>real()+9000;await x.sleep(600);a.match(x.$('reset-account-status').textContent,/Still uploading\. The old online copy still exists/);a.equal(x.$('reset-retry').hidden,false);
 fail=false;x.$('reset-retry').click();await x.sleep(300);a.match(x.$('reset-account-status').textContent,/Done: your online account copy is cleared too/);a.equal(x.state().dirty,false);x.w.Date.now=real;});
test('offline is reported as offline-pending, not as done',async()=>{
 const x=await accountPage({write:async()=>{throw new Error('offline');}});Object.defineProperty(x.w.navigator,'onLine',{value:false,configurable:true});x.$('reset-open').click();x.$('reset-confirm').click();await x.sleep(700);a.match(x.$('reset-account-status').textContent,/You seem to be offline\. The cleared copy will upload when you are back online; until then the old online copy still exists/);a.doesNotMatch(x.$('reset-account-status').textContent,/Done:/);});
test('another device changed the account: the engine ends in CONFLICT, nothing is overwritten, the status says so, and a second reset is blocked until it is resolved',async()=>{
 const other=JSON.parse(SNAP['bolkhata-ledger-v1']);other.history.push({id:'h9',seq:3,customer:'ramesh',paise:500,type:'credit',note:'z',dueDate:'',at:'2026-11-29T01:00:00.000Z',undone:false});other.customers.ramesh+=500;other.seq=3;
 const x=await accountPage({write:async()=>({conflict:true}),remote:(()=>{let n=0;return async()=>n++===0?{revision:1,payload:SNAP}:{revision:2,payload:Object.assign({},SNAP,{'bolkhata-ledger-v1':JSON.stringify(other)})};})()});
 x.$('reset-open').click();x.$('reset-confirm').click();await x.sleep(900);const st=x.state();a.equal(st.conflict,true);a.match(x.$('reset-account-status').textContent,/Not uploaded: another device changed this account\. Nothing was overwritten and the old online copy still exists/);a.doesNotMatch(x.$('reset-account-status').textContent,/Done:/);
 a.equal(x.get('bolkhata-ledger-v1'),EMPTY_L,'the cleared copy stays on this device, the other device\'s records are not silently restored');a.equal(JSON.parse(x.get(x.cacheKey)).conflict,true);
 x.w.localStorage.setItem('bolkhata-ledger-v1',SNAP['bolkhata-ledger-v1']);x.$('reset-open').click();a.equal(x.$('reset-blocked-panel').hidden,false);a.match(x.$('reset-blocked-text').textContent,/unresolved sync conflict/);a.equal(x.$('reset-open-reminders').textContent,'Open account and backup');x.$('reset-open-reminders').click();a.equal(x.$('photo-section').classList.contains('page-hidden'),false,'leads to Photos / backup');});
test('no stale cloud restore: after a reset whose upload did not finish, reopening the account (reload) restores the CLEARED pending copy, not the old cloud copy; if the cloud also changed, the merge refuses and keeps the cleared copy',async()=>{
 const x=await accountPage({write:async()=>{throw new Error('network down');}});x.$('reset-open').click();x.$('reset-confirm').click();await x.sleep(400);const cache=x.get(x.cacheKey);a.equal(JSON.parse(cache).dirty,true);
 // reload: new page with the same storage; the cloud still holds the OLD records at the same revision
 const y=pg({storage:x.snapshot(),account:true});for(const f of ['account-state.js','snapshot.js','account-merge.js'])y.w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const E=y.w.BolKhataAccountState.engine(y.w.localStorage,y.w.BolKhataSnapshot.valid,y.w.BolKhataSnapshot.restore,y.w.BolKhataMerge.snapshots);const r=await E.open(OWNER,async()=>({revision:1,payload:SNAP}));
 a.equal(r.status,'pending');a.equal(y.get('bolkhata-ledger-v1'),EMPTY_L,'the old cloud ledger did not come back');a.equal(y.get('bolkhata-stock-v1'),EMPTY_S);
 const z=pg({storage:x.snapshot(),account:true});for(const f of ['account-state.js','snapshot.js','account-merge.js'])z.w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const E2=z.w.BolKhataAccountState.engine(z.w.localStorage,z.w.BolKhataSnapshot.valid,z.w.BolKhataSnapshot.restore,z.w.BolKhataMerge.snapshots);const changed=JSON.parse(SNAP['bolkhata-ledger-v1']);changed.history.push({id:'h8',seq:3,customer:'ramesh',paise:100,type:'credit',note:'q',dueDate:'',at:'2026-11-29T02:00:00.000Z',undone:false});changed.customers.ramesh+=100;changed.seq=3;
 const r2=await E2.open(OWNER,async()=>({revision:2,payload:Object.assign({},SNAP,{'bolkhata-ledger-v1':JSON.stringify(changed)})}));a.equal(r2.status,'conflict');a.equal(z.get('bolkhata-ledger-v1'),EMPTY_L,'conflict keeps the cleared copy for review; the cloud copy is not silently applied');});
test('account states that refuse the reset: signed out, account still opening, no engine in account mode; device-only mode needs no account',()=>{
 const l=pg({storage:FULL,account:true,locked:true});l.$('reset-open').click();a.match(l.$('reset-result').textContent,/Sign in first/);
 const o=pg({storage:FULL,account:true});const b=o.snapshot();o.$('reset-open').click();a.match(o.$('reset-result').textContent,/account is still opening/);a.deepEqual(o.snapshot(),b);
 const d=pg({storage:FULL});d.$('reset-open').click();d.$('reset-confirm').click();a.match(d.$('reset-account-status').hidden?'':d.$('reset-account-status').textContent,/^$/,'device-only mode shows no account status');a.equal(d.$('reset-result').textContent.includes('Cleared the ledger and stock'),true);});
