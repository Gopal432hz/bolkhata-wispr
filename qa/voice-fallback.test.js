'use strict';
// Voice fallback clarity: the owner's CHOICE (device voice / app voice) and what ACTUALLY played are kept apart, a fallback is explained in plain words
// (no technical names on the working screen), and nothing speaks twice or plays stale audio. Fake speech engine and fake app voice only.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const CUST={customers:{ramesh:10050,'ramesh kumar':4500,sunita:-8500},history:[],seq:0};
function page(lang,opts){opts=opts||{};const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(CUST));w.BOLKHATA_VOICE_WAIT_MS=opts.wait||60;
 const voices=(opts.voices||[]).slice(),spoken=[],media=[],ended=[];let cancels=0;if(opts.engine)w.localStorage.setItem('bolkhata-voice-engine',opts.engine);
 const synth=new w.EventTarget();synth.getVoices=()=>voices;synth.speak=u=>spoken.push({text:u.text,voiceLang:u.voice&&u.voice.lang,lang:u.lang,u});synth.cancel=()=>{cancels++;};
 Object.defineProperty(w,'speechSynthesis',{value:synth,configurable:true});w.SpeechSynthesisUtterance=function(t){this.text=t;};
 if(opts.media){const f=opts.media(media);w.BolKhataBrowserMedia={speak:(t,l,cb)=>{ended.push(cb);return f(t,l,cb);},stopSpeech(){}};}
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,voices,spoken,media,ended,synth,cancels:()=>cancels,setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},ask(q){$('shop-question').value=q;$('shop-question').dispatchEvent(ev('input'));$('shop-ask').click();},
  shown:()=>[...$('shop-answer').querySelectorAll('p,li')].map(n=>n.textContent).join(' ')||$('shop-answer').textContent,status:()=>$('shop-voice-status').textContent,detail:()=>$('shop-voice-detail').textContent,
  sleep:ms=>new Promise(r=>setTimeout(r,ms)),addVoices(...v){voices.push(...v);synth.dispatchEvent(ev('voiceschanged'));}};x.setLang(lang);return x;}
const EN={lang:'en-IN',name:'Native English'},HI={lang:'hi-IN',name:'Google हिन्दी'};

const ENGINE='bolkhata-voice-engine';
test('device voice is used when a matching voice exists: plain status, identity only in the Settings detail, no fallback wording',async()=>{
 for(const [lang,plain] of [['en-IN','Playing in your device voice.'],['hi-IN','आपकी डिवाइस की आवाज़ में चल रहा है।']]){
  const x=page(lang,{voices:[EN,HI],media:()=>async()=>2});x.ask('ramesh kumar ka baaki');await x.sleep(5);
  a.equal(x.spoken.length,1);a.equal(x.media.length,0,'the app voice is not used');a.equal(x.status(),plain);a.doesNotMatch(x.status(),/eSpeak|Google|local|लोकल|device voice "|\(.*-IN/i,'no technical names on the working screen');
  a.match(x.detail(),lang==='hi-IN'?/Google हिन्दी/:/Native English/);a.equal(x.$('shop-voice-retry').hidden,true);a.equal(x.$('shop-voice-engine').value,'device');x.w.close();}});
test('no matching voice: the app voice plays, the reason is plain, the choice stays "device", nothing claims an installed voice was ignored',async()=>{
 for(const [lang,reason] of [['hi-IN',/इस डिवाइस पर हिंदी आवाज़ नहीं मिली, इसलिए ऐप की आवाज़ इस्तेमाल हो रही है। आपकी चुनी हुई सेटिंग नहीं बदली।/],['en-IN',/This device has no English voice, so the app voice is used\. Your choice is not changed\./]]){
  const other=lang==='hi-IN'?EN:HI;const x=page(lang,{voices:[other],wait:30,media:m=>async(t,l)=>{m.push([t,l]);return 2;}});x.ask('ramesh kumar ka baaki');await x.sleep(60);
  a.equal(x.spoken.length,0);a.equal(x.media.length,1);a.match(x.status(),reason);a.match(x.status(),lang==='hi-IN'?/ऐप की आवाज़ में चल रहा है/:/Playing in the app voice/);a.doesNotMatch(x.status(),/ignored|नज़रअंदाज़|eSpeak|synthetic/i);
  a.equal(x.$('shop-voice-engine').value,'device','the choice is untouched');a.equal(x.w.localStorage.getItem(ENGINE),null,'a fallback never rewrites the saved preference');a.match(x.detail(),lang==='hi-IN'?/आपकी चुनी हुई आवाज़: डिवाइस की आवाज़/:/Your choice: your device voice/);a.match(x.detail(),/eSpeak/);x.w.close();}});
test('choosing the app voice is a choice, not a fallback: no "no voice found" reason is shown',async()=>{
 const x=page('en-IN',{voices:[EN,HI],engine:'local',media:m=>async(t,l)=>{m.push([t,l]);return 2;}});x.ask('ramesh kumar ka baaki');await x.sleep(10);
 a.equal(x.spoken.length,0);a.equal(x.media.length,1);a.equal(x.status(),'Playing in the app voice.');a.match(x.detail(),/Your choice: the app voice/);a.doesNotMatch(x.status(),/no English voice|not changed/);x.w.close();});
test('delayed voices: while waiting nothing is spoken twice; a voice that arrives in time is used instead of the app voice; one utterance only',async()=>{
 const x=page('hi-IN',{voices:[],wait:200,media:m=>async(t,l)=>{m.push([t,l]);return 2;}});x.ask('ramesh kumar ka baaki');await x.sleep(10);a.equal(x.spoken.length+x.media.length,0);
 x.addVoices(EN,HI);await x.sleep(10);a.equal(x.spoken.length,1);a.equal(x.media.length,0,'no app-voice fallback when the device voice arrived');a.equal(x.spoken[0].voiceLang,'hi-IN');a.equal(x.status(),'आपकी डिवाइस की आवाज़ में चल रहा है।');await x.sleep(250);a.equal(x.spoken.length,1);a.equal(x.media.length,0,'the wait timer does not fire a second playback');x.w.close();});
test('voices that arrive after the wait: this question uses the app voice (explained), the next question uses the device voice',async()=>{
 const x=page('hi-IN',{voices:[],wait:30,media:m=>async(t,l)=>{m.push([t,l]);return 2;}});x.ask('ramesh kumar ka baaki');await x.sleep(80);a.equal(x.media.length,1);a.match(x.status(),/हिंदी आवाज़ नहीं मिली/);
 x.addVoices(EN,HI);x.ask('sunita ka baaki');await x.sleep(20);a.equal(x.spoken.length,1,'the device voice is used as soon as it exists');a.equal(x.media.length,1);a.equal(x.status(),'आपकी डिवाइस की आवाज़ में चल रहा है।','the old fallback reason is gone');x.w.close();});
test('manual recovery: the app-voice button appears only when playback failed, speaks the same narration once per press, and never doubles up',async()=>{
 let fail=true;const x=page('en-IN',{voices:[EN,HI],media:m=>async(t,l)=>{m.push([t,l]);if(fail)throw Error('x');return 2;}});
 x.ask('sunita ka baaki');await x.sleep(10);const native=x.spoken[0].text;a.equal(x.$('shop-voice-retry').hidden,true,'a working device voice needs no recovery button');
 x.spoken[0].u.onerror();a.equal(x.$('shop-voice-retry').hidden,false);a.match(x.status(),/Voice is not available right now/);
 x.$('shop-voice-retry').click();await x.sleep(10);a.equal(x.media.length,1);a.deepEqual(x.media[0],[native,'en-IN'],'same narration');a.equal(x.$('shop-voice-retry').hidden,false,'still available after a failed attempt');
 fail=false;x.$('shop-voice-retry').click();await x.sleep(10);a.equal(x.media.length,2,'one playback per press');a.equal(x.status(),'Playing in the app voice.');a.equal(x.$('shop-voice-retry').hidden,true);a.equal(x.spoken.length,1,'the device voice was not used again');x.w.close();});
test('stale audio and state: a new question, a language switch, a screen change and an account load cancel playback and clear the old voice state',async()=>{
 for(const [name,change] of Object.entries({'new question':x=>x.ask('ramesh kumar ka baaki'),'language':x=>x.setLang('hi-IN'),'screen':x=>x.w.document.querySelector('[data-screen="home"]').click(),'account loaded':x=>x.w.document.dispatchEvent(new x.w.Event('bolkhata-account-loaded'))})){
  let release;const gate=new Promise(r=>{release=r;});const x=page('en-IN',{voices:[],wait:20,media:m=>async(t,l)=>{m.push([t,l]);await gate;return 2;}});
  x.ask('sunita ka baaki');await x.sleep(50);a.equal(x.media.length,1,name);a.match(x.status(),/Getting the app voice ready|This device has no English voice/);
  const before=x.cancels();change(x);a.ok(x.cancels()>before,name+': playback cancelled');release();await x.sleep(10);if(name==='new question'){a.equal(x.media.length,2,'only the newest question plays; the old one is cancelled');a.equal(x.spoken.length,0);}else a.doesNotMatch(x.status(),/Playing in the app voice|Finished playing/,name+': the late audio does not update the state');x.w.close();}});
test('Settings holds the voice choice, Questions holds only the plain status and a hidden recovery button; preference changes are kept on this device',async()=>{
 const x=page('en-IN',{voices:[EN,HI]});a.ok(x.$('voice-options').closest('#settings-section'));a.equal(x.$('query-section').querySelector('#voice-options'),null);a.equal(x.$('shop-voice-retry').hidden,true);a.ok(x.$('shop-voice-status').closest('#query-section'));
 x.$('shop-voice-engine').value='local';x.$('shop-voice-engine').dispatchEvent(new x.w.Event('change'));a.equal(x.w.localStorage.getItem(ENGINE),'local');x.w.close();});
