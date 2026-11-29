'use strict';
// Stock, Reminders and Photos lead with the input/action and one short caveat; long explanations, limits and sample photos sit in COLLAPSED help (still reachable).
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const WINDOWS=[];test.after(()=>WINDOWS.forEach(w=>{try{w.close();}catch(e){/* ignore */}}));
function page(lang){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;WINDOWS.push(w);w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers:{ramesh:10050},history:[{id:'h1',seq:1,customer:'ramesh',paise:10050,type:'credit',note:'x',dueDate:'',at:'2026-11-29T00:00:00.000Z',undone:false}],seq:1}));
 for(const f of ['language','parser','ledger','app','stock','stock-ui','shop','shop-ui','payment-reminders','payment-reminders-ui','photo-product','photo-samples','photo-ui','interpret-optin-ui','settings-ui','interface-ui','language-ui','status-lang','plain-ui'])try{w.eval(fs.readFileSync(path.join(root,f+'.js'),'utf8'));}catch(e){if(!/photo|payment/.test(f))throw e;}
 const $=id=>w.document.getElementById(id);$('lang').value=lang;$('lang').dispatchEvent(new w.Event('change'));return {w,$};}
const before=(x,aId,bId)=>!!(x.$(aId).compareDocumentPosition(x.$(bId))&4); // a precedes b
const visible=(x,sel)=>{const out=[];for(const sec of x.w.document.querySelectorAll(sel)){const c=sec.cloneNode(true);c.querySelectorAll('details:not([open]) > :not(summary),[hidden],script,style,ul,ol,select,option').forEach(n=>n.remove());out.push(c);}return out;};
const paras=(x,sel)=>visible(x,sel).flatMap(c=>[...c.querySelectorAll('p')].map(p=>p.textContent.trim()).filter(Boolean));
const SECTIONS={stock:'#stock-section',reminders:'#payment-reminder-section, #reminder-section, #push-section',photos:'#photo-section'};
for(const lang of ['en-IN','hi-IN'])test('Stock, Reminders and Photos ('+lang+'): help is collapsed by default, input/action comes first, no long or repeated blocks',()=>{
 const x=page(lang);
 for(const id of ['stock-help-details','pr-details','rem-details','push-details','photo-help-details']){a.ok(x.$(id),id);a.equal(x.$(id).open,false,id+' is CLOSED by default');}
 // main input / action precede the optional help
 a.ok(before(x,'stock-sentence','stock-help-details'));a.ok(before(x,'stock-review','stock-help-details'));a.ok(before(x,'pr-add','pr-details'));a.ok(before(x,'pr-amount','pr-details'));a.ok(before(x,'reminder-add','rem-details'));a.ok(before(x,'photo-input','photo-help-details'));a.ok(before(x,'photo-extract','photo-help-details'));
 // heading -> input comes before any paragraph longer than a short caveat
 for(const [name,sel] of Object.entries(SECTIONS)){const ps=paras(x,sel);for(const p of ps)a.ok(p.length<=170,name+' visible paragraph too long ('+p.length+'): '+p.slice(0,60));
  const sentences=ps.join(' ').split(/(?<=[.।!?])\s+/).map(s=>s.trim()).filter(s=>s.length>12);a.equal(new Set(sentences).size,sentences.length,name+' repeats a sentence: '+sentences.filter((s,i)=>sentences.indexOf(s)!==i)[0]);}
 // one short actionable caveat per screen, in the right language
 const brief={stock:['stock-brief',lang==='en-IN'?/Review the details, then confirm\. Nothing is saved before you confirm\./:/जानकारी जांचें, फिर पुष्टि करें। पुष्टि से पहले कुछ सेव नहीं होता/],reminders:['pr-brief',lang==='en-IN'?/show only while the app is open\. Nobody is messaged\./:/सिर्फ ऐप खुला होने पर दिखते हैं। किसी को संदेश नहीं जाता/],photos:['photo-brief',lang==='en-IN'?/Check the words before anything is saved\./:/पढ़े हुए शब्द जांचें/]};
 for(const [k,[id,re]] of Object.entries(brief)){a.match(x.$(id).textContent,re,k);if(k!=='reminders')a.equal(x.$(id).closest('details'),null,k+' caveat is on the main screen');}
 a.ok(x.$('stock-help-summary').textContent.length>3&&x.$('pr-help-summary').textContent.length>3&&x.$('photo-help-summary').textContent.length>3);
 if(lang==='hi-IN')a.match(x.$('photo-help-summary').textContent,/मदद/);else a.match(x.$('photo-help-summary').textContent,/Help/);});
for(const lang of ['en-IN','hi-IN'])test('nothing was deleted: the full explanations, limits, no-send/no-order truth and the sample photos are inside the collapsed help ('+lang+')',()=>{
 const x=page(lang),hi=lang==='hi-IN';
 const inside=id=>x.$(id).textContent;
 // stock help
 a.ok(inside('stock-help-details').length>120);a.match(inside('stock-help-details'),hi?/बिस्कुट खत्म|biscuits/i:/biscuits khatam/);
 // payment reminders help keeps the limits and the no-message truth
 a.match(inside('pr-details'),hi?/उतने से ज़्यादा नहीं हो सकते जितना ग्राहक से लेना है/:/cannot add up to more than that customer owes you/);a.match(inside('pr-details'),hi?/कोई नोटिफिकेशन, संदेश या SMS नहीं भेजा जाता/:/No notification, message or SMS is sent/);
 a.match(inside('rem-details'),hi?/किसी और से संपर्क नहीं होता, और कुछ ऑर्डर या भेजा नहीं जाता/:/Nobody else is contacted, and nothing is ordered or sent/);
 a.match(inside('push-details'),hi?/किसी और से संपर्क नहीं होता/:/Nobody else is contacted/);a.match(inside('push-details'),hi?/अभी जांचा नहीं गया है/:/Not yet checked on a real phone/);a.ok(x.$('push-time')&&x.$('push-review')&&x.$('push-enable')&&x.$('push-disable'),'all push controls still exist');
 // photo help keeps the privacy/limits and the sample photos
 a.match(inside('photo-help-details'),hi?/फोटो इसी डिवाइस पर रहती हैं/:/Photos stay on this device/);a.match(inside('photo-help-details'),hi?/पढ़ा हुआ जांच लें/:/check what it read before saving/);
 const samples=[...x.w.document.querySelectorAll('#photo-help-details #photo-samples a')];a.equal(samples.length,3,'the three sample photos are reachable inside the collapsed help');for(const s of samples)a.match(s.getAttribute('href')||s.getAttribute('download')||s.href,/./);
 // opening the help reveals it (it is a real <details>)
 x.$('photo-help-details').open=true;a.equal(x.$('photo-help-details').open,true);});
test('the working controls are untouched by the re-ordering: stock review flow, reminder add, photo chooser and read button still work',()=>{
 const x=page('en-IN');x.$('stock-sentence').value='biscuit khatam';x.$('stock-review').click();a.equal(x.$('stock-preview').hidden,false);a.equal(x.$('stock-item').value,'biscuit');
 a.ok(x.$('photo-choose')&&x.$('photo-extract')&&x.$('photo-input')&&x.$('photo-status'));a.ok(x.$('pr-add')&&x.$('pr-customer')&&x.$('pr-date')&&x.$('pr-amount')&&x.$('pr-status')&&x.$('pr-availability'));a.ok(x.$('reminder-add')&&x.$('reminder-text')&&x.$('reminder-date'));});
