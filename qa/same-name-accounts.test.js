'use strict';
// Same-name accounts: stable keys "base [label]" with separate balances; explicit chooser, never auto-selected or merged.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const FIVE={'ramesh kumar [chai]':12345,'ramesh kumar [gali2]':-5000,'ramesh kumar [doodh]':0,'ramesh kumar [shop 500]':77700,'ramesh kumar [naya]':250};
function seed(customers){return JSON.stringify({customers,history:[],seq:0});}
function page(lang,customers){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',seed(customers));let current;w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{};};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,raw:()=>w.localStorage.getItem('bolkhata-ledger-v1'),led:()=>JSON.parse(w.localStorage.getItem('bolkhata-ledger-v1')),
  setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},typeText(t){$('sentence').value=t;$('sentence').dispatchEvent(ev('input'));},
  set(id,v,e='input'){$(id).value=v;$(id).dispatchEvent(ev(e));},picks:()=>[...$('clarify').querySelectorAll('button.clarify-pick')],
  ask(t){x.typeText(t);$('review-btn').click();}};x.setLang(lang);return x;}
const ORDER=Object.keys(FIVE).sort((p,q)=>p.localeCompare(q));const S='ramesh kumar ne 100 rupaye diye 2026-12-05';
test('five same-name labelled accounts: ambiguous name shows an exact chooser with balances, no auto selection, zero writes',()=>{
 const x=page('en-IN',FIVE),before=x.raw();x.ask(S);
 a.equal(x.$('preview-section').hidden,true);a.equal(x.raw(),before);a.equal(x.$('review-btn').hidden,true,'initial Save hidden while choosing');
 const t=x.picks().map(b=>b.textContent);a.equal(t.length,6);
 a.deepEqual(t.slice(0,5),['ramesh kumar [chai] — Rs123.45 due from this customer','ramesh kumar [doodh] — settled','ramesh kumar [gali2] — shop owes Rs50.00','ramesh kumar [naya] — Rs2.50 due from this customer','ramesh kumar [shop 500] — Rs777.00 due from this customer']);
 a.equal(t[5],'New account: separate entry with its own label');a.equal(x.$('clarify').firstChild.textContent,'This name matches more than one saved account. Choose the account for this entry, or start a New account. Nothing is saved yet.');x.w.close();});
test('each candidate targets only its own account with the same parsed amount, type, date and note; one write, double click safe',()=>{
 for(const [i,key] of ORDER.entries()){const x=page('en-IN',FIVE),before=x.led();x.ask(S);x.picks()[i].click();
  a.equal(x.$('preview-section').hidden,false);a.equal(x.$('pv-customer').value,key);a.equal(x.$('identity-action').value,'existing');a.equal(x.$('pv-amount').value,'100.00');a.equal(x.$('pv-type').value,'repayment');a.equal(x.$('pv-due-date').value,'2026-12-05');a.equal(x.$('pv-original').textContent,S);a.deepEqual(x.led(),before,'zero writes before final');
  x.$('confirm-btn').click();x.$('confirm-btn').click();const after=x.led();
  for(const k of Object.keys(FIVE))a.equal(after.customers[k],k===key?FIVE[k]-10000:FIVE[k],k);
  a.equal(after.history.length,1);a.equal(after.history[0].customer,key);a.equal(after.history[0].note,S);x.w.close();}});
test('New account path: separate person needs a non-empty label, duplicate label blocked, old balances untouched, sixth account opens at zero',()=>{
 const x=page('en-IN',FIVE),before=x.led();x.ask(S);x.picks()[5].click();
 a.equal(x.$('identity-action').value,'separate');a.equal(x.$('pv-customer').value,'ramesh kumar');a.match(x.$('pv-readback').textContent,/^ramesh kumar \[label required\]: now settled\. After saving: shop owes Rs100\.00\.$/);
 x.$('confirm-btn').click();a.deepEqual(x.led(),before);a.match(x.$('confirm-error').textContent,/Type a label/);a.equal(x.w.document.activeElement,x.$('identity-label'));
 x.set('identity-label','CHAI');x.$('confirm-btn').click();a.deepEqual(x.led(),before);a.match(x.$('confirm-error').textContent,/already exists/);
 x.set('identity-label','sabzi');x.$('confirm-btn').click();x.$('confirm-btn').click();const after=x.led();
 for(const k of Object.keys(FIVE))a.equal(after.customers[k],FIVE[k]);a.equal(after.customers['ramesh kumar [sabzi]'],-10000);a.equal(Object.keys(after.customers).length,6);a.equal(after.customers['ramesh kumar'],undefined,'no unlabelled account');a.equal(after.history.length,1);x.w.close();});
test('exact base key with labelled siblings never bypasses the choice; base is one explicit candidate',()=>{
 const c=Object.assign({'ramesh kumar':4500},FIVE),x=page('en-IN',c),before=x.raw();x.ask(S);
 a.equal(x.$('preview-section').hidden,true);a.equal(x.raw(),before);a.equal(x.picks().length,7);a.equal(x.picks()[0].textContent,'ramesh kumar — Rs45.00 due from this customer');
 x.picks()[0].click();a.equal(x.$('pv-customer').value,'ramesh kumar');a.equal(x.$('identity-action').value,'existing');x.$('confirm-btn').click();const after=x.led();a.equal(after.customers['ramesh kumar'],-5500);for(const k of Object.keys(FIVE))a.equal(after.customers[k],FIVE[k]);x.w.close();});
test('only-labelled siblings with one sibling still require an explicit choice; exact labelled name in the sentence needs the identity confirmation',()=>{
 const x=page('en-IN',{'ramesh kumar [chai]':1000}),before=x.raw();x.ask(S);a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,2);a.equal(x.raw(),before);
 const y=page('en-IN',FIVE);y.ask('ramesh kumar [chai] ne 100 rupaye diye');a.equal(y.$('pv-customer').value,'ramesh kumar [chai]');a.equal(y.$('identity-action').value,'','exact labelled name still needs explicit identity');const b=y.raw();y.$('confirm-btn').click();a.equal(y.raw(),b);a.equal(y.$('confirm-error').hidden,false);x.w.close();y.w.close();});
test('name edit after selection clears identity; an ambiguous base cannot silently become an unlabelled sixth account',()=>{
 const x=page('en-IN',FIVE);x.ask(S);x.picks()[0].click();a.equal(x.$('identity-action').value,'existing');
 x.set('pv-customer','ramesh kumar');a.equal(x.$('identity-action').value,'','identity cleared by name edit');const before=x.raw();x.$('confirm-btn').click();a.equal(x.raw(),before);a.match(x.$('confirm-error').textContent,/Choose whether/);
 x.set('identity-action','existing','change');x.$('confirm-btn').click();a.equal(x.raw(),before);a.match(x.$('confirm-error').textContent,/several saved accounts/);a.equal(x.w.document.activeElement,x.$('identity-action'));
 x.set('pv-customer','ramesh kumar [chai]');a.equal(x.$('identity-action').value,'');x.$('confirm-btn').click();a.equal(x.raw(),before,'typed exact key also needs fresh identity');x.w.close();});
test('hostile labels are shown as text only; large balances are exact; label digits are never read as money',()=>{
 const H='ramesh kumar [<img src=x onerror=alert(1)>]',big=900719925474099;const x=page('en-IN',{[H]:5,'ramesh kumar [big]':big,'ramesh kumar [shop 500]':1,'ramesh kumar [gali2]':2});x.ask(S);
 a.equal(x.$('clarify').querySelectorAll('img').length,0);a.ok(x.picks().some(b=>b.textContent.startsWith(H+' — ')));a.ok(x.picks().some(b=>b.textContent==='ramesh kumar [big] — Rs9007199254740.99 due from this customer'));
 x.picks().find(b=>b.textContent.startsWith(H)).click();a.equal(x.$('pv-customer').value,H);a.equal(x.$('pv-amount').value,'100.00');a.equal(x.w.document.querySelectorAll('img[onerror]').length,0);x.w.close();
 const y=page('en-IN',FIVE),b=y.raw();y.ask('ramesh kumar [shop 500] ne 100 rupaye diye');a.ok(y.$('preview-section').hidden||y.$('pv-amount').value!=='500.00');a.equal(y.raw(),b);y.w.close();});
test('language toggle re-renders the chooser with translated balance direction while keys, labels and sentence are preserved',()=>{
 const x=page('en-IN',FIVE),before=x.raw();x.ask(S);x.setLang('hi-IN');
 a.equal(x.$('sentence').value,S);a.equal(x.picks()[0].textContent,'ramesh kumar [chai] — 123.45 रुपये ग्राहक से लेने हैं');a.equal(x.picks()[2].textContent,'ramesh kumar [gali2] — दुकान को 50.00 रुपये देने हैं');a.equal(x.picks()[1].textContent,'ramesh kumar [doodh] — हिसाब बराबर');a.equal(x.picks()[5].textContent,'नया खाता: अलग लेबल के साथ');
 a.equal(x.$('clarify').firstChild.textContent,'इस नाम के एक से ज़्यादा खाते हैं। इस एंट्री के लिए खाता चुनें, या नया खाता बनाएं। अभी कुछ सेव नहीं हुआ।');a.equal(x.$('review-btn').hidden,true);
 x.setLang('en-IN');a.equal(x.picks()[2].textContent,'ramesh kumar [gali2] — shop owes Rs50.00');a.equal(x.raw(),before);x.picks()[2].click();a.equal(x.$('pv-customer').value,'ramesh kumar [gali2]');x.w.close();});
test('Back/Edit after choosing restores the same chosen account; changed sentence rebuilds the chooser; stale buttons cannot act',()=>{
 const x=page('en-IN',FIVE);x.ask(S);const old=x.picks()[2];x.picks()[0].click();x.$('back-btn').click();a.equal(x.$('review-btn').hidden,false);x.$('review-btn').click();
 a.equal(x.$('pv-customer').value,'ramesh kumar [chai]');a.equal(x.$('identity-action').value,'existing');a.equal(x.$('preview-section').hidden,false);
 x.$('back-btn').click();x.typeText(S+' ');x.$('review-btn').click();a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,6);const stale=x.picks()[3];x.typeText('ramesh kumar ne 50 rupaye diye');a.equal(x.$('clarify').hidden,true);a.equal(x.$('review-btn').hidden,false);const b=x.raw();stale.click();old.click();a.equal(x.$('preview-section').hidden,true);a.equal(x.raw(),b);x.w.close();});
test('missing type then same-name choice combine coherently: type first, then account, text and amount preserved',()=>{
 const x=page('hi-IN',FIVE);x.ask('ramesh kumar ne 100 rupaye');a.equal(x.picks().length,2);x.picks()[1].click();
 a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,6);a.equal(x.$('review-btn').hidden,true);
 x.picks()[3].click();a.equal(x.$('pv-customer').value,'ramesh kumar [naya]');a.equal(x.$('pv-type').value,'repayment');a.equal(x.$('pv-amount').value,'100.00');a.equal(x.$('identity-action').value,'existing');x.$('confirm-btn').click();a.equal(x.led().customers['ramesh kumar [naya]'],-9750);x.w.close();});
test('ambiguous-base block message is exact in Hindi and English',()=>{
 for(const [lang,msg] of [['hi-IN','इस नाम के कई खाते हैं। वापस जाकर एक चुनें, या लेबल के साथ "नया खाता" चुनें। कुछ सेव नहीं हुआ।'],['en-IN','This name matches several saved accounts. Go back and pick one, or choose New account with a label. Nothing was saved.']]){
  const x=page(lang,FIVE);x.ask(S);x.picks()[0].click();x.set('pv-customer','ramesh kumar');x.set('identity-action','existing','change');const before=x.raw();x.$('confirm-btn').click();a.equal(x.raw(),before);a.equal(x.$('confirm-error').textContent,msg);x.w.close();}});
test('labels containing a closing bracket: new ones are blocked with a localized reason; existing ones stay recognised siblings and selectable',()=>{
 const LEG={'ramesh kumar [a]b]':700,'ramesh kumar [chai]':100,'ramesh kumar [x [y]]':50};
 for(const [lang,msg] of [['en-IN','A label cannot contain [ or ]. Use letters, numbers or spaces. Nothing was saved.'],['hi-IN','लेबल में [ या ] नहीं हो सकता। अक्षर, अंक या स्पेस इस्तेमाल करें। कुछ सेव नहीं हुआ।']]){
  const x=page(lang,LEG);const before=x.raw();x.ask(S);const t=x.picks().map(b=>b.textContent);
  a.ok(t.some(v=>v.startsWith('ramesh kumar [a]b] — ')),'legacy label with ] is listed');a.equal(t.length,4,'three existing + New account');
  x.picks().find(b=>b.textContent.startsWith('ramesh kumar [a]b] — ')).click();a.equal(x.$('pv-customer').value,'ramesh kumar [a]b]');a.equal(x.$('identity-action').value,'existing');x.$('confirm-btn').click();a.equal(x.led().customers['ramesh kumar [a]b]'],-9300,'exact legacy key updated');a.equal(x.led().customers['ramesh kumar [chai]'],100);
  const y=page(lang,LEG),b2=y.raw();y.ask(S);y.picks()[y.picks().length-1].click();for(const bad of ['x]y','a[b','[c]']){y.set('identity-label',bad);y.$('confirm-btn').click();a.equal(y.$('confirm-error').textContent,msg);a.equal(y.raw(),b2,'zero writes for '+bad);}
  y.set('identity-label','safe label');y.$('confirm-btn').click();a.equal(y.led().customers['ramesh kumar [safe label]'],-10000);a.equal(y.led().customers['ramesh kumar [a]b]'],700);x.w.close();y.w.close();}});
