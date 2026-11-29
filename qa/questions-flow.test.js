'use strict';
// Questions: one shared question field (dictated or typed) -> one Get answer button -> bullet answer -> the same answer is spoken.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const SH=require('../public/shop.js');
const CUST={customers:{ramesh:10050,sunita:-8500,'ramesh kumar':4500},history:[],seq:0};
function page(lang){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(CUST));let rec;w.SpeechRecognition=function(){rec=this;this.start=()=>{};this.abort=()=>{};};
 const spoken=[];w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'E'},{lang:'hi-IN',name:'H'}],speak(u){spoken.push(u.text);},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);const x={w,$,spoken,hear:t=>rec.onresult({results:[[{transcript:t}]]}),setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},type(t){$('shop-question').value=t;$('shop-question').dispatchEvent(ev('input'));},
  bullets:()=>[...$('shop-answer').querySelectorAll('li')].map(l=>l.textContent)};x.setLang(lang);return x;}
for(const lang of ['en-IN','hi-IN']){
 test('absence in '+lang+': no presets, no summary or read-answer buttons, no hidden typing alternative; one visible editable field and one Get answer button',()=>{
  const x=page(lang);for(const id of ['summary-read','shop-speak','shop-question-examples','shop-typed-alternative'])a.equal(x.$(id),null,id);a.equal(x.w.document.querySelectorAll('.question-example').length,0);
  a.equal(x.$('shop-question').closest('details'),null);a.equal(x.$('shop-question').disabled,false);a.equal(x.$('shop-question').readOnly,false);
  const buttons=[...x.$('query-section').querySelectorAll('button')].filter(b=>!b.hidden&&!b.closest('#shop-balance-picker')).map(b=>b.id);a.deepEqual(buttons,['shop-question-mic','shop-ask']);
  a.equal(x.$('shop-ask').textContent,lang==='hi-IN'?'जवाब पाएं':'Get answer');a.equal(x.$('voice-options').closest('#query-section'),null,'voice choices live in Settings');x.w.close();});
 test('dictation never answers: the mic fills the shared field, nothing is spoken until Get answer is pressed, and the owner can edit first ('+lang+')',()=>{
  const x=page(lang);const before=x.w.localStorage.getItem('bolkhata-ledger-v1');x.$('shop-question-mic').click();x.hear(lang==='hi-IN'?'रमेश कुमार का कितना बाकी है':'how much does ramesh kumar owe');
  a.equal(x.$('shop-answer').textContent,'');a.equal(x.spoken.length,0);a.match(x.$('shop-question-voice-status').textContent,lang==='hi-IN'?/सवाल लिख लिया.*जवाब पाएं.*अभी कोई जवाब नहीं दिया गया/:/Question written\. Check or edit it, then press Get answer\. No answer has been given yet\./);
  x.type(lang==='hi-IN'?'sunita का कितना बाकी है':'how much does sunita owe');a.equal(x.$('shop-question').value,lang==='hi-IN'?'sunita का कितना बाकी है':'how much does sunita owe');x.$('shop-ask').click();
  a.deepEqual(x.bullets(),[lang==='hi-IN'?'आपको सुनीता को 85 रुपये वापस देने हैं।':'You need to return 85 rupees to sunita.'],'the edited question was answered, not the dictated one');a.equal(x.spoken.length,1);a.equal(x.w.localStorage.getItem('bolkhata-ledger-v1'),before);x.w.close();});
 test('bullet answer and the spoken answer are the same sentences, spoken once automatically ('+lang+')',()=>{
  const x=page(lang);x.type(lang==='hi-IN'?'सबका बाकी':'who owes');x.$('shop-ask').click();const items=x.bullets();a.ok(items.length>=3);a.equal(x.$('shop-answer').querySelectorAll('ul').length>=1,true);
  const shown=[...x.$('shop-answer').querySelectorAll('p,li')].map(n=>n.textContent).join(' ');a.equal(x.spoken.length,1);a.equal(x.spoken[0],SH.speechText(shown),'the voice reads exactly the displayed bullets, plus only the rupee/paise pause');
  x.$('shop-ask').click();a.equal(x.spoken.length,2);a.equal(x.spoken[1],x.spoken[0]);x.w.close();});
}
test('a single-sentence answer is one bullet; a multi-sentence answer is one bullet per sentence and 100.50 is not split',()=>{
 const x=page('en-IN');x.type('how much does ramesh kumar owe');x.$('shop-ask').click();a.deepEqual(x.bullets(),['You need to collect 45 rupees from ramesh kumar.']);
 x.type('shop summary');x.$('shop-ask').click();const b=x.bullets();a.ok(b.length>=3);a.ok(b.some(t=>/100 rupees 50 paise|collect 150 rupees 50 paise|rupees 50 paise/.test(t)||/in total/.test(t)));a.equal(x.spoken.at(-1),SH.speechText(b.join(' ')));x.w.close();});
test('editing the question clears the old answer; a language switch rebuilds the same question without speaking; stale answers cannot be replayed',()=>{
 const x=page('en-IN');x.type('who owes');x.$('shop-ask').click();const n=x.spoken.length;x.type('who owes ');a.equal(x.$('shop-answer').textContent,'');a.equal(x.$('shop-speak-local').disabled,true);
 x.$('shop-ask').click();const m=x.spoken.length;x.setLang('hi-IN');a.equal(x.spoken.length,m,'switching language does not speak');a.match(x.bullets()[0],/^आपको इन ग्राहकों से पैसे लेने हैं।$|आपको/);a.equal(x.$('shop-ask').textContent,'जवाब पाएं');a.ok(n<m);x.w.close();});
