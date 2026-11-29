'use strict';
// Explicit type-choice-pending state: no guessed type, no extra initial Save, one write only at final Confirm.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function page(lang){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 let current;w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{this.aborted=true};};w.speechSynthesis={getVoices:()=>[],speak(){},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id);const x={w,$,raw:()=>w.localStorage.getItem('bolkhata-ledger-v1'),led:()=>JSON.parse(w.localStorage.getItem('bolkhata-ledger-v1')),
  setLang(l){$('lang').value=l;$('lang').dispatchEvent(new w.Event('change'));},typeText(t){$('sentence').value=t;$('sentence').dispatchEvent(new w.Event('input'));},
  hear(t){current.onresult({results:[[{transcript:t}]]});},micStart(){$('mic-btn').click();return current;},
  picks:()=>[...$('clarify').querySelectorAll('button.clarify-pick')]};x.setLang(lang);return x;}
const HI={sentence:'रमेश ने 100 रुपए का सामान लिया',prompt:'यह उधार देना है या ग्राहक से पैसे वापस मिले? एक चुनें, आगे जांच स्क्रीन खुलेगी। अभी कुछ सेव नहीं हुआ।',labels:['उधार देना','जमा, पैसे वापस मिले'],save:'सेव करें'};
const EN={sentence:'ramesh ne 100 rupaye ka saaman liya',prompt:'Is this credit given or money received? Choose one to continue to the check screen. Nothing is saved yet.',labels:['Udhaar (credit)','Jama (repayment)'],save:'Save'};
for(const [lang,E] of [['hi-IN',HI],['en-IN',EN]]){
 test('typed path in '+lang+': initial Save works; missing type shows only the two choices, hides Save and its note, keeps transcript editable',()=>{
  const x=page(lang);const before=x.raw();a.equal(x.$('review-btn').textContent,E.save);a.equal(x.$('review-btn').hidden,false);a.equal(x.$('save-note').hidden,false);
  x.typeText(E.sentence);x.$('review-btn').click();
  a.equal(x.$('review-btn').hidden,true);a.equal(x.$('save-note').hidden,true);a.equal(x.$('entry-section').hidden,false,'entry panel stays');a.equal(x.$('preview-section').hidden,true);
  a.equal(x.$('sentence').value,E.sentence);a.equal(x.$('sentence').disabled,false);a.equal(x.$('sentence').readOnly,false);
  a.equal(x.$('clarify').hidden,false);a.equal(x.$('clarify').firstChild.textContent,E.prompt);a.deepEqual(x.picks().map(b=>b.textContent),E.labels);a.equal(x.raw(),before,'zero writes');x.w.close();});
 test('both choices open the editable confirmation immediately with the chosen type; zero writes until final Confirm, then exactly one write ('+lang+')',()=>{
  for(const [i,type,sign] of [[0,'credit',1],[1,'repayment',-1]]){const x=page(lang);const before=x.raw();x.typeText(E.sentence);x.$('review-btn').click();x.picks()[i].click();
   a.equal(x.$('preview-section').hidden,false);a.equal(x.$('entry-section').hidden,true);a.equal(x.$('pv-type').value,type);a.equal(x.$('pv-amount').value,'100.00');a.equal(x.raw(),before,'zero writes before final');
   a.equal(x.$('preview-section').hidden,false,'no second Save needed');
   if(!x.$('identity-choice').hidden){x.$('identity-action').value='existing';x.$('identity-action').dispatchEvent(new x.w.Event('change'));}
   const n=x.led().history.length;x.$('confirm-btn').click();x.$('confirm-btn').click();a.equal(x.led().history.length,n+1);const bal=x.led().customers[Object.keys(x.led().customers).find(k=>/रमेश|ramesh$/.test(k)&&!/kumar|कुमार/.test(k))];a.ok(Number.isInteger(bal));x.w.close();}});
}
test('exact screenshot sentence without spaces around the amount still asks for the type, never guesses',()=>{const x=page('hi-IN');x.typeText('रमेश ने100रुपए का सामान लिया');x.$('review-btn').click();a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,2);a.equal(x.$('review-btn').hidden,true);x.w.close();});
test('mic with a full valid sentence waits for Save before confirmation',()=>{const x=page('hi-IN');x.micStart();x.hear('रमेश ने 100 रुपए जमा किए');a.equal(x.$('preview-section').hidden,true);x.$('review-btn').click();a.equal(x.$('preview-section').hidden,false);a.equal(x.$('pv-type').value,'repayment');a.equal(x.$('entry-section').hidden,true);x.w.close();});
test('mic result missing the type enters the pending state after Save with Save and note hidden and no extra action',()=>{const x=page('hi-IN');const before=x.raw();x.micStart();x.hear(HI.sentence);x.$('review-btn').click();
 a.equal(x.$('review-btn').hidden,true);a.equal(x.$('save-note').hidden,true);a.deepEqual(x.picks().map(b=>b.textContent),HI.labels);a.equal(x.$('sentence').value,HI.sentence);a.equal(x.$('preview-section').hidden,true);a.equal(x.raw(),before);
 x.picks()[0].click();a.equal(x.$('preview-section').hidden,false);a.equal(x.$('pv-type').value,'credit');a.equal(x.raw(),before);x.w.close();});
test('editing the text clears stale choices, restores Save and its note, and an old choice closure cannot act',()=>{const x=page('hi-IN');const before=x.raw();x.typeText(HI.sentence);x.$('review-btn').click();const old=x.picks()[0];
 x.typeText(HI.sentence+' आज');a.equal(x.$('clarify').hidden,true);a.equal(x.$('review-btn').hidden,false);a.equal(x.$('save-note').hidden,false);
 old.click();a.equal(x.$('preview-section').hidden,true,'stale choice opens nothing');a.equal(x.$('sentence').value,HI.sentence+' आज','sentence untouched');a.equal(x.raw(),before);x.w.close();});
test('stale choice after the SAME text is retyped from a different pending sentence does not act',()=>{const x=page('en-IN');x.typeText(EN.sentence);x.$('review-btn').click();const old=x.picks()[1];x.typeText('suresh ne 50 rupaye ka saaman liya');x.$('review-btn').click();
 old.click();a.equal(x.$('preview-section').hidden,true);a.equal(x.picks().length,2);a.equal(x.$('sentence').value,'suresh ne 50 rupaye ka saaman liya');x.picks()[0].click();a.equal(x.$('pv-customer').value,'suresh');x.w.close();});
test('language round trip while awaiting the type keeps the same sentence and state, translates prompt and choices, no mutation',()=>{const x=page('hi-IN');const before=x.raw();x.typeText(HI.sentence);x.$('review-btn').click();
 x.setLang('en-IN');a.equal(x.$('sentence').value,HI.sentence);a.equal(x.$('clarify').firstChild.textContent,EN.prompt);a.deepEqual(x.picks().map(b=>b.textContent),EN.labels);a.equal(x.$('review-btn').hidden,true);a.equal(x.$('save-note').hidden,true);
 x.setLang('hi-IN');a.equal(x.$('clarify').firstChild.textContent,HI.prompt);a.deepEqual(x.picks().map(b=>b.textContent),HI.labels);a.equal(x.$('sentence').value,HI.sentence);a.equal(x.raw(),before);
 x.picks()[1].click();a.equal(x.$('pv-type').value,'repayment');a.equal(x.raw(),before);x.w.close();});
test('Back/Edit and Cancel from confirmation restore a coherent initial entry with Save and note visible',()=>{
 for(const how of ['back-btn','cancel-btn']){const x=page('hi-IN');x.typeText(HI.sentence);x.$('review-btn').click();x.picks()[0].click();a.equal(x.$('preview-section').hidden,false);
  x.$(how).click();a.equal(x.$('entry-section').hidden,false);a.equal(x.$('preview-section').hidden,true);a.equal(x.$('review-btn').hidden,false);a.equal(x.$('save-note').hidden,false);a.equal(x.$('review-btn').textContent,'सेव करें');a.equal(x.$('clarify').hidden,true);x.w.close();}});
test('a new mic result rebuilds the state normally after a pending type choice',()=>{const x=page('en-IN');x.typeText(EN.sentence);x.$('review-btn').click();a.equal(x.$('review-btn').hidden,true);
 x.micStart();x.hear('suresh ne 40 rupaye jama kiye');x.$('review-btn').click();a.equal(x.$('preview-section').hidden,false);a.equal(x.$('pv-customer').value,'suresh');a.equal(x.$('pv-type').value,'repayment');x.$('back-btn').click();a.equal(x.$('review-btn').hidden,false);x.w.close();});
test('late recognition callback still cannot touch a draft after choosing the type',()=>{const x=page('en-IN');const late=x.micStart();x.typeText(EN.sentence);x.$('review-btn').click();x.picks()[0].click();const before=x.raw(),s=x.$('sentence').value;
 late.onresult({results:[[{transcript:'hari ko 700 udhaar'}]]});a.equal(x.$('sentence').value,s);a.equal(x.$('preview-section').hidden,false);a.equal(x.raw(),before);x.w.close();});
test('identity safety is unchanged after choosing the type: existing name still needs an explicit identity',()=>{const x=page('en-IN');x.typeText('ramesh kumar ne 10 rupaye ka saaman liya');x.$('review-btn').click();x.picks()[0].click();a.equal(x.$('identity-action').value,'');const before=x.raw();x.$('confirm-btn').click();a.equal(x.raw(),before);a.equal(x.$('confirm-error').hidden,false);x.w.close();});
