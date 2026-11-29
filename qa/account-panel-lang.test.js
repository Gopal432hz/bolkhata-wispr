'use strict';
// The hosted account panel in Hindi and English through the same global language control. A stub sign-in client stands in for the hosted service (no network, no real
// account, no cloud write). Real module source is loaded: account-auto-ui.js, cloud-ui.js, account-state.js, account-merge.js, snapshot.js.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const WINDOWS=[];test.after(()=>WINDOWS.forEach(w=>{try{w.close();}catch(e){/* ignore */}}));
const SCRIPTS=['account-bootstrap','language','parser','ledger','app','stock','stock-ui','shop','shop-ui','snapshot','cloud-ui','account-merge','account-state','account-auto-ui','interpret-optin-ui','settings-ui','interface-ui','language-ui','status-lang','plain-ui'];
function page({lang='hi-IN',session=null,accountMode=false,loginError='Invalid login credentials',email=''}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;WINDOWS.push(w);w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};
 if(accountMode)w.localStorage.setItem('bolkhata-account-mode','1');
 const chain={select(){return this;},eq(){return this;},maybeSingle:async()=>({data:null,error:null}),update(){return this;},insert(){return this;}};
 const client={auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session&&session.user},error:null}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},signOut:async()=>({error:null}),signInWithPassword:async()=>({data:{},error:{message:loginError}}),signUp:async()=>({data:{},error:{message:loginError}})},from:()=>chain};
 w.BOLKHATA_CLOUD={url:'https://stub.invalid',key:'stub-key'};w.supabase={createClient:()=>client};
 for(const f of SCRIPTS)w.eval(fs.readFileSync(path.join(root,f+'.js'),'utf8'));
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,15));
 if(email)$('account-name').value=email;
 const x={w,$,tick,setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));},reveal(){w.document.querySelector('#account-section details').open=true;}};x.setLang(lang);return x;}
// visible text of the account panel and the live statuses, minus user-entered values
function panelText(x){const c=x.$('account-section').cloneNode(true);c.querySelectorAll('script,style,input,textarea,[hidden]').forEach(n=>n.remove());return c.textContent.replace(/\s+/g,' ');}
const ALLOWED=/Supabase|iPhone|SMS|iOS|OK|ID|URL/g;
function strayEnglish(t){return (t.replace(ALLOWED,' ').match(/[A-Za-z]{3,}/g)||[]);}

test('hosted panel is visible (the local-demo hiding is not in effect) and every heading/button/helper/collapsed paragraph is Hindi in Hindi, English in English',async()=>{
 const hi=page({lang:'hi-IN'});await hi.tick();hi.reveal();
 a.equal(hi.w.document.documentElement.classList.contains('local-demo'),false);a.equal(hi.$('account-section').hidden,false);
 a.deepEqual(strayEnglish(panelText(hi)),[],'no stray English in the Hindi panel: '+strayEnglish(panelText(hi)).join(','));
 const H={'acct-summary':'ऑनलाइन खाता और बैकअप','acct-title':'आपका दुकान खाता','auto-enable':'मेरी दुकान खोलें और अपने आप सेव करें','auto-export':'अकाउंट का बैकअप डाउनलोड करें','auto-retry':'बाकी रिकॉर्ड फिर भेजें','auto-cloud-review':'अकाउंट की मौजूदा कॉपी जांचें','auto-import-review':'साइन इन से पहले के रिकॉर्ड जांचें','auto-backup-review':'बैकअप से वापस लाने से पहले जांचें','auto-import-confirm':'जांचे हुए रिकॉर्ड वापस लाने की पुष्टि करें','account-create':'डेमो अकाउंट बनाएं','account-login':'साइन इन करें','account-logout':'साइन आउट करें'};
 for(const [id,t] of Object.entries(H))a.equal(hi.$(id).textContent,t,id);
 a.match(hi.$('acct-help').textContent,/चुपचाप खाते में नहीं डाले जाते/);a.match(panelText(hi),/प्रोटोटाइप अकाउंट स्टोरेज Supabase \(मुंबई\) में है।.*मुफ्त प्रोजेक्ट 7 दिन/,'the collapsed paragraph is translated (provider name kept: it is inside the collapsed details)');
 a.match(panelText(hi),/अकाउंट का ईमेल/);a.match(panelText(hi),/पासवर्ड, कम से कम 12 अक्षर/);
 const en=page({lang:'en-IN'});await en.tick();en.reveal();a.equal(en.$('acct-title').textContent,'Your shop account');a.equal(en.$('auto-enable').textContent,'Open my shop account and automatic saving');a.equal(en.$('account-login').textContent,'Sign in');a.equal(en.$('auto-import-confirm').textContent,'Confirm reviewed account restore / import');
 a.doesNotMatch(panelText(en),/[ऀ-ॿ]/,'no Hindi leaks into the English panel');
 // switching back and forth lands on the right language each time
 hi.setLang('en-IN');a.equal(hi.$('auto-enable').textContent,'Open my shop account and automatic saving');a.doesNotMatch(panelText(hi),/[ऀ-ॿ]/);hi.setLang('hi-IN');a.deepEqual(strayEnglish(panelText(hi)),[]);});
test('every sentence the account modules can show is translated: all BT() literals and all error messages in the account/cloud/snapshot sources have a Hindi pair',()=>{
 const pairs=new JSDOM('<p></p>',{runScripts:'outside-only'}).window;const win=pairs;win.eval("var document={getElementById:function(){return null}}");
 const src=fs.readFileSync(path.join(root,'language.js'),'utf8');const w=new JSDOM('<select id="lang"></select>',{runScripts:'outside-only'}).window;w.eval(src);const P=w.BolKhataTranslations;
 const files=['account-auto-ui.js','cloud-ui.js','push-ui.js','snapshot.js','account-state.js','account-merge.js'];const missing=[];let n=0;
 for(const f of files){const t=fs.readFileSync(path.join(root,f),'utf8');for(const m of t.matchAll(/BT\('((?:[^'\\]|\\.)*)'\)/g)){n++;const k=m[1].replace(/\\'/g,"'").replace(/\\n/g,'\n');if(!P[k]||!/[ऀ-ॿ]/.test(P[k]))missing.push(f+': '+k);}
  if(f==='cloud-ui.js'||f==='snapshot.js')for(const m of t.matchAll(/Error\('((?:[^'\\]|\\.)*)'\)/g)){const k=m[1].replace(/\\'/g,"'");if(/[A-Za-z]{4}/.test(k)&&!P[k])missing.push(f+' error: '+k);}}
 a.ok(n>80,'scanned '+n+' literals');a.deepEqual(missing,[]);});
test('live statuses built from a known sentence plus a value stay truthful across a language switch: values, numbers, e-mail addresses and exact error details are kept',async()=>{
 const x=page({lang:'en-IN'});await x.tick();const st=x.$('auto-status');
 for(const [en,hiHas] of [['Saved to your private account. Revision 7.',/अकाउंट|रिवीजन|संस्करण|7\./],['Saved on this device. Cloud upload pending: network down',/network down/]]){
  x.setLang('en-IN');st.textContent=en;x.setLang('hi-IN');a.notEqual(st.textContent,'Language changed. Repeat the action to see a new message.'.length?'':'',en);a.doesNotMatch(st.textContent,/Language changed|भाषा बदली|दोबारा करें/,'the real message is not replaced by a generic note');a.match(st.textContent,hiHas,'values kept: '+st.textContent);
  x.setLang('en-IN');a.equal(st.textContent,en,'and back to the exact English');}
 // an e-mail address inside a status is never rewritten
 const mail='Priya.S@Example.com';x.setLang('en-IN');x.$('account-status').textContent='Signed in as '+mail+'. Review upload or restore. Synthetic data only.';x.setLang('hi-IN');a.ok(x.$('account-status').textContent.includes(mail),x.$('account-status').textContent);a.match(x.$('account-status').textContent,/[ऀ-ॿ]/);x.setLang('en-IN');a.equal(x.$('account-status').textContent,'Signed in as '+mail+'. Review upload or restore. Synthetic data only.');
 // an unknown message is kept exactly, never hidden
 x.$('auto-status').textContent='Quota exceeded: code 42';x.setLang('hi-IN');a.equal(x.$('auto-status').textContent,'Quota exceeded: code 42');});
test('errors: a known sentence is translated; an unknown English error keeps its exact detail next to the Hindi explanation; Devanagari passes through; English mode is untouched',()=>{
 const x=page({lang:'hi-IN'});const E=x.w.BolKhataError;a.equal(E('Sign in to the demo account first.'),'पहले डेमो अकाउंट में साइन इन करें।');
 const t=E('Invalid login credentials');a.match(t,/Invalid login credentials/);a.match(t,/[ऀ-ॿ]/);a.equal(E('पहले साइन इन करें'),'पहले साइन इन करें');
 x.setLang('en-IN');a.equal(x.w.BolKhataError('Invalid login credentials'),'Invalid login credentials');});
test('a real sign-in failure from the stub shows the exact reason in both languages (not a generic message), and user-entered values are never translated or cleared',async()=>{
 for(const lang of ['hi-IN','en-IN']){const x=page({lang,email:'Priya.S@Example.com',loginError:'Invalid login credentials'});await x.tick();x.$('account-password').value='Secret-pass-123456';x.$('account-login').click();await x.tick();await x.tick();
  const t=x.$('account-status').textContent;a.match(t,/Invalid login credentials/,lang+': exact reason visible: '+t);if(lang==='hi-IN')a.match(t,/[ऀ-ॿ]/);
  x.setLang(lang==='hi-IN'?'en-IN':'hi-IN');x.setLang(lang);a.equal(x.$('account-name').value,'Priya.S@Example.com');a.equal(x.$('account-password').value,'','the module clears the password after every attempt (unchanged); language switches never refill or translate it');}});
test('signed-in stub in each language: the owner e-mail is shown as written; sign-out keeps its meaning; saved customer names on other screens are not touched by the panel',async()=>{
 const session={user:{id:'u1',email:'owner.name@example.com'},access_token:'t'.repeat(30)};
 for(const lang of ['hi-IN','en-IN']){const x=page({lang,session});x.w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers:{'Priya Stores':5000},history:[],seq:0}));await x.tick();await x.tick();x.reveal();
  const t=x.$('account-status').textContent;a.match(t,/owner\.name@example\.com/);a.equal(x.$('account-logout').textContent,lang==='hi-IN'?'साइन आउट करें':'Sign out');x.setLang(lang==='hi-IN'?'en-IN':'hi-IN');x.setLang(lang);a.match(x.$('account-status').textContent,/owner\.name@example\.com/);
  a.equal(x.w.localStorage.getItem('bolkhata-ledger-v1'),JSON.stringify({customers:{'Priya Stores':5000},history:[],seq:0}),'records untouched by language changes');}});
test('semantics are unchanged: account-mode gating, restore review and reset contracts still hold in the module source',()=>{
 const src=fs.readFileSync(path.join(root,'account-auto-ui.js'),'utf8');a.match(src,/window\.BolKhataAutoAccount=\{flush:flush,open:open,engine:E\}/);a.match(src,/function gate\(locked\)/);a.match(src,/Nothing changes until you confirm/);a.match(src,/E\.acceptCloud|E\.adopt/);
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');for(const id of ['auto-enable','auto-export','auto-retry','auto-cloud-review','auto-import-review','auto-backup-review','auto-import-confirm','account-create','account-login','account-logout','auto-status','account-status','account-name','account-password'])a.ok(html.includes('id="'+id+'"'),id);});

test('hosted config: the footer storage note follows the language switch, states device-vs-signed-in backup conditionally, and never claims anything is saved or backed up',async()=>{
 const EN='Fictional demo. Records are kept in this browser. They are backed up online only when you are signed in and the account status says so; until then they exist only on this device.';
 const HI='काल्पनिक डेमो। रिकॉर्ड इसी ब्राउज़र में रहते हैं। ऑनलाइन बैकअप तभी होता है जब आप साइन इन हों और अकाउंट की स्थिति ऐसा बताए; तब तक वे सिर्फ इस डिवाइस पर हैं।';
 for(const start of ['hi-IN','en-IN']){const x=page({lang:start});await x.tick();const n=x.$('demo-storage-note');a.equal(n.textContent,start==='hi-IN'?HI:EN);
  x.setLang('en-IN');a.equal(n.textContent,EN);a.doesNotMatch(n.textContent,/[\u0900-\u097F]/);x.setLang('hi-IN');a.equal(n.textContent,HI);a.doesNotMatch(n.textContent,/Fictional|Records|browser/);}
 // the original long English paragraph is gone in the hosted build, and no wording promises a save or backup
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');const x=page({lang:'en-IN'});a.doesNotMatch(x.$('demo-storage-note').textContent,/Cloud backup exists only in a separately configured/);a.match(x.$('demo-storage-note').textContent,/backed up online only when you are signed in and the account status says so/,'the backup is conditional on being signed in and on the real status');a.doesNotMatch(x.$('demo-storage-note').textContent,/already backed up|has been (saved|backed up)|your data is (safe|saved)|is saved/i);
 // the live account status (unsaved / pending / offline) is a separate element and is untouched by the note
 x.$('auto-status').textContent='Saved on this device. Cloud upload pending: network down';x.setLang('hi-IN');a.match(x.$('auto-status').textContent,/network down/);a.equal(x.$('demo-storage-note').textContent,HI);});
test('local-demo (no hosted config) keeps its own device-only wording',()=>{
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;WINDOWS.push(w);w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.BOLKHATA_CLOUD=null;
 for(const f of ['account-bootstrap','language','parser','ledger','app','stock','stock-ui','shop','shop-ui','interface-ui','language-ui'])w.eval(fs.readFileSync(path.join(root,f+'.js'),'utf8'));
 const d=w.document.getElementById('demo-storage-note');w.document.getElementById('lang').value='en-IN';w.document.getElementById('lang').dispatchEvent(new w.Event('change'));a.match(d.textContent,/Fictional local demo\. Records stay in this browser after refresh\. .* This is not cloud backup\./);});
