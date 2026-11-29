'use strict';
// Stock page progressive flow: input -> one editable confirmation -> final-only write -> fresh input with saved list below.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function page(lang){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 let current,spoken=[];w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{this.aborted=true};};w.speechSynthesis={getVoices:()=>[],speak(u){spoken.push(u.text)},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,spoken,rec:()=>current,raw:()=>w.localStorage.getItem('bolkhata-stock-v1'),store:()=>JSON.parse(w.localStorage.getItem('bolkhata-stock-v1')),
  setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},type(t){$('stock-sentence').value=t;$('stock-sentence').dispatchEvent(ev('input'));},
  set(id,v,e='input'){$(id).value=v;$(id).dispatchEvent(ev(e));},ask(t){x.type(t);$('stock-review').click();},tab(s){w.document.querySelector('[data-screen="'+s+'"]').click();}};x.setLang(lang);return x;}
const NOTE={'en-IN':{stockout:'This adds a needed item to your shopping list. It is not purchased stock and no supplier order is placed.',request:'This records that customers asked for a brand. It is not purchased stock and no supplier order is placed.',
  help:'Say or type one note. "Biscuits khatam" adds a needed item to your shopping list. "3 customers asked for ABC brand" records a customer brand request. Neither counts purchased stock or places a supplier order. Nothing is saved until you confirm on the next screen.'},
 'hi-IN':{stockout:'इससे ज़रूरत का सामान आपकी खरीदारी की सूची में जुड़ेगा। यह खरीदा हुआ स्टॉक नहीं है और किसी सप्लायर को ऑर्डर नहीं जाएगा।',request:'इससे दर्ज होगा कि ग्राहकों ने यह ब्रांड मांगा। यह खरीदा हुआ स्टॉक नहीं है और किसी सप्लायर को ऑर्डर नहीं जाएगा।',
  help:'एक नोट बोलें या लिखें। "बिस्कुट खत्म" से ज़रूरत का सामान खरीदारी की सूची में जुड़ता है। "3 ग्राहकों ने ABC ब्रांड मांगा" से ग्राहक की ब्रांड मांग दर्ज होती है। इससे खरीदा हुआ स्टॉक नहीं गिना जाता और सप्लायर को ऑर्डर नहीं जाता। अगली स्क्रीन पर पुष्टि करने तक कुछ सेव नहीं होता।'}};
for(const lang of ['en-IN','hi-IN']){
 test('stock-needed note in '+lang+': first review is zero writes, input hidden, one confirmation with explanation; final confirm writes exactly once and returns fresh input',()=>{
  const x=page(lang);a.equal(x.$('stock-entry').hidden,false);a.equal(x.$('stock-preview').hidden,true);a.equal(x.$('stock-kind-help').textContent,NOTE[lang].help);
  x.ask('atta khatam');a.equal(x.raw(),null,'zero writes at review');a.equal(x.$('stock-entry').hidden,true);a.equal(x.$('stock-preview').hidden,false);a.equal(x.$('stock-kind').value,'stockout');a.equal(x.$('stock-kind-note').textContent,NOTE[lang].stockout);a.equal(x.$('stock-quantity').value,'','unknown quantity is not inferred');a.equal(x.$('stock-readback').hidden,true,'no repeated summary');
  x.$('stock-save').click();x.$('stock-save').click();const s=x.store();a.equal(s.items.length,1);a.equal(s.requests.length,0);a.equal(s.items[0].item,'atta');a.equal(s.items[0].quantity,'');
  a.equal(x.$('stock-entry').hidden,false);a.equal(x.$('stock-preview').hidden,true);a.equal(x.$('stock-sentence').value,'');a.equal(x.$('stock-list').querySelectorAll('li').length,1);a.equal(x.spoken.length,0,'no narration');x.w.close();});
 test('customer brand request in '+lang+': separate explanation, requests only, one write',()=>{
  const x=page(lang);x.ask('amul butter 3 customers ne maanga');a.equal(x.raw(),null);a.equal(x.$('stock-kind').value,'request');a.equal(x.$('stock-kind-note').textContent,NOTE[lang].request);a.equal(x.$('stock-count').value,'3');
  x.$('stock-save').click();x.$('stock-save').click();const s=x.store();a.equal(s.items.length,0);a.equal(s.requests.length,1);a.equal(s.requests[0].count,3);a.equal(x.$('stock-entry').hidden,false);x.w.close();});
}
test('Back/Edit keeps edits when the same sentence is reviewed again; a changed sentence rebuilds and resets edits; Cancel is zero writes',()=>{
 const x=page('en-IN');x.ask('atta khatam');x.set('stock-brand','Aashirvaad');x.set('stock-pack','5kg');x.$('stock-back').click();
 a.equal(x.$('stock-entry').hidden,false);a.equal(x.$('stock-preview').hidden,true);a.equal(x.$('stock-sentence').value,'atta khatam');a.equal(x.raw(),null);
 x.$('stock-review').click();a.equal(x.$('stock-preview').hidden,false);a.equal(x.$('stock-brand').value,'Aashirvaad');a.equal(x.$('stock-pack').value,'5kg');a.equal(x.raw(),null);
 x.$('stock-back').click();x.type('atta khatam ');x.$('stock-review').click();a.equal(x.$('stock-brand').value,'','changed sentence rebuilds');a.equal(x.$('stock-pack').value,'');
 x.set('stock-brand','Temp');x.$('stock-cancel').click();a.equal(x.raw(),null);a.equal(x.$('stock-entry').hidden,false);a.equal(x.$('stock-preview').hidden,true);x.$('stock-review').click();a.equal(x.$('stock-brand').value,'','cancel discards the draft');x.w.close();});
test('empty note stays on input with a localized prompt and no confirmation',()=>{for(const [lang,m] of [['en-IN','Say or type a stock or brand note first. Nothing saved.'],['hi-IN','पहले स्टॉक या ब्रांड का नोट बोलें या लिखें। कुछ सेव नहीं हुआ।']]){const x=page(lang);x.$('stock-review').click();a.equal(x.$('stock-status').textContent,m);a.equal(x.$('stock-preview').hidden,true);a.equal(x.raw(),null);x.w.close();}});
test('language switch updates the explanation, confirmation note and labels without changing the draft',()=>{
 const x=page('en-IN');x.ask('amul butter 3 customers ne maanga');x.set('stock-item','butter');x.setLang('hi-IN');a.equal(x.$('stock-kind-note').textContent,NOTE['hi-IN'].request);a.equal(x.$('stock-item').value,'butter');a.equal(x.$('stock-back').textContent,'वापस / बदलें');a.equal(x.$('stock-preview').hidden,false);
 x.$('stock-back').click();a.equal(x.$('stock-kind-help').textContent,NOTE['hi-IN'].help);x.setLang('en-IN');a.equal(x.$('stock-kind-help').textContent,NOTE['en-IN'].help);x.$('stock-review').click();a.equal(x.$('stock-item').value,'butter');a.equal(x.$('stock-kind-note').textContent,NOTE['en-IN'].request);x.w.close();});
test('late recognition cannot replace an unsaved review; mic is usable again after Back/Edit',()=>{
 const x=page('en-IN');x.$('stock-sentence-mic').click();const late=x.rec();a.equal(x.$('stock-sentence-mic').disabled,true);x.type('atta khatam');x.$('stock-review').click();
 a.equal(late.aborted,true);a.equal(x.$('stock-sentence-mic').disabled,false);x.set('stock-brand','Fortune');const raw=x.raw();
 late.onresult({results:[[{transcript:'chini khatam'}]]});a.equal(x.$('stock-sentence').value,'atta khatam');a.equal(x.$('stock-brand').value,'Fortune');a.equal(x.$('stock-preview').hidden,false);a.equal(x.raw(),raw);
 x.$('stock-back').click();late.onresult({results:[[{transcript:'chini khatam'}]]});a.equal(x.$('stock-sentence').value,'atta khatam','late result still ignored');
 x.$('stock-sentence-mic').click();const fresh=x.rec();a.notEqual(fresh,late);fresh.onresult({results:[[{transcript:'chini khatam'}]]});a.equal(x.$('stock-sentence').value,'chini khatam');a.equal(x.$('stock-preview').hidden,false);a.equal(x.$('stock-item').value,'chini');a.equal(x.raw(),null);x.w.close();});
test('account switch clears the review and draft; tab and browser history keep an open review without saving',()=>{
 const x=page('en-IN');x.ask('atta khatam');x.set('stock-brand','Fortune');x.tab('ledger');x.tab('restock');a.equal(x.$('stock-preview').hidden,false);a.equal(x.$('stock-brand').value,'Fortune');
 for(const s of ['ledger','restock'])x.w.dispatchEvent(new x.w.PopStateEvent('popstate',{state:{bolkhataScreen:s}}));a.equal(x.$('stock-preview').hidden,false);a.equal(x.raw(),null);
 x.$('stock-back').click();x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));a.equal(x.$('stock-entry').hidden,false);a.equal(x.$('stock-sentence').value,'');x.$('stock-review').click();a.equal(x.$('stock-preview').hidden,true,'old draft gone');x.w.close();});
test('item completion remains usable after the new flow; saved list stays below the input',()=>{
 const x=page('en-IN');x.ask('atta khatam');x.$('stock-save').click();const li=x.$('stock-list').querySelector('li');a.match(li.textContent,/atta.*\[pending\]/);li.querySelector('button').click();a.equal(x.store().items[0].done,true);a.match(x.$('stock-list').textContent,/\[done\]/);
 a.ok(x.$('stock-entry').compareDocumentPosition(x.$('stock-list'))&x.w.Node.DOCUMENT_POSITION_FOLLOWING);x.w.close();});
test('hidden supplier DOM and saved data are untouched by the stock flow',()=>{
 const x=page('en-IN');a.equal(x.$('supplier-section').hidden,true);x.ask('atta khatam');x.$('stock-save').click();a.equal(x.$('supplier-section').hidden,true);a.equal(x.$('supplier-message').value,'');a.equal(x.w.localStorage.getItem('bolkhata-ledger-v1')!==null,true);for(const id of ['stock-select-all','stock-select-none','stock-selection-count','restock-list-help'])a.equal(x.$(id).hidden,true);x.w.close();});
