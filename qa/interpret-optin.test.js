'use strict';
// Visible opt-in for the optional Gemini understanding. Fake fetch only: no provider, no key, no server.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
function page({stored,lang,cloud,blockStorage}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(stored!==undefined&&stored!==null)w.localStorage.setItem('bolkhata-interpret',stored);
 if(blockStorage){const real=w.localStorage;Object.defineProperty(w,'localStorage',{get(){throw new Error('blocked');}});void real;}
 const requests=[];w.fetch=(u,o)=>{if(String(u).includes('understand'))requests.push({u,body:JSON.parse(o.body)});return Promise.resolve({ok:true,json:async()=>({ok:false,reason:'disabled'})});};
 w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 if(cloud)w.BolKhataCloudClient={auth:{getSession:async()=>({data:{session:cloud==='in'?{access_token:'t'.repeat(30),user:{id:'u1'}}:null}})}};
 for(const f of ['language.js','parser.js','interpret.js','question-intent.js','stock-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interpret-optin-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,5));
 const x={w,$,requests,tick,setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));},key:()=>{try{return w.localStorage.getItem('bolkhata-interpret');}catch(e){return 'blocked';}},
  toggle(){$('ai-optin').click();},
  async dispatchAll(){ // one transaction Save, one stock Save, one question: each would send a request if the switch were on
   $('sentence').value='Ramesh 100';$('review-btn').click();await tick();await tick();
   $('stock-sentence').value='aata finished';$('stock-review').click();await tick();await tick();
   $('shop-question').value='tell me about Sunita';$('shop-ask').click();await tick();await tick();}};
 if(lang)x.setLang(lang);return x;}

test('default OFF: unchecked, visible, enabled to turn on, nothing stored, and no request is ever sent from Save, stock or question while off',async()=>{
 const x=page({lang:'en-IN'});a.equal(x.$('ai-optin').checked,false);a.equal(x.$('ai-optin').disabled,false);a.equal(x.key(),null);a.equal(x.$('ai-optin-box').hidden,false);
 a.match(x.$('ai-optin-status').textContent,/Off\. Nothing is sent/);await x.dispatchAll();a.equal(x.requests.length,0,'no dispatch while off');});
test('toggle: on stores the existing switch and the next Save/stock/question dispatch one request each; off removes it and dispatch stops',async()=>{
 const x=page({lang:'en-IN'});x.toggle();a.equal(x.$('ai-optin').checked,true);a.equal(x.key(),'1');a.match(x.$('ai-optin-status').textContent,/On\./);
 await x.dispatchAll();const kinds=x.requests.map(r=>r.body.kind||'transaction').sort();a.deepEqual(kinds,['question','stock','transaction']);a.ok(x.requests.every(r=>Object.keys(r.body).every(k=>['text','kind','requestId'].includes(k))),'only the one note/question');
 x.requests.length=0;x.toggle();a.equal(x.$('ai-optin').checked,false);a.equal(x.key(),null);a.match(x.$('ai-optin-status').textContent,/Off/);
 x.$('sentence').value='Sunita 50';x.$('review-btn').click();await x.tick();await x.tick();a.equal(x.requests.length,0,'no dispatch after turning it off');});
test('persistence: the setting survives reload (stored value) and global-language changes, in both directions',async()=>{
 const x=page({stored:'1',lang:'en-IN'});a.equal(x.$('ai-optin').checked,true,'on after reload');x.setLang('hi-IN');a.equal(x.$('ai-optin').checked,true);x.setLang('en-IN');a.equal(x.$('ai-optin').checked,true);a.equal(x.key(),'1');
 const y=page({lang:'hi-IN'});a.equal(y.$('ai-optin').checked,false);y.setLang('en-IN');y.setLang('hi-IN');a.equal(y.$('ai-optin').checked,false);a.equal(y.key(),null);
 const z=page({stored:'0',lang:'en-IN'});a.equal(z.$('ai-optin').checked,false,'only "1" means on');});
test('localization: label, status, claims and bullet list are real Hindi and English and follow the language selector',()=>{
 const x=page({lang:'en-IN'}),en={title:x.$('ai-optin-title').textContent,label:x.$('ai-optin-label').textContent,status:x.$('ai-optin-status').textContent,more:x.$('ai-optin-more').textContent,points:[...x.$('ai-optin-points').children].map(l=>l.textContent)};
 x.setLang('hi-IN');const hi={title:x.$('ai-optin-title').textContent,label:x.$('ai-optin-label').textContent,status:x.$('ai-optin-status').textContent,more:x.$('ai-optin-more').textContent,points:[...x.$('ai-optin-points').children].map(l=>l.textContent)};
 for(const k of ['title','label','status','more'])a.notEqual(en[k],hi[k],k);a.match(en.title+en.label,/Gemini/);a.match(hi.title+hi.label,/Gemini/);a.match(hi.label,/[ऀ-ॿ]/);a.doesNotMatch(hi.status,/Nothing is sent/);
 a.equal(en.points.length,6);a.equal(hi.points.length,6);const E=en.points.join(' '),H=hi.points.join(' ');
 for(const re of [/one note or question/,/ledger, customer list, history and balances are never sent/,/Synthetic trial only/,/bounded test/,/allowance is used up/,/final Save or Confirm/,/signed in/])a.match(E,re);
 for(const re of [/एक नोट या सवाल/,/खाता-बही, ग्राहक सूची, इतिहास और बैलेंस कभी नहीं/,/नकली डेटा/,/सीमित टेस्ट/,/सीमा खत्म/,/सेव या पुष्टि/,/साइन इन/])a.match(H,re);
 x.$('ai-optin').click();a.match(x.$('ai-optin-status').textContent,/चालू है/);x.setLang('en-IN');a.match(x.$('ai-optin-status').textContent,/On\./);});
test('sign-in honesty: hosted + signed out cannot be turned on and says why; signed in can; a stored ON while signed out shows paused and can still be turned off',async()=>{
 const out=page({lang:'en-IN',cloud:'out'});await out.tick();a.equal(out.$('ai-optin').disabled,true);a.match(out.$('ai-optin-status').textContent,/Sign in to your demo account first/);await out.dispatchAll();a.equal(out.requests.length,0);
 const hi=page({lang:'hi-IN',cloud:'out'});await hi.tick();a.match(hi.$('ai-optin-status').textContent,/साइन इन/);
 const inn=page({lang:'en-IN',cloud:'in'});await inn.tick();a.equal(inn.$('ai-optin').disabled,false);inn.toggle();a.match(inn.$('ai-optin-status').textContent,/only that one note or question is sent to Gemini/);
 const paused=page({stored:'1',lang:'en-IN',cloud:'out'});await paused.tick();a.equal(paused.$('ai-optin').checked,true);a.equal(paused.$('ai-optin').disabled,false);a.match(paused.$('ai-optin-status').textContent,/paused until you sign in/);paused.toggle();a.equal(paused.key(),null);
 const local=page({lang:'en-IN'});local.toggle();a.match(local.$('ai-optin-status').textContent,/only if you are signed in and this app's server has the feature switched on/,'without hosted sign-in it does not pretend to know');});
test('blocked storage: cannot be turned on, says so honestly, nothing throws',()=>{
 const x=page({lang:'en-IN',blockStorage:true});a.equal(x.$('ai-optin').disabled,true);a.match(x.$('ai-optin-status').textContent,/blocking saved settings/);});
test('the opt-in file only reads/writes the existing switch: no fetch, no key, no server config, and the box sits next to the navigation',()=>{
 const src=fs.readFileSync(path.join(root,'interpret-optin-ui.js'),'utf8');a.doesNotMatch(src,/fetch\(|XMLHttpRequest|sendBeacon|apikey|api_key|API_KEY|service_role|supabase\.co|BOLKHATA_/i);a.match(src,/bolkhata-interpret/);
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');a.ok(html.indexOf('id="ai-optin-box"')>html.indexOf('<main>'),'the full explanation lives in Settings, not above the working screens');a.ok(html.indexOf('id="settings-section"')<html.indexOf('id="ai-optin-box"'));a.ok(html.indexOf('id="ai-chip"')>html.indexOf('aria-label="Shop screens"')&&html.indexOf('id="ai-chip"')<html.indexOf('<main>'),'only a compact status sits under the navigation');a.match(html,/<input type="checkbox" id="ai-optin">/);a.doesNotMatch(html,/<input type="checkbox" id="ai-optin"[^>]*checked/);});
