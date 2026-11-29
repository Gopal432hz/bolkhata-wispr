'use strict';
// "शिवांगी को कितना दिन है वापस": current money to return, or a number of days? Ask; never silently refuse or guess. Fake/no-cost.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const SH=require('../public/shop.js');
const ONE={customers:{'शिवांगी':12000,ramesh:5000},history:[],seq:0},TWO={customers:{'शिवांगी [दुकान]':12000,'शिवांगी [घर]':3000,ramesh:5000},history:[],seq:0},NONE={customers:{ramesh:5000},history:[],seq:0};
const EXACT='शिवांगी को कितना दिन है वापस';
function page({ledger=ONE,lang='hi-IN',optin=false}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(ledger));if(optin)w.localStorage.setItem('bolkhata-interpret','1');
 const spoken=[],calls=[];w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'E'},{lang:'hi-IN',name:'H'}],speak(u){spoken.push(u.text);},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 w.fetch=(u,o)=>{if(String(u).includes('understand'))calls.push(u);return Promise.resolve({ok:true,json:async()=>({ok:false,reason:'disabled'})});};
 for(const f of ['language.js','parser.js','interpret.js','question-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,5));
 const x={w,$,spoken,calls,tick,stored:()=>w.localStorage.getItem('bolkhata-ledger-v1'),setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));},type(t){$('shop-question').value=t;$('shop-question').dispatchEvent(new w.Event('input'));},
  async ask(t){x.type(t);$('shop-ask').click();await tick();await tick();},btns:()=>[...w.document.querySelectorAll('#shop-customer-choices button')],text:()=>$('shop-answer').textContent};x.setLang(lang);return x;}
test('detector: only a day word + return word with NO explicit duration/date/period wording',()=>{
 a.deepEqual(SH.returnDay(EXACT),{customerText:'शिवांगी'});a.ok(SH.returnDay('shivangi ko kitna din hai wapas'));
 for(const t of ['शिवांगी कितने दिन में वापस देगी','shivangi kitne din mein wapas','शिवांगी का 15 नवंबर का बाकी','शिवांगी का पिछले हफ्ते का बाकी','शिवांगी को आज वापस','शिवांगी को कितना है वापस','शिवांगी का बाकी','शिवांगी को 10 दिन वापस','how many days until Shivangi returns'])a.equal(SH.returnDay(t),null,t);});
for(const lang of ['hi-IN','en-IN'])test('exact owner sentence ('+lang+'): two choices, nothing guessed, nothing changed, no model call even when opted in',async()=>{
 const x=page({lang,optin:true});const before=x.stored();await x.ask(EXACT);
 a.equal(x.btns().length,2);a.match(x.text(),lang==='hi-IN'?/दो मतलब/:/two things/);a.ok(!/\d+(\.\d+)?\s*(रुपये|rupees)/.test(x.text()),'no balance shown before the choice');a.equal(x.spoken.length,0,'the question prompt is not spoken');a.equal(x.stored(),before);a.equal(x.calls.length,0,'clarification consumes no model call');
 x.btns()[0].click();await x.tick();a.match(x.text(),/120|१२०/);a.match(x.text(),/शिवांगी|Shivangi|shivangi/i);a.equal(x.calls.length,0);a.equal(x.stored(),before);a.equal(x.spoken.length,1,'the chosen answer is spoken once');
 const y=page({lang,optin:true});await y.ask(EXACT);y.btns()[1].click();await y.tick();a.match(y.text(),/दिन|day/i);a.match(y.text(),lang==='hi-IN'?/रिमाइंडर/:/Reminders screen/);a.doesNotMatch(y.text(),/120/);a.equal(y.calls.length,0);a.equal(y.stored(),JSON.stringify(ONE));});
test('two Shivangi identities: meaning first, then the existing identity choice; no guessed account; no writes',async()=>{
 const x=page({ledger:TWO});const before=x.stored();await x.ask(EXACT);a.equal(x.btns().length,2);x.btns()[0].click();await x.tick();
 const names=x.btns().map(b=>b.textContent).sort();a.deepEqual(names,['शिवांगी [घर]','शिवांगी [दुकान]']);a.ok(!/\d+\s*रुपये/.test(x.text()),'still no guessed balance');a.equal(x.stored(),before);
 x.btns().find(b=>b.textContent==='शिवांगी [घर]').click();await x.tick();a.match(x.text(),/30/);a.equal(x.stored(),before);
 const y=page({ledger:TWO});await y.ask(EXACT);y.btns()[1].click();await y.tick();a.equal(y.btns().length,0,'the due-date meaning needs no identity');a.equal(y.stored(),JSON.stringify(TWO));});
test('no saved customer: reported at once, no clarification, no guess; records unchanged',async()=>{
 const x=page({ledger:NONE});const before=x.stored();await x.ask(EXACT);a.equal(x.btns().length,0);a.match(x.text(),/शिवांगी|नाम/);a.equal(x.stored(),before);});
test('genuine date/period refusals are preserved: explicit "कितने दिन में", a dated and a historical question',async()=>{
 for(const q of ['शिवांगी कितने दिन में वापस देगी','शिवांगी का 15 नवंबर का बाकी','शिवांगी का पिछले हफ्ते का बाकी','शिवांगी का कितने दिन का बाकी']){const x=page();const before=x.stored();await x.ask(q);a.equal(x.btns().length,0,q);a.match(x.text(),/दिन|तारीख|अवधि|नवंबर|हफ्ते|week|period|date/i,q);a.doesNotMatch(x.text(),/120/,q);a.equal(x.stored(),before);}
 const en=page({lang:'en-IN'});await en.ask('Shivangi ka last week ka balance');a.equal(en.btns().length,0);a.match(en.text(),/period|date/i);});
test('stale clarification: edit, language switch, record change drop the choice and show no answer',async()=>{
 for(const [name,change] of Object.entries({'edit':x=>x.type(EXACT+' '),'language':x=>x.setLang('en-IN'),'records':x=>x.w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(NONE))})){const x=page();await x.ask(EXACT);a.equal(x.btns().length,2,name);const btns=x.btns();change(x);if(name==='records')btns[0].click();await x.tick();a.ok(!/120/.test(x.text()),name);a.equal(x.spoken.length,0,name);}});
