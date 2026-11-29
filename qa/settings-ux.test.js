'use strict';
// Settings and the compact status: optional, technical and legal text lives in Settings; the working screens stay short. Fake data only, no provider.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
function page({lang='en-IN',stored,cloud,reply}={}){
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(stored)w.localStorage.setItem('bolkhata-interpret',stored);const requests=[];
 w.fetch=(u,o)=>{if(String(u).includes('understand')){requests.push(u);return Promise.resolve({ok:true,json:async()=>reply});}return Promise.resolve({ok:true,json:async()=>({})});};
 w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 if(cloud)w.BolKhataCloudClient={auth:{getSession:async()=>({data:{session:cloud==='in'?{access_token:'t'.repeat(30),user:{id:'u1'}}:null}})}};
 for(const f of ['language.js','parser.js','interpret.js','question-intent.js','stock-intent.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interpret-optin-ui.js','settings-ui.js','interface-ui.js','language-ui.js','plain-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),tick=()=>new Promise(r=>setTimeout(r,5));
 const x={w,$,tick,requests,setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));},visible:id=>!$(id).classList.contains('page-hidden')};x.setLang(lang);return x;}
const FORBIDDEN=/Gemini|Wispr|eSpeak|Supabase|Vercel|Flow\b|provider|token|API|synthetic voice/i;
// visible text of a working screen: everything in [data-page] sections except collapsed <details> content and hidden elements
function screenText(w,page){let t='';for(const sec of w.document.querySelectorAll('[data-page="'+page+'"]')){const c=sec.cloneNode(true);c.querySelectorAll('details:not([open]) > :not(summary), [hidden], script, style').forEach(n=>n.remove());t+=' '+c.textContent;}return t.replace(/\s+/g,' ');}

test('the large optional panel is gone from the main view; Settings is a nav item in both languages and opens its own screen',()=>{
 const x=page();a.equal(x.w.document.querySelector('[data-page] #ai-optin-box'),null);a.ok(x.$('ai-optin-box').closest('#settings-section'));
 const nav=x.w.document.querySelector('nav [data-screen="settings"]');a.equal(nav.textContent,'Settings');x.setLang('hi-IN');a.equal(nav.textContent,'सेटिंग्स');
 a.equal(x.visible('settings-section'),false,'closed by default');nav.click();a.equal(x.visible('settings-section'),true);for(const p of ['home','ledger','restock','questions','reminders','tools'])for(const sec of x.w.document.querySelectorAll('[data-page="'+p+'"]'))if(sec.id!=='account-section')a.ok(sec.classList.contains('page-hidden'),p);
 x.w.document.querySelector('[data-screen="home"]').click();a.equal(x.visible('settings-section'),false);});
test('Settings stays reachable when the account is locked/signed out',()=>{
 const x=page();x.w.BolKhataAccountLocked=true;x.w.document.querySelector('nav [data-screen="settings"]').click();a.equal(x.visible('settings-section'),true);x.w.document.querySelector('[data-screen="ledger"]').click();a.equal(x.visible('settings-section'),false,'other screens still follow the lock');});
// everything a person actually sees on a screen: whole page minus hidden/other-page parts and collapsed details (this includes header, nav, status chip and footer)
function pageText(w,page){w.document.querySelector('nav [data-screen="'+page+'"]').click();const c=w.document.body.cloneNode(true);c.querySelectorAll('.page-hidden,[hidden],script,style,details:not([open]) > :not(summary)').forEach(n=>n.remove());return c.textContent.replace(/\s+/g,' ');}
test('NO working screen shows provider or licence names anywhere on the page (header, nav, status chip, main, footer), in both languages; they live in Settings',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=page({lang});for(const p of ['home','ledger','restock','questions','reminders','tools']){const t=pageText(x.w,p);a.doesNotMatch(t,/Gemini|Wispr|eSpeak|Tesseract|Supabase|Vercel|GPL|Apache|licen[cs]e|लाइसेंस|provider|token|API|synthetic voice/i,lang+' '+p+': '+(t.match(/Gemini|Wispr|eSpeak|Tesseract|Supabase|Vercel|GPL|Apache|licen[cs]e|लाइसेंस/i)||[''])[0]);}}
 const s=page();const set=s.$('settings-section').textContent;a.match(set,/Gemini/);a.match(set,/Wispr Flow/);});
test('footer: one simple About/privacy link on every working screen opens Settings; the required licence and source links stay reachable there with their original targets',()=>{
 for(const lang of ['en-IN','hi-IN']){const x=page({lang});const link=x.$('about-link');a.equal(link.closest('footer').id,'about-footer');a.equal(link.textContent,lang==='en-IN'?'About, privacy and open-source notices':'परिचय, निजता और ओपन-सोर्स सूचनाएं','the nav labeller does not overwrite it');
  x.w.document.querySelector('nav [data-screen="ledger"]').click();a.equal(x.visible('settings-section'),false);link.click();a.equal(x.visible('settings-section'),true);
  const hrefs=[...x.$('about-licenses').querySelectorAll('a')].map(e=>e.getAttribute('href'));a.deepEqual(hrefs,['licenses/espeak-GPL-3.txt','licenses/espeak-ng-1.49.1-source.tar.gz','licenses/tesseract-LICENSE.txt','licenses/supabase-LICENSE.txt','licenses/SPEECH-SOURCE.md','licenses/THIRD-PARTY-NOTICES.md']);a.match(x.$('about-licenses').textContent,lang==='en-IN'?/Open-source components: /:/ओपन-सोर्स हिस्से: /);a.match(x.$('about-help').textContent,lang==='en-IN'?/license texts and the source/:/लाइसेंस और सोर्स के लिंक/);}
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');a.equal((html.match(/<footer/g)||[]).length,2);a.doesNotMatch(html.slice(html.indexOf('<footer id="about-footer"')),/eSpeak|Tesseract|Supabase/);});
test('unsaved/offline/account status stays visible on working screens (nothing was hidden to remove names)',()=>{
 const x=page();for(const id of ['auto-status','demo-storage-note'])a.ok(x.$(id),id+' still present');a.equal(x.$('demo-storage-note').hidden,true);a.match(x.$('demo-storage-note').textContent,/Records are kept in this browser/);a.equal(x.$('storage-footer').hidden,false);});
test('Settings shows the full disclosure BEFORE enabling: current note only, never ledger/customers/history/balances, trial, bounded, review still required; opt-in is OFF and unchecked by default',()=>{
 for(const [lang,res] of [['en-IN',[/one note or question/,/ledger, customer list, history and balances are never sent/,/Synthetic trial only/,/bounded test/,/final Save or Confirm/,/signed in/]],['hi-IN',[/एक नोट या सवाल/,/खाता-बही, ग्राहक सूची, इतिहास और बैलेंस कभी नहीं/,/नकली डेटा/,/सीमित टेस्ट/,/सेव या पुष्टि/,/साइन इन/]]]){
  const x=page({lang});a.equal(x.$('ai-optin').checked,false);a.equal(x.w.localStorage.getItem('bolkhata-interpret'),null);const list=x.$('ai-optin-points');a.equal(list.closest('details'),null,'always visible, not collapsed');a.equal(list.children.length,6);for(const r of res)a.match(list.textContent,r);}});
test('compact status: off / needs sign-in / on / not available, localized, with a link to Settings; never silently on',async()=>{
 const off=page();a.equal(off.$('ai-chip-text').textContent,'Extra understanding: off');a.equal(off.$('ai-chip').dataset.state,'off');off.setLang('hi-IN');a.equal(off.$('ai-chip-text').textContent,'अतिरिक्त समझ: बंद');a.equal(off.$('ai-chip-link').textContent,'सेटिंग्स');
 off.$('ai-chip-link').click();a.equal(off.visible('settings-section'),true,'the chip leads to Settings');
 const on=page({stored:'1'});a.equal(on.$('ai-chip-text').textContent,'Extra understanding: on');a.equal(on.$('ai-chip').dataset.state,'on');
 const need=page({stored:'1',cloud:'out'});await need.tick();a.equal(need.$('ai-chip-text').textContent,'Extra understanding: needs sign-in');a.equal(need.$('ai-chip').dataset.state,'needs-sign-in');need.setLang('hi-IN');a.equal(need.$('ai-chip-text').textContent,'अतिरिक्त समझ: साइन इन चाहिए');
 const signedOutOff=page({cloud:'out'});await signedOutOff.tick();a.equal(signedOutOff.$('ai-chip').dataset.state,'off','not enabling anything on its own');
 // unavailable after a real failed request, active after a good one
 const down=page({stored:'1',reply:{ok:false,reason:'disabled'}});down.$('sentence').value='Ramesh 100';down.$('review-btn').click();await down.tick();await down.tick();a.equal(down.$('ai-chip').dataset.state,'unavailable');a.equal(down.$('ai-chip-text').textContent,'Extra understanding: not available right now');down.setLang('hi-IN');a.equal(down.$('ai-chip-text').textContent,'अतिरिक्त समझ: अभी उपलब्ध नहीं');
 const up=page({stored:'1',reply:{ok:true,decision:'propose',proposal:{customerText:'Ramesh',paise:10000,type:'credit',direction:'credit'}}});up.$('sentence').value='Ramesh 100';up.$('review-btn').click();await up.tick();await up.tick();a.equal(up.$('ai-chip').dataset.state,'on');});
test('toggling in Settings updates the compact status at once and still sends nothing while off',async()=>{
 const x=page({reply:{ok:false,reason:'disabled'}});x.$('sentence').value='Ramesh 100';x.$('review-btn').click();await x.tick();await x.tick();a.equal(x.requests.length,0);
 x.$('ai-optin').click();a.equal(x.$('ai-chip').dataset.state,'on');x.$('ai-optin').click();a.equal(x.$('ai-chip').dataset.state,'off');a.equal(x.w.localStorage.getItem('bolkhata-interpret'),null);});
test('honest demo and supplier labels and the no-automatic-ordering statement are kept',()=>{
 const x=page();a.match(x.w.document.querySelector('.demo-badge').textContent,/Fictional demo shop/);a.match(x.$('supplier-demo-disclaimer').textContent,/fictional/i);a.match(x.$('bulk-no-send').textContent,/No order placed, no payment and no message sent/);a.match(x.$('demo-help').textContent,/Nothing is ordered, no message is sent/);
 x.setLang('hi-IN');a.match(x.$('demo-help').textContent,/कुछ भी ऑर्डर नहीं होता, किसी को संदेश नहीं जाता/);});
test('stored customer names are never translated by the interface',()=>{
 const x=page();x.w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers:{Ramesh:10000,'Sunita Devi':5000},history:[],seq:0}));x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'));x.setLang('hi-IN');
 const t=x.w.document.body.textContent;a.match(t,/Ramesh/);a.match(t,/Sunita Devi/);a.doesNotMatch(t,/सुनीता देवी|रमेश \(/);});

test('plain-language headings and helper text on Stock, Reminders, Photos and Account keep every safety fact, in both languages',()=>{
 const need={'en-IN':{'pr-help':[/cannot add up to more than that customer owes you/,/Cancelling a reminder never changes a balance/],'pr-caveat':[/only inside this app while it is open/,/No notification, message or SMS is sent/],'rem-help':[/Nobody else is contacted, and nothing is ordered or sent/],'push-help':[/Nobody else is contacted/,/Not yet checked on a real phone/],'bulk-order-help':[/Nothing is ordered, paid or sent/],'photo-help':[/Photos stay on this device/,/check what it read before saving/,/downloads language files/],'acct-help':[/never silently put into the account/,/Sign in/]},
  'hi-IN':{'pr-help':[/उतने से ज़्यादा नहीं हो सकते जितना ग्राहक से लेना है/,/कोई बैलेंस नहीं बदलता/],'pr-caveat':[/सिर्फ इसी ऐप में/,/कोई नोटिफिकेशन, संदेश या SMS नहीं भेजा जाता/],'rem-help':[/किसी और से संपर्क नहीं होता, और कुछ ऑर्डर या भेजा नहीं जाता/],'push-help':[/किसी और से संपर्क नहीं होता/,/अभी जांचा नहीं गया है/],'bulk-order-help':[/कुछ ऑर्डर, भुगतान या भेजा नहीं जाता/],'photo-help':[/फोटो इसी डिवाइस पर रहती हैं/,/पढ़ा हुआ जांच लें/,/भाषा फाइलें डाउनलोड/],'acct-help':[/चुपचाप खाते में नहीं डाले जाते/,/साइन इन/]}};
 for(const lang of Object.keys(need)){const x=page({lang});for(const [id,res] of Object.entries(need[lang]))for(const r of res)a.match(x.$(id).textContent,r,lang+' '+id);
  const hs=['hist-title','stock-title','brand-title','restock-list-title','bulk-order-title','pr-title','rem-title','push-title','photo-title','photo-samples-title','acct-title','acct-summary'];for(const id of hs){const t=x.$(id).textContent;a.ok(t.length>3,id);a.doesNotMatch(t,/Owner reminders|Photo input|Owner account sync|Restock and requested brands|Closed-app|प्रोडक्ट इनपुट/,id+' old technical wording is gone');}}
 // hi/en differ, and the dynamic reminders block is re-applied after a re-render
 const y=page({lang:'en-IN'});const en=y.$('pr-title').textContent;y.setLang('hi-IN');a.notEqual(y.$('pr-title').textContent,en);y.w.document.dispatchEvent(new y.w.Event('bolkhata-updated'));return new Promise(r=>setTimeout(()=>{a.equal(y.$('pr-title').textContent,'पैसे वसूलने की याद दिलाएं');r();},10));});

test("small header details control opens retained settings",()=>{const x=page();x.$("demo-details-link").click();a.equal(x.visible("settings-section"),true);a.equal(x.$("ai-chip").style.display,"none");});
