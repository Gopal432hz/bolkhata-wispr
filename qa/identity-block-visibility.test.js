const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function app(recognize=true,pre){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};let current,spoken=[];if(pre)pre(w);if(recognize)w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{this.aborted=true};};w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'test'},{lang:'hi-IN',name:'test-hi'}],speak:u=>spoken.push(u.text),cancel:()=>{}};w.SpeechSynthesisUtterance=function(t){this.text=t;};['parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js'].forEach(f=>w.eval(fs.readFileSync(path.join(root,f),'utf8')));return {w,$:id=>w.document.getElementById(id),rec:()=>current,spoken,hear:t=>current.onresult({results:[[{transcript:t}]]})};}
const led=x=>JSON.parse(x.w.localStorage.getItem('bolkhata-ledger-v1')),raw=x=>x.w.localStorage.getItem('bolkhata-ledger-v1');
function review(x,s){x.$('lang').value='en-IN';x.$('sentence').value=s;x.$('review-btn').click();}
function editName(x,n){x.$('pv-customer').value=n;x.$('pv-customer').dispatchEvent(new x.w.Event('input'));}
test('blank identity choice: final Save shows inline reason, focuses the choice, writes nothing; explicit existing then saves once',()=>{
 const x=app();review(x,'geeta ne 100 rupaye diye');editName(x,'ramesh kumar');x.$('pv-due-date').value='2026-11-30';
 a.equal(x.$('identity-choice').hidden,false);a.equal(x.$('identity-action').value,'');
 const before=raw(x);x.$('confirm-btn').click();
 a.equal(raw(x),before,'zero writes');a.equal(x.$('confirm-error').hidden,false);a.match(x.$('confirm-error').textContent,/Choose whether this is the existing customer or a separate person/);a.match(x.$('confirm-error').textContent,/Nothing was saved/);
 a.equal(x.$('identity-error').hidden,false);a.equal(x.w.document.activeElement,x.$('identity-action'));a.equal(x.$('confirm-btn').disabled,false);a.equal(x.$('preview-section').hidden,false);a.equal(x.$('identity-action').value,'','identity never preselected');
 x.$('identity-action').value='existing';x.$('identity-action').dispatchEvent(new x.w.Event('change'));a.equal(x.$('confirm-error').hidden,true);a.equal(x.$('identity-error').hidden,true);
 const n=led(x).history.length;x.$('confirm-btn').click();x.$('confirm-btn').click();
 a.equal(led(x).customers['ramesh kumar'],-5500);a.equal(led(x).history.length,n+1,'single write');a.equal(x.$('confirm-error').hidden,true);x.w.close();});
test('identity labels distinguish existing account from new account',()=>{const x=app();const t=[...x.$('identity-action').options].map(o=>o.textContent).join('|');a.match(t,/Existing account: add to this name's saved balance/);a.match(t,/New account: create a separate entry; previous balance is not added/);a.doesNotMatch(t,/Separate person/);x.w.close();});
test('separate person without label: inline reason, focus on label, no write; label then saves under labelled key',()=>{
 const x=app();review(x,'geeta ne 100 rupaye diye');editName(x,'ramesh kumar');x.$('identity-action').value='separate';x.$('identity-action').dispatchEvent(new x.w.Event('change'));
 const before=raw(x);x.$('confirm-btn').click();
 a.equal(raw(x),before);a.match(x.$('confirm-error').textContent,/label for the separate person/);a.equal(x.$('identity-error').hidden,false);a.equal(x.w.document.activeElement,x.$('identity-label'));
 x.$('identity-label').value='street 2';x.$('identity-label').dispatchEvent(new x.w.Event('input'));a.equal(x.$('confirm-error').hidden,true);
 const n=led(x).history.length;x.$('confirm-btn').click();x.$('confirm-btn').click();
 a.equal(led(x).customers['ramesh kumar [street 2]'],-10000);a.equal(led(x).customers['ramesh kumar'],4500,'existing balance untouched');a.equal(led(x).history.length,n+1);x.w.close();});
test('existing labelled separate name is refused with visible reason and no write',()=>{
 const x=app();review(x,'geeta ne 100 rupaye diye');editName(x,'ramesh kumar');x.$('identity-action').value='separate';x.$('identity-label').value='street 2';x.$('confirm-btn').click();
 const mid=raw(x);x.$('pv-customer').dispatchEvent(new x.w.Event('input'));
 // ledger now has the labelled key; second review of the same labelled choice must be refused visibly
 review(x,'geeta ne 50 rupaye diye');editName(x,'ramesh kumar');x.$('identity-action').value='separate';x.$('identity-label').value='street 2';x.$('confirm-btn').click();
 a.match(x.$('confirm-error').textContent,/already exists/);a.equal(x.$('confirm-error').hidden,false);a.equal(raw(x),mid);a.equal(x.w.document.activeElement,x.$('identity-label'));x.w.close();});
test('uncertain-name checkbox: unchecked Save shows inline reason, focuses checkbox, no write; ticking then saves once',()=>{
 const x=app();review(x,'omi ne 50 rupaye diye');a.equal(x.$('entry-name-check').hidden,false);
 const before=raw(x);x.$('confirm-btn').click();
 a.equal(raw(x),before);a.equal(x.$('confirm-error').hidden,false);a.match(x.$('confirm-error').textContent,/tick the box/);a.match(x.$('confirm-error').textContent,/Nothing was saved/);a.equal(x.w.document.activeElement,x.$('entry-name-confirmed'));
 x.$('entry-name-confirmed').checked=true;x.$('entry-name-confirmed').dispatchEvent(new x.w.Event('change'));a.equal(x.$('confirm-error').hidden,true);
 const n=led(x).history.length;x.$('confirm-btn').click();x.$('confirm-btn').click();a.equal(led(x).history.length,n+1);x.w.close();});
