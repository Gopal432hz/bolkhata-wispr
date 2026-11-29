'use strict';
// "X ko 500 dena hai": the sentence does not say who gives money to whom. Explicit credit / money-received choice; nothing guessed or saved.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
function page(lang,customers){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(customers)w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers,history:[],seq:0}));
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,raw:()=>w.localStorage.getItem('bolkhata-ledger-v1'),led:()=>JSON.parse(w.localStorage.getItem('bolkhata-ledger-v1')),setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},
  type(t){$('sentence').value=t;$('sentence').dispatchEvent(ev('input'));},save(t){x.type(t);$('review-btn').click();},picks:()=>[...$('clarify').querySelectorAll('button.clarify-pick')],prompt:()=>$('clarify').firstChild.textContent};x.setLang(lang);return x;}
const S1='राजेश को 500 देना है mujhe',S2='राजेश को 500 देना है मुझे';
const EN={prompt:'This sentence does not say who gives money to whom. From your words: customer राजेश, amount ₹500.00. Choose what actually happened. If you owe राजेश money, BolKhata does not record that as a separate item here; choose a credit or received-money option only if it really happened. Nothing is saved yet.',
 picks:['Credit given (udhaar): I gave राजेश ₹500.00; राजेश owes me','Money received (jama): राजेश actually paid me ₹500.00','None of these (for example I owe राजेश): save nothing']};
const HI={prompt:'इस वाक्य से साफ नहीं कि पैसा किसने किसे दिया। आपके शब्दों से: ग्राहक राजेश, रकम ₹500.00। चुनें कि असल में क्या हुआ। अगर आपको राजेश को पैसे देने हैं, तो BolKhata उसे यहां अलग से दर्ज नहीं करता; उधार या पैसे मिलने का विकल्प तभी चुनें जब वह सच में हुआ हो। अभी कुछ सेव नहीं हुआ।',
 picks:['उधार दिया: मैंने राजेश को दिया; राजेश से ₹500.00 लेना बाकी','पैसे मिले (जमा): राजेश ने सच में मुझे ₹500.00 दिए','इनमें से कोई नहीं (जैसे मुझे राजेश को देना है): कुछ सेव न करें']};
for(const [lang,E] of [['en-IN',EN],['hi-IN',HI]]){
 test('exact sample in '+lang+': Save shows a precise direction choice, no check screen, no write, no generic error',()=>{
  for(const s of [S1,S2]){const x=page(lang);const before=x.raw();x.save(s);
   a.equal(x.$('preview-section').hidden,true);a.equal(x.$('entry-section').hidden,false);a.equal(x.$('review-btn').hidden,true,'initial Save hidden while choosing');a.equal(x.$('save-note').hidden,true);
   a.equal(x.prompt(),E.prompt);a.deepEqual(x.picks().map(b=>b.textContent),E.picks);a.equal(x.$('sentence').value,s,'text untouched');a.equal(x.raw(),before);x.w.close();}});
 test('explicit choices open the check screen with customer, amount and the original note; only the final Confirm writes ('+lang+')',()=>{
  for(const [i,type,bal] of [[0,'credit',50000],[1,'repayment',-50000]]){const x=page(lang);const before=x.raw();x.save(S1);x.picks()[i].click();
   a.equal(x.$('preview-section').hidden,false);a.equal(x.$('entry-section').hidden,true);a.equal(x.$('pv-customer').value,'राजेश');a.equal(x.$('pv-amount').value,'500.00');a.equal(x.$('pv-type').value,type);a.equal(x.$('pv-original').textContent,S1,'original note untouched');a.equal(x.raw(),before,'no write before final Confirm');
   a.equal(x.$('sentence').value,S1,'the sentence is not edited with an appended keyword');
   x.$('confirm-btn').click();x.$('confirm-btn').click();a.equal(x.led().customers['राजेश'],bal);a.equal(x.led().history.length,x.led().history.length);a.equal(x.led().history.filter(e=>e.customer==='राजेश').length,1,'exactly one write');a.equal(x.led().history.find(e=>e.customer==='राजेश').note,S1);x.w.close();}});
 test('"none of these" saves nothing and returns to the editable text ('+lang+')',()=>{
  const x=page(lang);const before=x.raw();x.save(S1);x.picks()[2].click();a.equal(x.$('clarify').hidden,true);a.equal(x.$('review-btn').hidden,false);a.equal(x.$('preview-section').hidden,true);a.equal(x.$('sentence').value,S1);a.equal(x.raw(),before);x.w.close();});
}
test('appending udhaar or jama does not bypass the choice; the refusal still applies',()=>{
 for(const s of [S1+' udhaar',S1+' jama']){const x=page('en-IN');x.save(s);a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,3);x.w.close();}});
test('editing the text invalidates the old chooser; a stale button can never act',()=>{
 const x=page('en-IN');const before=x.raw();x.save(S1);const old=x.picks()[0];x.type(S1+' ');a.equal(x.$('clarify').hidden,true);a.equal(x.$('review-btn').hidden,false);old.click();a.equal(x.$('preview-section').hidden,true);a.equal(x.raw(),before);
 x.save('सुनीता को 200 देना है मुझे');const names=x.picks().map(b=>b.textContent);a.ok(names[0].includes('सुनीता')&&names[0].includes('₹200.00'));x.w.close();});
test('missing name or amount stays a safe refusal: no chooser, no check screen, no write',()=>{
 for(const s of ['देना है मुझे','राजेश को देना है','500 देना है मुझे','राजेश को 500 1000 देना है']){const x=page('en-IN');const before=x.raw();x.save(s);a.equal(x.picks().length,0,s);a.equal(x.$('preview-section').hidden,true);a.equal(x.$('clarify').hidden,false);a.equal(x.raw(),before);x.w.close();}});
test('language switch rebuilds the chooser in the other language without changing the sentence or saving',()=>{
 const x=page('en-IN');const before=x.raw();x.save(S1);x.setLang('hi-IN');a.equal(x.prompt(),HI.prompt);a.deepEqual(x.picks().map(b=>b.textContent),HI.picks);a.equal(x.$('sentence').value,S1);a.equal(x.$('review-btn').hidden,true);
 x.setLang('en-IN');a.equal(x.prompt(),EN.prompt);a.equal(x.raw(),before);x.picks()[0].click();a.equal(x.$('pv-type').value,'credit');x.w.close();});
test('existing customers keep their identity rules after the direction choice',()=>{
 const x=page('en-IN',{ramesh:10000});x.save('ramesh ko 500 dena hai');x.picks()[1].click();a.equal(x.$('pv-customer').value,'ramesh');a.equal(x.$('identity-action').value,'','identity is not preselected');const before=x.raw();x.$('confirm-btn').click();a.equal(x.raw(),before);a.equal(x.$('confirm-error').hidden,false);
 x.$('identity-action').value='existing';x.$('identity-action').dispatchEvent(new x.w.Event('change'));x.$('confirm-btn').click();a.equal(x.led().customers.ramesh,10000-50000);x.w.close();});
test('five same-name accounts: direction choice first, then the account chooser; the exact key receives one write',()=>{
 const keys=['ramesh kumar [chai]','ramesh kumar [gali2]','ramesh kumar [doodh]','ramesh kumar [shop 500]','ramesh kumar [naya]'];const c={};keys.forEach((k,i)=>c[k]=10000*(i+1));
 const x=page('en-IN',c);const before=x.raw();x.save('ramesh kumar ko 100 dena hai');a.equal(x.picks().length,3);x.picks()[0].click();
 a.equal(x.$('preview-section').hidden,true,'account still has to be chosen');a.equal(x.picks().length,6);a.equal(x.raw(),before);
 x.picks()[2].click();a.equal(x.$('pv-customer').value,'ramesh kumar [gali2]');a.equal(x.$('pv-type').value,'credit');a.equal(x.$('pv-amount').value,'100.00');a.equal(x.$('identity-action').value,'existing');
 x.$('confirm-btn').click();const after=x.led();for(const k of keys)a.equal(after.customers[k],k==='ramesh kumar [gali2]'?c[k]+10000:c[k],k);x.w.close();});
test('a payable is never fabricated as credit or settlement: the prompt names it and only an explicit choice records anything',()=>{
 const x=page('en-IN',{राजेश:2000});const before=x.raw();x.save(S1);a.match(x.prompt(),/If you owe राजेश money, BolKhata does not record that as a separate item here/);a.equal(x.raw(),before);a.equal(x.picks().length,3);x.w.close();});
