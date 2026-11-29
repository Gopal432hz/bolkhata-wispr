'use strict';
// Reminders page: exact khata -> date -> amount; allocation derived from saved Len Den payments; en/hi parity.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const L=require('../public/ledger.js'),P=require('../public/payment-reminders.js');
const RK='bolkhata-payment-reminders-v1',LK='bolkhata-ledger-v1',LEG='bolkhata-reminders-v1';
function led(entries){const l=L.createLedger();for(const e of entries){const r=L.applyEntry(l,e);if(!r.ok)throw Error(r.error);}return l;}
const credit=(c,p)=>({customer:c,paise:p,type:'credit'}),pay=(c,p)=>({customer:c,paise:p,type:'repayment'});
function page(lang,ledger,seed){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(ledger)w.localStorage.setItem(LK,JSON.stringify(ledger));if(seed)for(const k of Object.keys(seed))w.localStorage.setItem(k,seed[k]);
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','payment-reminders.js','payment-reminders-ui.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,store:()=>{const r=w.localStorage.getItem(RK);return r?JSON.parse(r):null;},raw:k=>w.localStorage.getItem(k),
  setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},
  setLedger(l){w.localStorage.setItem(LK,JSON.stringify(l));w.document.dispatchEvent(ev('bolkhata-updated'));},
  fill(cust,date,amt){$('pr-customer').value=cust;$('pr-customer').dispatchEvent(ev('change'));$('pr-date').value=date;$('pr-amount').value=amt;},
  add(cust,date,amt){x.fill(cust,date,amt);$('pr-add').click();},rows:()=>[...$('pr-list').querySelectorAll('li')].map(li=>li.firstChild.textContent),
  btn(i,label){return [...$('pr-list').querySelectorAll('li')[i].querySelectorAll('button')].find(b=>b.textContent===label);}};x.setLang(lang);return x;}
test('page is on Reminders, nothing is written by opening it or by choosing fields; legacy notes untouched',()=>{
 const l=led([credit('ramesh',20000)]),legacy=JSON.stringify([{id:'a',text:'call supplier 500 rs',date:'2026-12-01',done:false}]);const x=page('en-IN',l,{[LEG]:legacy});
 a.equal(x.$('payment-reminder-section').dataset.page,'reminders');a.equal(x.raw(RK),null);x.fill('ramesh','2026-12-05','100');a.equal(x.raw(RK),null,'zero writes before Add');a.equal(x.raw(LEG),legacy);
 a.equal(x.$('pr-availability').textContent,'Owes you: 200 rupees · Already scheduled: 0 rupees · Available to schedule: 200 rupees');
 x.$('pr-add').click();a.equal(x.store().reminders.length,1);a.equal(x.raw(LEG),legacy,'legacy text rows untouched');a.equal(x.raw(LK),JSON.stringify(l),'ledger untouched');x.w.close();});
test('200 due permits one 200 or 100+100 and rejects 100+120 with the available amount',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','100');x.add('ramesh','2026-12-09','100');a.equal(x.store().reminders.length,2);
 x.add('ramesh','2026-12-10','1');a.equal(x.$('pr-error').hidden,false);a.match(x.$('pr-error').textContent,/Available now: 0 rupees/);a.equal(x.store().reminders.length,2);x.w.close();
 const y=page('en-IN',l);y.add('ramesh','2026-12-05','100');y.add('ramesh','2026-12-09','120');a.match(y.$('pr-error').textContent,/Available now: 100 rupees/);a.equal(y.store().reminders.length,1);a.equal(y.w.document.activeElement,y.$('pr-amount'));y.w.close();});
test('invalid input is blocked with localized reasons and nothing is written: amount, date, khata',()=>{
 const l=led([credit('ramesh',20000),credit('geeta',100),pay('geeta',100)]);
 const cases=[['','2026-12-05','100','Choose a khata from the list.','सूची में से खाता चुनें।'],['ramesh','2026-12-05','','Enter a positive amount in rupees with at most two decimals.','रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],['ramesh','2026-12-05','1.234','Enter a positive amount in rupees with at most two decimals.','रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],['ramesh','2026-12-05','-5','Enter a positive amount in rupees with at most two decimals.','रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],['ramesh','2026-12-05','0','Enter a positive amount in rupees with at most two decimals.','रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],['ramesh','2026-12-05','1e3','Enter a positive amount in rupees with at most two decimals.','रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],['ramesh','','100','Choose an exact date.','सही तारीख चुनें।']];
 for(const lang of ['en-IN','hi-IN'])for(const [c,d,m,en,hi] of cases){const x=page(lang,l);x.add(c,d,m);a.equal(x.$('pr-error').textContent,lang==='en-IN'?en:hi,lang+' '+m);a.equal(x.raw(RK),null);x.w.close();}
 const x=page('en-IN',l);a.ok(![...x.$('pr-customer').options].some(o=>o.value==='geeta'),'a khata with nothing owed is not offered');x.w.close();});
test('a saved Len Den payment reduces the linked reminder automatically; no Mark done for money rows; settled automatically',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','200');a.equal(x.rows()[0],'ramesh · 2026-12-05 · planned 200 rupees · paid 0 rupees · remaining 200 rupees · Open');
 L.applyEntry(l,pay('ramesh',10000));x.setLedger(l);a.equal(x.rows()[0],'ramesh · 2026-12-05 · planned 200 rupees · paid 100 rupees · remaining 100 rupees · Open');
 L.applyEntry(l,pay('ramesh',30000));x.setLedger(l);a.match(x.rows()[0],/paid 200 rupees · remaining 0 rupees · Settled automatically from saved payments$/);
 a.equal([...x.$('pr-list').querySelectorAll('button')].length,0,'settled rows have no actions; no Mark done');a.ok(!/Mark done|done/i.test(x.$('pr-list').textContent.replace(/Settled automatically/,'')));x.w.close();});
test('end to end through the real Len Den flow: confirming a received payment reduces the reminder, the ledger stays authoritative',()=>{
 const l=led([credit('geeta',20000)]);const x=page('en-IN',l);x.add('geeta','2026-12-05','200');
 x.$('sentence').value='geeta ne 100 rupaye diye';x.$('review-btn').click();x.$('identity-action').value='existing';x.$('identity-action').dispatchEvent(new x.w.Event('change'));x.$('confirm-btn').click();
 a.equal(JSON.parse(x.raw(LK)).customers.geeta,10000);a.match(x.rows()[0],/paid 100 rupees · remaining 100 rupees · Open$/);
 x.$('undo-btn').click();a.equal(JSON.parse(x.raw(LK)).customers.geeta,20000);a.match(x.rows()[0],/paid 0 rupees · remaining 200 rupees · Open$/,'undo restores the allocation');x.w.close();});
test('earliest due is listed and consumed first; same date keeps creation order; five same-name khatas stay separate',()=>{
 const keys=['ramesh kumar [chai]','ramesh kumar [gali2]','ramesh kumar [doodh]','ramesh kumar [shop 500]','ramesh kumar [naya]'];const l=led(keys.map((k,i)=>credit(k,10000*(i+1))));const x=page('en-IN',l);
 a.deepEqual([...x.$('pr-customer').options].map(o=>o.value).slice(1),[...keys].sort());
 x.add(keys[0],'2026-12-09','40');x.add(keys[0],'2026-12-05','20');x.add(keys[1],'2026-12-05','30');a.deepEqual(x.rows().map(r=>r.split(' · ').slice(0,2).join(' | ')),[keys[0]+' | 2026-12-05',keys[1]+' | 2026-12-05',keys[0]+' | 2026-12-09']);
 L.applyEntry(l,pay(keys[1],3000));x.setLedger(l);const rows=x.rows();a.match(rows[1],/paid 30 rupees · remaining 0 rupees · Settled/);a.match(rows[0],/paid 0 rupees/,'other khata untouched');x.w.close();});
test('payment before creation never consumes the reminder; overpayment never goes negative; a later credit does not revive',()=>{
 const l=led([credit('ramesh',30000),pay('ramesh',5000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','250');a.match(x.rows()[0],/paid 0 rupees · remaining 250 rupees/);
 L.applyEntry(l,pay('ramesh',90000));x.setLedger(l);a.match(x.rows()[0],/paid 250 rupees · remaining 0 rupees · Settled/);L.applyEntry(l,credit('ramesh',50000));x.setLedger(l);a.match(x.rows()[0],/paid 250 rupees · remaining 0 rupees · Settled/);x.w.close();});
test('change, cancel and reopen: below-paid edit is blocked, cancel keeps history and never touches the ledger, reopen restores the unpaid part',()=>{
 const l=led([credit('ramesh',30000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','200');L.applyEntry(l,pay('ramesh',5000));x.setLedger(l);const ledgerBefore=x.raw(LK);
 x.btn(0,'Change').click();const box=x.$('pr-list').querySelector('li div'),inputs=box.querySelectorAll('input');inputs[0].value='40';box.querySelector('button').click();a.match(x.$('pr-error').textContent,/cannot be below the part already paid/);a.match(x.$('pr-error').textContent,/Paid so far: 50 rupees/);
 x.btn(0,'Change').click&&0;const box2=x.$('pr-list').querySelector('li div'),in2=box2.querySelectorAll('input');in2[0].value='220';in2[1].value='2026-12-12';box2.querySelector('button').click();a.match(x.rows()[0],/2026-12-12 · planned 220 rupees · paid 50 rupees · remaining 170 rupees · Open$/);
 x.btn(0,'Cancel reminder').click();a.match(x.rows()[0],/remaining 0 rupees · Cancelled$/);a.equal(x.raw(LK),ledgerBefore,'cancel never edits the ledger');
 L.applyEntry(l,pay('ramesh',3000));x.setLedger(l);a.match(x.rows()[0],/paid 50 rupees · remaining 0 rupees · Cancelled$/,'payments while cancelled are not applied retroactively');
 x.btn(0,'Reopen').click();a.match(x.rows()[0],/paid 50 rupees · remaining 170 rupees · Open$/);x.w.close();});
test('reload is idempotent: a fresh page on the same storage shows identical rows; stores are reread, not cached',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','150');L.applyEntry(l,pay('ramesh',4000));x.setLedger(l);const before=x.rows();
 const y=page('en-IN',l,{[RK]:x.raw(RK)});a.deepEqual(y.rows(),before);const again=page('en-IN',l,{[RK]:x.raw(RK)});a.deepEqual(again.rows(),before);x.w.close();y.w.close();again.w.close();});
test('corrupt stores and locked accounts block every mutation and preserve the stored bytes',()=>{
 const l=led([credit('ramesh',20000)]);const bad='{"schema":1,"nextN":1,"reminders":"x"}';const x=page('en-IN',l,{[RK]:bad});
 a.equal(x.$('pr-add').disabled,true);a.equal(x.$('pr-status').textContent,'Saved payment reminders cannot be read. They were not changed.');x.$('pr-add').click();a.equal(x.raw(RK),bad);x.w.close();
 const h=page('hi-IN',l,{[RK]:bad});a.equal(h.$('pr-status').textContent,'सेव भुगतान रिमाइंडर पढ़े नहीं जा सके। उन्हें बदला नहीं गया।');h.w.close();
 const y=page('en-IN',l);y.fill('ramesh','2026-12-05','100');y.w.BolKhataAccountLocked=true;y.$('pr-add').click();a.equal(y.$('pr-error').textContent,'Account is loading or signed out. Sign in before changing reminders.');a.equal(y.raw(RK),null);
 const z=page('en-IN','{bad');z.w.localStorage.setItem(LK,'{bad');z.w.document.dispatchEvent(new z.w.Event('bolkhata-updated'));a.equal(z.$('pr-add').disabled,true);a.equal(z.$('pr-status').textContent,'Saved khata records cannot be read. Nothing was changed.');a.equal(z.w.localStorage.getItem(LK),'{bad');y.w.close();z.w.close();});
test('a failed write preserves the previous store and never pretends the reminder was saved',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','100');const before=x.raw(RK);const real=x.w.Storage.prototype.setItem;x.w.Storage.prototype.setItem=function(k,v){if(k===RK)throw Error('quota');return real.call(this,k,v);};
 x.add('ramesh','2026-12-09','50');a.equal(x.$('pr-error').textContent,'Saving failed. Nothing was changed.');a.equal(x.raw(RK),before);a.equal(x.rows().length,1);x.w.Storage.prototype.setItem=real;x.w.close();});
test('account switch reloads from the new account storage; the old reminders are not shown',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','100');a.equal(x.rows().length,1);x.w.localStorage.removeItem(RK);x.w.localStorage.setItem(LK,JSON.stringify(led([credit('sunita',5000)])));x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));
 a.equal(x.rows().length,0);a.deepEqual([...x.$('pr-customer').options].map(o=>o.value),['','sunita']);x.w.close();});
test('English and Hindi show identical behavior; switching language rebuilds the same rows and keeps the selection',()=>{
 const l=led([credit('ramesh',10050),credit('sunita',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','100.50');L.applyEntry(l,pay('ramesh',5025));x.setLedger(l);x.fill('sunita','2026-12-07','20');
 a.equal(x.rows()[0],'ramesh · 2026-12-05 · planned 100 rupees 50 paise · paid 50 rupees 25 paise · remaining 50 rupees 25 paise · Open');
 x.setLang('hi-IN');a.equal(x.rows()[0],'रमेश · 2026-12-05 · तय 100 रुपये 50 पैसे · चुकाया 50 रुपये 25 पैसे · बाकी 50 रुपये 25 पैसे · खुला');a.equal(x.$('pr-customer').value,'sunita');a.equal(x.$('pr-amount').value,'20');a.equal(x.$('pr-title').textContent,'भुगतान रिमाइंडर');a.equal(x.$('pr-add').textContent,'भुगतान रिमाइंडर जोड़ें');a.equal(x.btn(0,'बदलें')!==undefined,true);a.equal(x.btn(0,'रिमाइंडर रद्द करें')!==undefined,true);
 a.match(x.$('pr-caveat').textContent,/ऐप बंद होने पर सूचना नहीं मिलती/);a.match(x.$('pr-help').textContent,/अपने आप घटता है/);
 x.setLang('en-IN');a.equal(x.rows()[0],'ramesh · 2026-12-05 · planned 100 rupees 50 paise · paid 50 rupees 25 paise · remaining 50 rupees 25 paise · Open');a.match(x.$('pr-caveat').textContent,/closed-app delivery is not available/);a.equal(x.store().reminders.length,1,'language switch writes nothing');x.w.close();});
test('stored identities: Hindi alias is display-only; the stored customer key is the exact ledger key',()=>{
 const l=led([credit('ramesh',10000)]);const x=page('hi-IN',l);x.add('ramesh','2026-12-05','100');a.equal(x.store().reminders[0].customer,'ramesh');a.match(x.rows()[0],/^रमेश · /);x.w.close();});
test('payment reminder amounts use no floating point: huge exact paise and sub-rupee amounts',()=>{
 const l={customers:{big:900719925474099},history:[],seq:0};const x=page('en-IN',l);x.add('big','2026-12-05','9007199254740.99');a.equal(x.store().reminders[0].events[0].plannedPaise,900719925474099);a.match(x.rows()[0],/planned 9007199254740 rupees 99 paise/);
 const y=page('en-IN',led([credit('ramesh',1)]));y.add('ramesh','2026-12-05','0.01');a.equal(y.store().reminders[0].events[0].plannedPaise,1);a.match(y.rows()[0],/planned 1 paisa/);x.w.close();y.w.close();});
test('when the saved ledger no longer owes what is scheduled, the row says so in both languages and never hides the derived numbers',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','200');L.undoLast(l);x.setLedger(l);
 a.equal(x.rows()[0],'ramesh · 2026-12-05 · planned 200 rupees · paid 0 rupees · remaining 200 rupees · Open · More than this khata owes now: check the saved records');
 x.setLang('hi-IN');a.equal(x.rows()[0],'रमेश · 2026-12-05 · तय 200 रुपये · चुकाया 0 रुपये · बाकी 200 रुपये · खुला · इस खाते में अभी इतना लेना बाकी नहीं है: सेव रिकॉर्ड जांचें');
 a.equal(x.$('pr-add').disabled,false);x.w.close();});
test('lowered plan after an undo of an older payment: visible paid and remaining stay truthful and within the plan',()=>{
 const l=led([credit('ramesh',30000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-01','50');x.add('ramesh','2026-12-03','200');
 L.applyEntry(l,pay('ramesh',5000));L.applyEntry(l,pay('ramesh',15000));x.setLedger(l);
 x.btn(1,'Change').click();const box=x.$('pr-list').querySelectorAll('li')[1].querySelector('div'),inp=box.querySelectorAll('input');inp[0].value='150';box.querySelector('button').click();L.applyEntry(l,pay('ramesh',5000));x.setLedger(l);
 a.match(x.rows()[1],/planned 150 rupees · paid 150 rupees · remaining 0 rupees · Settled/);
 l.history[1].undone=true;l.customers.ramesh+=5000;x.setLedger(l);
 a.match(x.rows()[0],/planned 50 rupees · paid 50 rupees · remaining 0 rupees · Settled/);a.match(x.rows()[1],/planned 150 rupees · paid 150 rupees · remaining 0 rupees · Settled/);
 a.equal(JSON.parse(x.raw(LK)).customers.ramesh,l.customers.ramesh,'ledger debt untouched by the page');x.w.close();});
test('language switch re-renders an open error in the new language and keeps unsaved edit-box values; no writes',()=>{
 const l=led([credit('ramesh',20000)]);const x=page('en-IN',l);x.add('ramesh','2026-12-05','100');
 x.add('ramesh','2026-12-09','150');a.equal(x.$('pr-error').textContent,'This is more than the part of this khata that is not already scheduled. Available now: 100 rupees.');
 x.setLang('hi-IN');a.equal(x.$('pr-error').hidden,false);a.equal(x.$('pr-error').textContent,'यह रकम इस खाते के लेना बाकी में से अभी बिना तय की रकम से ज्यादा है। बिना तय की रकम: 100 रुपये।');
 x.setLang('en-IN');a.equal(x.$('pr-error').textContent,'This is more than the part of this khata that is not already scheduled. Available now: 100 rupees.');
 x.$('pr-amount').value='5';x.$('pr-amount').dispatchEvent(new x.w.Event('input'));a.equal(x.$('pr-error').hidden,true,'typing clears it');
 const before=x.raw(RK);x.btn(0,'Change').click();let box=x.$('pr-list').querySelector('li div'),inp=box.querySelectorAll('input');inp[0].value='77.5';inp[0].dispatchEvent(new x.w.Event('input'));inp[1].value='2026-12-20';inp[1].dispatchEvent(new x.w.Event('input'));
 x.setLang('hi-IN');box=x.$('pr-list').querySelector('li div');inp=box.querySelectorAll('input');a.equal(inp[0].value,'77.5');a.equal(inp[1].value,'2026-12-20');a.equal(box.querySelector('button').textContent,'बदलाव सेव करें');a.equal(x.raw(RK),before,'switching language never writes');
 x.setLang('en-IN');box=x.$('pr-list').querySelector('li div');inp=box.querySelectorAll('input');a.equal(inp[0].value,'77.5');a.equal(inp[1].value,'2026-12-20');a.equal(box.querySelector('button').textContent,'Save change');
 box.querySelector('button').click();a.match(x.rows()[0],/2026-12-20 · planned 77 rupees 50 paise/);a.equal(x.$('pr-list').querySelector('li div'),null,'edit box closes after a successful save');
 x.btn(0,'Change').click();a.equal(x.$('pr-list').querySelector('li div input').value,'77.50','a fresh edit starts from the saved values, not an old draft');x.w.close();});
