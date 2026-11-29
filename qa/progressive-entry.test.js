const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function app(recognize=true,pre){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};let current,spoken=[];if(pre)pre(w);if(recognize)w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{this.aborted=true};};w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'test'},{lang:'hi-IN',name:'test-hi'}],speak:u=>spoken.push(u.text),cancel:()=>{}};w.SpeechSynthesisUtterance=function(t){this.text=t;};['parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js'].forEach(f=>w.eval(fs.readFileSync(path.join(root,f),'utf8')));return {w,$:id=>w.document.getElementById(id),rec:()=>current,spoken,hear:t=>current.onresult({results:[[{transcript:t}]]})};}
const raw=x=>x.w.localStorage.getItem('bolkhata-ledger-v1'),led=x=>JSON.parse(raw(x));
const vis=x=>({entry:!x.$('entry-section').hidden&&!x.$('entry-section').classList.contains('page-hidden'),conf:!x.$('preview-section').hidden&&!x.$('preview-section').classList.contains('page-hidden')});
function one(x){const v=vis(x);a.equal(v.entry!==v.conf||(x.$('entry-section').hidden&&x.$('preview-section').hidden),true,'never both panels');a.equal(!x.$('entry-section').hidden&&!x.$('preview-section').hidden,false);}
function start(x,s){x.$('lang').value='en-IN';x.$('sentence').value=s;x.$('review-btn').click();}
function edit(x,id,v,ev='input'){x.$(id).value=v;x.$(id).dispatchEvent(new x.w.Event(ev));}
test('initial state: entry panel visible, confirmation hidden',()=>{const x=app();a.equal(x.$('entry-section').hidden,false);a.equal(x.$('preview-section').hidden,true);a.ok(x.$('back-btn'));one(x);x.w.close();});
test('Save opens confirmation only: entry hidden, zero ledger writes',()=>{const x=app();const before=raw(x);start(x,'geeta ne 100 rupaye diye');a.equal(x.$('entry-section').hidden,true);a.equal(x.$('preview-section').hidden,false);a.equal(raw(x),before);one(x);x.w.close();});
test('Back/Edit returns the same draft; unchanged sentence reopens preserved review edits; final Confirm saves edited values once and returns fresh entry',()=>{
 const x=app();const before=raw(x);start(x,'ramesh kumar ne 20 rupaye diye');
 edit(x,'pv-amount','35');edit(x,'pv-due-date','2026-12-05','change');edit(x,'pv-type','credit','change');x.$('identity-action').value='existing';x.$('identity-action').dispatchEvent(new x.w.Event('change'));
 x.$('back-btn').click();
 a.equal(x.$('entry-section').hidden,false);a.equal(x.$('preview-section').hidden,true);a.equal(x.$('sentence').value,'ramesh kumar ne 20 rupaye diye','same draft sentence');a.equal(raw(x),before,'Back writes nothing');one(x);
 x.$('review-btn').click();
 a.equal(x.$('preview-section').hidden,false);a.equal(x.$('entry-section').hidden,true);a.equal(x.$('pv-amount').value,'35');a.equal(x.$('pv-due-date').value,'2026-12-05');a.equal(x.$('pv-type').value,'credit');a.equal(x.$('identity-action').value,'existing');a.equal(x.$('pv-customer').value,'ramesh kumar');a.equal(raw(x),before);
 const n=led(x).history.length;x.$('confirm-btn').click();x.$('confirm-btn').click();
 a.equal(led(x).customers['ramesh kumar'],8000);a.equal(led(x).history.length,n+1,'persisted once');
 a.equal(x.$('entry-section').hidden,false);a.equal(x.$('preview-section').hidden,true);a.equal(x.$('sentence').value,'','fresh entry');
 x.$('review-btn').click();a.equal(x.$('preview-section').hidden,true,'no stale draft reopens after save');x.w.close();});
test('changed sentence rebuilds the review and resets identity and edits',()=>{
 const x=app();start(x,'ramesh kumar ne 20 rupaye diye');edit(x,'pv-amount','35');x.$('identity-action').value='existing';x.$('back-btn').click();
 x.$('sentence').value='ramesh kumar ne 30 rupaye diye';x.$('review-btn').click();
 a.equal(x.$('pv-amount').value,'30.00');a.equal(x.$('identity-action').value,'','identity reset, never preselected');a.equal(x.$('preview-section').hidden,false);x.w.close();});
test('sentence edited then restored to the same text still counts as unchanged; any difference rebuilds',()=>{
 const x=app();start(x,'geeta ne 100 rupaye diye');edit(x,'pv-amount','90');x.$('back-btn').click();
 x.$('sentence').value='geeta ne 100 rupaye diye ';x.$('review-btn').click();a.equal(x.$('pv-amount').value,'100.00','trailing space is a changed sentence: rebuilt');x.w.close();});
test('Cancel discards the draft; reviewing the same sentence rebuilds from the parse',()=>{
 const x=app();start(x,'geeta ne 100 rupaye diye');edit(x,'pv-amount','90');x.$('cancel-btn').click();a.equal(x.$('entry-section').hidden,false);a.equal(x.$('preview-section').hidden,true);
 x.$('review-btn').click();a.equal(x.$('pv-amount').value,'100.00');x.w.close();});
test('language toggle keeps the draft in confirmation and across Back/Edit',()=>{
 const x=app();start(x,'ramesh kumar ne 20 rupaye diye');edit(x,'pv-amount','35');x.$('identity-action').value='existing';
 x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));a.equal(x.$('pv-amount').value,'35');a.equal(x.$('identity-action').value,'existing');a.equal(x.$('preview-section').hidden,false);one(x);
 x.$('back-btn').click();x.$('lang').value='en-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));a.equal(x.$('entry-section').hidden,false);
 x.$('review-btn').click();a.equal(x.$('pv-amount').value,'35');a.equal(x.$('identity-action').value,'existing');a.equal(x.$('preview-section').hidden,false);x.w.close();});
test('tab navigation and browser history discard unsaved draft and never resave',()=>{const x=app();const before=raw(x);start(x,'geeta ne 100 rupaye diye');edit(x,'pv-amount','90');for(const name of ['ledger','questions','home'])x.w.document.querySelector('[data-screen="'+name+'"]').click();a.equal(x.$('preview-section').hidden,true);a.equal(x.$('sentence').value,'');a.equal(x.$('pv-amount').value,'');a.equal(raw(x),before);for(const name of ['ledger','home'])x.w.dispatchEvent(new x.w.PopStateEvent('popstate',{state:{bolkhataScreen:name}}));a.equal(x.$('preview-section').hidden,true);a.equal(raw(x),before);x.w.close();});
