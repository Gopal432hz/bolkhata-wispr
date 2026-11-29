'use strict';
// Stock note understanding with a FAKE service only. A re-validated proposal only fills the existing editable stock fields; the owner confirms.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const SI=require('../public/stock-intent.js');
function page({flag=true,reply,lang='en-IN'}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(flag)w.localStorage.setItem('bolkhata-interpret','1');const requests=[];let pending=null;
 w.fetch=(u,o)=>{requests.push(JSON.parse(o.body));return new Promise(r=>{pending=()=>r({ok:true,json:async()=>(typeof reply==='function'?reply(JSON.parse(o.body).text):reply)});if(!w.__hold)pending();});};
 for(const f of ['language.js','parser.js','interpret.js','stock-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n),tick=()=>new Promise(r=>setTimeout(r,5));
 const x={w,$,requests,tick,release:()=>pending&&pending(),setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},type(t){$('stock-sentence').value=t;$('stock-sentence').dispatchEvent(ev('input'));},
  async save(t){x.type(t);$('stock-review').click();await tick();await tick();},shown:()=>!$('stock-preview').hidden,stored:()=>w.localStorage.getItem('bolkhata-stock-v1'),f:id=>$('stock-'+id).value};x.setLang(lang);return x;}
const P=(o)=>({ok:true,decision:'propose',proposal:o});
const stockout=(item,extra={})=>P({kind:'stockout',item,brand:'',pack:'',quantity:'',...extra});
const R=(o)=>Object.assign({action:'restock',item:'aata',brand:null,pack:null,quantity:null,count:null,products:'one',confidence:'high'},o);

test('validator: strict fields, literal grounded spans, letters-only names, digit numbers, no defaults, multi-product and uncertainty ask',()=>{
 const v=(n,o)=>SI.validate(n,R(o));
 a.deepEqual(v('aata finished',{}).proposal,{kind:'stockout',item:'aata',brand:'',pack:'',quantity:''});
 a.deepEqual(v('5 kg aata khatam',{pack:'5 kg'}).proposal.pack,'5 kg');a.equal(v('आटा खत्म',{item:'आटा'}).decision,'propose');
 a.deepEqual(v('2 log Maggi maang rahe',{action:'brandrequest',item:null,brand:'Maggi',count:'2'}).proposal,{kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2});
 a.equal(v('२ log Maggi maang rahe',{action:'brandrequest',item:null,brand:'Maggi',count:'२'}).proposal.count,2,'Devanagari digits are read locally');
 for(const [n,o,why] of [['aata finished',{item:'dal'},'ungrounded_span'],['aata finished',{item:'aata',brand:'Tata'},'ungrounded_span'],['aata aur dal khatam',{},'possible_multi_product'],['aata, dal khatam',{},'possible_multi_product'],['aata khatam',{products:'multiple'},'multi_or_unclear_product'],['aata khatam',{products:'unclear'},'multi_or_unclear_product'],['aata khatam',{confidence:'medium'},'low_confidence'],['aata khatam',{action:'unsupported'},'unsupported_action'],['aata 5 khatam',{item:'aata 5'},'bad_item'],['aata khatam',{item:null},'missing_item'],['aata khatam 2',{count:'2'},'unexpected_count'],['aata khatam 5 xx',{pack:'5 xx'},'bad_pack'],['aata khatam many',{quantity:'many'},'bad_quantity'],['aata khatam 0',{quantity:'0'},'bad_quantity'],['Maggi maang rahe',{action:'brandrequest',item:null,brand:'Maggi'},'missing_count'],['2 log maang rahe',{action:'brandrequest',item:null,brand:null,count:'2'},'missing_brand'],['2 log Maggi 500g maang rahe',{action:'brandrequest',item:null,brand:'Maggi',count:'2',pack:'500g'},'unexpected_field'],['two log Maggi maang rahe',{action:'brandrequest',item:null,brand:'Maggi',count:'two'},'bad_count']])a.deepEqual([v(n,o).decision,v(n,o).reason],['ask',why],n+JSON.stringify(o));
 for(const bad of [R({extra:1}),{action:'restock'},R({action:'delete'}),R({item:5}),R({item:'  '}),'nope',R({pack:'x'.repeat(41)})])a.equal(SI.validate('aata khatam',bad).ok,false,JSON.stringify(bad));});
test('server kind: one note through the shared budget/validation path with its own schema (fake provider)',async()=>{
 const llm=require('../llm-extract');const calls=[];const ex=llm.createExtractor({enabled:true,apiKey:'k',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:50,clientMinuteCap:50},{provider:async r=>{calls.push(JSON.parse(r.body));return JSON.stringify(R({}));}});
 const r=await ex.run(SI.SPEC,'aata finished',{});a.equal(r.decision,'propose');a.equal(calls[0].systemInstruction.parts[0].text,SI.SYSTEM);a.deepEqual(Object.keys(calls[0].generationConfig.responseSchema.properties),['action','item','brand','pack','quantity','count','products','confidence']);a.equal(calls[0].contents[0].parts[0].text,'aata finished');a.equal(calls[0].generationConfig.maxOutputTokens,300);});
test('OFF by default: no request and the normal local flow runs',async()=>{const x=page({flag:false,reply:stockout('aata')});await x.save('aata finished');a.equal(x.requests.length,0);a.equal(x.f('item'),'');});
test('on: a note the local parser cannot read fills the editable fields, flagged as an AI suggestion; nothing is saved until the final confirm',async()=>{
 const x=page({reply:stockout('aata')});const before=x.stored();await x.save('aata finished');
 a.equal(x.requests.length,1);a.deepEqual(Object.keys(x.requests[0]).filter(k=>k!=='requestId').sort(),['kind','text']);a.equal(x.requests[0].kind,'stock');a.equal(x.requests[0].text,'aata finished');
 a.equal(x.shown(),true);a.equal(x.f('kind'),'stockout');a.equal(x.f('item'),'aata');a.equal(x.f('brand'),'');a.equal(x.f('pack'),'','no default pack');a.equal(x.f('quantity'),'','no invented quantity');
 a.equal(x.$('stock-ai-note').hidden,false);a.match(x.$('stock-ai-note').textContent,/"Confirm and add"/);a.equal(x.stored(),before,'nothing saved yet');
 x.$('stock-item').value='aata (edited)';x.$('stock-item').dispatchEvent(new x.w.Event('input'));a.equal(x.f('item'),'aata (edited)','fields stay editable');
 x.$('stock-save').click();await x.tick();a.notEqual(x.stored(),before,'the final confirm is the only write');a.match(x.stored(),/aata \(edited\)/);});
test('Hindi note names the real Hindi confirm button; language switch cancels a pending reading',async()=>{
 const x=page({lang:'hi-IN',reply:stockout('आटा')});await x.save('आटा finished');a.equal(x.shown(),true);a.match(x.$('stock-ai-note').textContent,/सही है, जोड़ें/);a.equal(x.$('stock-save').textContent,'सही है, जोड़ें');a.doesNotMatch(x.$('stock-ai-note').textContent,/Confirm/);});
test('brand request needs an explicit literal customer count (decide level with the real stock validation), and the UI never fills a count the note does not contain',async()=>{
 const M=require('../public/stock.js');global.BolKhataParser=require('../public/parser.js');const ctx={validate:d=>M.validate(d)};
 const ok=SI.decide('Maggi wanted by 2 people',P({kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2}),ctx);a.equal(ok.kind,'fill');a.deepEqual(ok.draft,{kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2,note:'Maggi wanted by 2 people'});
 a.equal(SI.decide('Maggi wanted',P({kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2}),ctx).kind,'local','count not in the note');
 a.equal(SI.decide('Maggi wanted by 2 people',P({kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:'2'}),ctx).kind,'fill','string digits are fine, parsed locally');
 const y=page({reply:P({kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2})});await y.save('Maggi wanted');a.equal(y.requests.length,1);a.equal(y.$('stock-ai-note').hidden,true);a.equal(y.f('brand'),'');a.equal(y.f('count'),'1','local default form, nothing from the service');});
test('untrusted service output never fills: ungrounded, invented, multi-product, unsupported, extra/wrong fields, bad numbers, failure',async()=>{
 for(const reply of [stockout('dal'),stockout('aata',{brand:'Tata'}),stockout('aata',{pack:'5 xx'}),stockout('aata',{quantity:'lots'}),P({kind:'stockout',item:'aata',brand:'',pack:'',quantity:'',extra:1}),P({kind:'delete',item:'aata'}),P({kind:'stockout',item:'aata',brand:'',pack:'',quantity:'',count:3}),P({kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:0}),{ok:true,decision:'ask',reason:'multi'},{ok:false,reason:'disabled'},null,'garbage']){
  const x=page({reply});const before=x.stored();await x.save('aata finished');a.equal(x.$('stock-ai-note').hidden,true,JSON.stringify(reply)+' '+x.f('item'));a.equal(x.stored(),before);}
 const multi=page({reply:stockout('aata')});await multi.save('aata aur dal finished');a.equal(multi.$('stock-ai-note').hidden,true,'multi-product note is not filled');});
test('opt-out: the local parser alone decides, no request, exactly as before. Opted in: both-cue ambiguity stays a local question',async()=>{
 const off=page({flag:false,reply:stockout('zzz')});await off.save('biscuit khatam');a.equal(off.requests.length,0);a.equal(off.f('item'),'biscuit');
 const both=page({reply:stockout('Maggi')});await both.save('Maggi khatam 2 customers asked');a.equal(both.requests.length,0,'stockout AND request cues: the owner settles it locally, the model is not asked');a.equal(both.shown(),true);a.equal(both.$('stock-ai-note').hidden,true);});
test('stale readings are dropped: edit (even typed back), language, account load, screen change, back, cancel',async()=>{
 const cases={'edit typed back':x=>{x.type('aata finished!');x.type('aata finished');},'language':x=>x.setLang('hi-IN'),'account loaded':x=>x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded')),'screen':x=>x.w.document.querySelector('[data-screen="questions"]').click(),'back':x=>x.$('stock-back').click(),'cancel':x=>x.$('stock-cancel').click(),'locked':x=>{x.w.BolKhataAccountLocked=true;}};
 for(const [name,change] of Object.entries(cases)){const x=page({reply:stockout('aata')});x.w.__hold=true;x.type('aata finished');x.$('stock-review').click();await x.tick();a.equal(x.requests.length,1,name);change(x);x.release();await x.tick();await x.tick();a.equal(x.f('item'),'',name);a.equal(x.shown(),false,name);a.equal(x.$('stock-ai-note').hidden,true,name);a.equal(x.$('stock-review').disabled,false,name);}});

test('stock AI note survives Back/restore, follows language, and is not shown after the note text changed',async()=>{
 const x=page({reply:stockout('aata')});await x.save('aata finished');a.equal(x.$('stock-ai-note').hidden,false);
 x.$('stock-back').click();a.equal(x.shown(),false);x.$('stock-review').click();await x.tick();await x.tick();a.equal(x.shown(),true);a.equal(x.$('stock-ai-note').hidden,false,'restored draft keeps its AI note');a.equal(x.f('item'),'aata');a.match(x.$('stock-ai-note').textContent,/"Confirm and add"/);
 x.setLang('hi-IN');a.match(x.$('stock-ai-note').textContent,/सही है, जोड़ें/);
 x.$('stock-back').click();x.type('biscuit khatam');x.$('stock-review').click();await x.tick();await x.tick();a.equal(x.$('stock-ai-note').hidden,true,'a different note is a new reading; the fake service disagrees (aata), so manual fields, no AI note');a.equal(x.f('item'),'');
 x.$('stock-back').click();x.$('stock-review').click();await x.tick();a.equal(x.$('stock-ai-note').hidden,true,'a draft that was not AI filled never gets a note');});

// ---- clause-aware comma rule: a comma alone is not proof of several products; real lists still ask ----
test('single-product notes with a comma + purchase/count continuation are accepted (English, Hindi, Hinglish); the editable literal fields are filled, nothing inferred',()=>{
 const ok=(n,o,want)=>{const v=SI.validate(n,R(o));a.equal(v.decision,'propose',n+' '+(v.reason||''));a.deepEqual(v.proposal,want,n);};
 ok('We have run out of rice, buy 5 bags',{item:'rice',quantity:'5 bags'},{kind:'stockout',item:'rice',brand:'',pack:'',quantity:'5 bags'});
 ok('Need to replenish soap, 12 bars',{item:'soap',quantity:'12 bars'},{kind:'stockout',item:'soap',brand:'',pack:'',quantity:'12 bars'});
 ok('चावल खत्म हो गया, 5 बोरी मंगवाना',{item:'चावल',quantity:'5 बोरी'},{kind:'stockout',item:'चावल',brand:'',pack:'',quantity:'5 बोरी'});
 ok('साबुन खत्म, 12 पीस चाहिए',{item:'साबुन',quantity:'12 पीस'},{kind:'stockout',item:'साबुन',brand:'',pack:'',quantity:'12 पीस'});
 ok('rice khatam ho gaya, 5 bori mangwana',{item:'rice',quantity:'5 bori'},{kind:'stockout',item:'rice',brand:'',pack:'',quantity:'5 bori'});
 ok('rice khatam, jaldi mangwana',{item:'rice'},{kind:'stockout',item:'rice',brand:'',pack:'',quantity:''});
 const b=SI.validate('Maggi wanted, 2 customers asked',R({action:'brandrequest',item:null,brand:'Maggi',count:'2'}));a.deepEqual(b.proposal,{kind:'request',item:'',brand:'Maggi',pack:'',quantity:'',count:2});
 // and through the browser-side re-check with the real stock validation
 const M=require('../public/stock.js');global.BolKhataParser=require('../public/parser.js');
 a.equal(SI.decide('We have run out of rice, buy 5 bags',P({kind:'stockout',item:'rice',brand:'',pack:'',quantity:'5 bags'}),{validate:d=>M.validate(d)}).kind,'fill');
 a.equal(SI.decide('Need to replenish soap, 12 bars',P({kind:'stockout',item:'soap',brand:'',pack:'',quantity:'12 bars'}),{validate:d=>M.validate(d)}).kind,'fill');});
test('real product lists and enumerations still ask, with or without a comma, in English, Hindi and Hinglish',()=>{
 const asks=(n,o)=>{const v=SI.validate(n,R(o));a.deepEqual([v.decision,v.reason],['ask','possible_multi_product'],n);};
 asks('We ran out of rice, sugar',{item:'rice'});asks('rice, sugar finished',{item:'rice'});asks('rice, sugar and oil finished',{item:'rice'});asks('We ran out of rice, sugar, buy 5 bags',{item:'rice',quantity:'5 bags'});
 asks('rice 5 bags, sugar 3 bags',{item:'rice',quantity:'5 bags'});asks('rice, buy 5 bags, sugar',{item:'rice',quantity:'5 bags'});asks('rice finished, sugar finished',{item:'rice'});
 asks('rice, 5, 3 kg',{item:'rice',quantity:'5'});asks('rice, buy 5 bags, 3 kg',{item:'rice',quantity:'5 bags'});asks('soap, 12 bars, 5 bags',{item:'soap',quantity:'12 bars'});asks('rice finished, rice 5 bags',{item:'rice',quantity:'5 bags'});
 asks('चावल, चीनी खत्म',{item:'चावल'});asks('चावल 5 बोरी, चीनी 3 बोरी',{item:'चावल',quantity:'5 बोरी'});asks('चावल खत्म, चीनी खत्म, 5 बोरी',{item:'चावल'});asks('rice, chini khatam',{item:'rice'});asks('rice 5 bori, cheeni 3 bori',{item:'rice',quantity:'5 bori'});
 // conjunctions, ; + & stay hard signals; the model's own products flag stays authoritative
 for(const n of ['rice aur sugar khatam','चावल और चीनी खत्म','rice and sugar finished','rice finished; sugar','rice + sugar','rice & sugar'])asks(n,{item:'rice'});
 a.equal(SI.validate('Need to replenish soap, 12 bars',R({item:'soap',quantity:'12 bars',products:'multiple'})).reason,'multi_or_unclear_product');
 a.equal(SI.validate('Need to replenish soap, 12 bars',R({item:'soap',quantity:'12 bars',confidence:'low'})).reason,'low_confidence');
 // no item/brand to anchor the clause means a comma cannot be explained away
 a.equal(SI.commaListsProducts('buy 5 bags, 3 bags',{item:null,brand:null}),true);a.equal(SI.commaListsProducts('1,200 rice',{item:'rice',brand:null}),false,'a comma inside a number is not a separator');});
test('quantity stays the literal text from the note: a digits-only count is kept as is, no unit is invented, and it remains editable in the review',async()=>{
 const v=SI.validate('we need 4 bottles of oil',R({item:'oil',quantity:'4'}));a.equal(v.decision,'propose');a.equal(v.proposal.quantity,'4','literal count, unit not inferred');
 a.equal(SI.validate('we need 4 bottles of oil',R({item:'oil',quantity:'4 bottles'})).proposal.quantity,'4 bottles','a literal unit is kept when the model copies it');
 a.equal(SI.validate('we need four bottles of oil',R({item:'oil',quantity:'four bottles'})).reason,'bad_quantity','no word-number conversion either');
 const x=page({reply:stockout('aata',{quantity:'4'})});await x.save('aata finished');a.equal(x.f('quantity'),'');});

// ---- glued numbers accept exactly a known unit; anchors count only as whole words ----
test('a number glued to a unit is a count+unit; a number glued to anything else (a second product) asks, in English and Hindi',()=>{
 const v=(n,o)=>SI.validate(n,R(o));
 for(const [n,o] of [['rice khatam, buy 5kg',{item:'rice',quantity:'5kg'}],['soap khatam, 12bars',{item:'soap'}],['चावल खत्म, 5बोरी मंगवाना',{item:'चावल',quantity:'5बोरी'}],['चावल खत्म, 5किलो मंगवाना',{item:'चावल',quantity:'5किलो'}],['rice khatam, 2 packets chahiye',{item:'rice',quantity:'2 packets'}]])a.equal(v(n,o).decision,'propose',n);
 for(const [n,o] of [['rice, buy 5sugar',{item:'rice'}],['rice, 3oil',{item:'rice'}],['rice finished, 5bagsugar',{item:'rice'}],['rice, 5kgsugar',{item:'rice'}],['rice, 2xyz',{item:'rice'}],['चावल खत्म, 5चीनी',{item:'चावल'}],['चावल खत्म, 3साबुन मंगवाना',{item:'चावल'}],['चावल खत्म, 5बोरीचीनी',{item:'चावल'}],['चावल खत्म, ५चीनी',{item:'चावल'}]])a.deepEqual([v(n,o).decision,v(n,o).reason],['ask','possible_multi_product'],n);
 a.equal(SI.commaListsProducts('rice, 5kg',{item:'rice',brand:null}),false);a.equal(SI.commaListsProducts('rice, 5kgs',{item:'rice',brand:null}),false);a.equal(SI.commaListsProducts('rice, 5kgx',{item:'rice',brand:null}),true);});
test('the selected item must be a whole word in exactly one clause: a substring of another word never anchors it or hides a continuation product',()=>{
 const v=(n,o)=>SI.validate(n,R(o));
 // item only occurs inside other words -> not an anchor -> ask (previously "tea" inside "steam" anchored the continuation clause)
 for(const [n,o] of [['need more, buy steam 5 packs',{item:'tea'}],['price tag finished, buy 5 bags',{item:'rice'}],['चायपत्ती खत्म, 5 पैकेट मंगवाना',{item:'चाय'}],['We ran out of rice, buy licorice',{item:'rice'}],['We ran out of rice, buy price tags',{item:'rice'}],['oil khatam, buy 5 soiled packs',{item:'oil'}]])a.deepEqual([v(n,o).decision,v(n,o).reason],['ask','possible_multi_product'],n);
 // the whole-word item still works, including Hindi words that contain other words' letters
 a.equal(v('चायपत्ती खत्म, 5 पैकेट मंगवाना',{item:'चायपत्ती'}).decision,'propose');a.equal(v('We have run out of rice, buy 5 bags',{item:'rice',quantity:'5 bags'}).decision,'propose');a.equal(v('Parle-G khatam, buy 2 packets',{item:'Parle-G',quantity:'2 packets'}).decision,'propose');
 a.equal(SI.commaListsProducts('need more, buy steam 5 packs',{item:'tea',brand:null}),true);a.equal(SI.commaListsProducts('rice finished, buy 5 bags',{item:'rice',brand:null}),false);});


// ---- opted-in routing: the AI reading is asked on the FIRST review of every note (real stock-review click), not only when the local parser fails ----
const ST_RICE=stockout('rice',{quantity:'5 bags'}),ST_SOAP=stockout('soap',{quantity:'12 bars'});
const NOTES={'We have run out of rice, buy 5 bags':ST_RICE,'Need to replenish soap, 12 bars':ST_SOAP};
test('REAL CLICK: both original comma notes call the service once, fill rice/soap (not the local junk), and write nothing until Confirm',async()=>{
 for(const [note,want] of [['We have run out of rice, buy 5 bags',['rice','5 bags']],['Need to replenish soap, 12 bars',['soap','12 bars']]]){
  const x=page({reply:t=>NOTES[t]});const before=x.stored();
  // what the local parser alone would have put in the review (the hosted-UI bug): a plausible-looking wrong item
  const local=require('../public/stock.js').draft(note,{});a.match(local.draft.item,/We have run|replenish soap bars/);
  x.type(note);x.$('stock-review').click();await x.tick();await x.tick();
  a.equal(x.requests.length,1,note);a.equal(x.requests[0].kind,'stock');a.equal(x.requests[0].text,note);a.equal(x.shown(),true);
  a.equal(x.f('kind'),'stockout');a.equal(x.f('item'),want[0],note);a.equal(x.f('quantity'),want[1],note);a.equal(x.f('brand'),'');a.equal(x.f('pack'),'');a.equal(x.$('stock-ai-note').hidden,false);
  a.equal(x.stored(),before,'nothing written before Confirm');
  x.$('stock-save').click();await x.tick();a.notEqual(x.stored(),before);const saved=JSON.parse(x.stored());a.equal(saved.items.length,1);a.equal(saved.items[0].item,want[0],'the saved item is the confirmed one, not the local junk');a.equal(saved.items[0].quantity,want[1]);}});
test('AI asks (multi-item, uncertain): empty manual fields only, a clear message, never the local merged guess; nothing written',async()=>{
 for(const note of ['We ran out of rice, sugar','rice, sugar and oil finished','Need to replenish soap, 12 bars, rice']){
  for(const reply of [{ok:true,decision:'ask',reason:'multi_or_unclear_product'},stockout('rice'),stockout('rice sugar'),P({kind:'stockout',item:'rice, sugar',brand:'',pack:'',quantity:''})]){
   const x=page({reply});const before=x.stored();x.type(note);x.$('stock-review').click();await x.tick();await x.tick();
   a.equal(x.requests.length,1,note);a.equal(x.f('item'),'',note+JSON.stringify(reply));a.equal(x.f('kind'),'');a.equal(x.f('brand'),'');a.equal(x.f('quantity'),'');a.equal(x.$('stock-ai-note').hidden,true,'not presented as an AI fill');
   a.match(x.$('stock-status').textContent,/could not read this note safely|Fill the fields yourself/);a.equal(x.stored(),before);
   x.$('stock-save').click();await x.tick();a.equal(x.stored(),before,'blank manual review cannot be saved as-is');}}});
test('AI and a clear local reading that disagree: manual fields, not a pick; agreement keeps the AI fill',async()=>{
 const dis=page({reply:stockout('aata')});dis.type('biscuit khatam');dis.$('stock-review').click();await dis.tick();await dis.tick();a.equal(dis.requests.length,1);a.equal(dis.f('item'),'');a.equal(dis.$('stock-ai-note').hidden,true);
 const agree=page({reply:stockout('biscuit')});agree.type('biscuit khatam');agree.$('stock-review').click();await agree.tick();await agree.tick();a.equal(agree.f('item'),'biscuit');a.equal(agree.$('stock-ai-note').hidden,false);
 a.equal(SI.agrees({kind:'stockout',item:'We have run rice bags'},{kind:'stockout',item:'rice'}),true);a.equal(SI.agrees({kind:'stockout',item:'rice'},{kind:'request',item:'rice'}),false);a.equal(SI.agrees({kind:'stockout',item:'sugar'},{kind:'stockout',item:'rice'}),false);a.equal(SI.agrees({kind:'stockout',item:'price tag'},{kind:'stockout',item:'rice'}),false,'whole words only');});
test('service unavailable (failure, 500, disabled, budget): the app\'s own reading is shown as before, with an honest note, no AI note, no write',async()=>{
 for(const reply of [null,{ok:false,reason:'disabled'},{ok:false,reason:'budget_total'},{ok:false,reason:'provider_error'},'garbage']){
  const x=page({reply});const before=x.stored();x.type('biscuit khatam');x.$('stock-review').click();await x.tick();await x.tick();a.equal(x.requests.length,1);a.equal(x.f('item'),'biscuit');a.equal(x.$('stock-ai-note').hidden,true);a.match(x.$('stock-status').textContent,/AI reading was not available/);a.equal(x.stored(),before);}});
test('repeated clicks send one request; edit, language, screen, lock and sign-out while reading drop the answer; sign-out sends nothing',async()=>{
 const x=page({reply:t=>NOTES[t]});x.w.__hold=true;x.type('We have run out of rice, buy 5 bags');x.$('stock-review').click();x.$('stock-review').click();x.$('stock-review').click();await x.tick();a.equal(x.requests.length,1,'review button is disabled while reading');a.equal(x.$('stock-review').disabled,true);
 x.release();await x.tick();await x.tick();a.equal(x.f('item'),'rice');a.equal(x.$('stock-review').disabled,false);
 for(const [name,change] of Object.entries({'edit':y=>{y.type('Need to replenish soap, 12 bars');},'language':y=>y.setLang('hi-IN'),'screen':y=>y.w.document.querySelector('[data-screen="questions"]').click(),'lock':y=>{y.w.BolKhataAccountLocked=true;},'account loaded':y=>y.w.document.dispatchEvent(new y.w.Event('bolkhata-account-loaded'))})){
  const y=page({reply:t=>NOTES[t]});y.w.__hold=true;y.type('We have run out of rice, buy 5 bags');y.$('stock-review').click();await y.tick();a.equal(y.requests.length,1,name);change(y);y.release();await y.tick();await y.tick();a.equal(y.shown(),false,name);a.equal(y.f('item'),'',name);a.equal(y.$('stock-ai-note').hidden,true,name);a.equal(y.$('stock-review').disabled,false,name);}
 // hosted sign-out (no session): the bearer client sends nothing and the local reading is shown with the honest note
 const z=page({reply:t=>NOTES[t]});z.w.BolKhataCloudClient={auth:{getSession:async()=>({data:{session:null}})}};z.type('biscuit khatam');z.$('stock-review').click();await z.tick();await z.tick();a.equal(z.requests.length,0,'signed out: nothing sent');a.match(z.$('stock-status').textContent,/AI reading was not available/);
 // owner changes during the request: answer dropped to the local reading
 const q=page({reply:t=>NOTES[t]});let n=0;q.w.BolKhataCloudClient={auth:{getSession:async()=>({data:{session:{access_token:'t'.repeat(30),user:{id:n++===0?'u1':'u2'}}}})}};q.type('We have run out of rice, buy 5 bags');q.$('stock-review').click();await q.tick();await q.tick();await q.tick();a.equal(q.requests.length,1);a.equal(q.$('stock-ai-note').hidden,true,'a changed owner means the AI answer is not used');});
test('opted-in Hindi comma note through the real click, localized messages',async()=>{
 const x=page({lang:'hi-IN',reply:t=>({ok:true,decision:'ask',reason:'x'})});x.type('चावल, चीनी खत्म');x.$('stock-review').click();await x.tick();await x.tick();a.equal(x.requests.length,1);a.equal(x.f('item'),'');a.match(x.$('stock-status').textContent,/सुरक्षित रूप से नहीं पढ़ सका/);
 const ok=page({lang:'hi-IN',reply:t=>stockout('चावल',{quantity:'5 बोरी'})});ok.type('चावल खत्म हो गया, 5 बोरी मंगवाना');ok.$('stock-review').click();await ok.tick();await ok.tick();a.equal(ok.f('item'),'चावल');a.equal(ok.f('quantity'),'5 बोरी');a.equal(ok.$('stock-ai-note').hidden,false);});
