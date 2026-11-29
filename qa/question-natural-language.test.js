'use strict';
// Questions: one accounting formatter for display and speech; who collects / who returns money; exact paise wording.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
const L=require('../public/ledger.js'),SH=require('../public/shop.js');
function build(entries){const l=L.createLedger();for(const e of entries){const r=L.applyEntry(l,e);if(!r.ok)throw Error(r.error);}return l;}
function page(lang,ledger,stock){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(ledger));if(stock)w.localStorage.setItem('bolkhata-stock-v1',JSON.stringify(stock));
 const spoken=[];w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'t-en'},{lang:'hi-IN',name:'t-hi'}],speak(u){spoken.push(u.text)},cancel(){}};w.SpeechSynthesisUtterance=function(t){this.text=t;};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);
 const x={w,$,spoken,setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));},ask(q){$('shop-question').value=q;$('shop-question').dispatchEvent(ev('input'));$('shop-ask').click();},shown:()=>[...$('shop-answer').querySelectorAll('p,li')].map(n=>n.textContent).join(' ')};x.setLang(lang);return x;}
const CUST={customers:{ramesh:10050,sunita:-5000,geeta:0,amit:5,big:900719925474099},history:[]};
for(const [lang,E] of [['en-IN',{c:'You need to collect 100 rupees 50 paise from ramesh.',r:'You need to return 50 rupees to sunita.',s:"geeta's account is settled.",p:'You need to collect 5 paise from amit.',h:'You need to collect 9007199254740 rupees 99 paise from big.'}],['hi-IN',{c:'आपको रमेश से 100 रुपये 50 पैसे लेने हैं।',r:'आपको सुनीता को 50 रुपये वापस देने हैं।',s:'geeta का हिसाब बराबर है।',p:'आपको amit से 5 पैसे लेने हैं।',h:'आपको big से 9007199254740 रुपये 99 पैसे लेने हैं।'}]]){
 test('per-customer answers say who collects, who returns and settled; display equals speech ('+lang+')',()=>{
  const x=page(lang,CUST);for(const [q,exp] of [['ramesh ka baaki',E.c],['sunita ka baaki',E.r],['geeta ka baaki',E.s],['amit ka baaki',E.p],['big ka baaki',E.h]]){x.spoken.length=0;x.ask(q);a.equal(x.shown(),exp);a.equal(x.spoken.at(-1),SH.speechText(exp),'speech is the displayed sentence with only a pause between rupees and paise for '+q);}x.w.close();});
 test('all-dues rows and speech use the same sentences in '+lang,()=>{
  const x=page(lang,CUST);x.ask('kis kis ka baaki');const rows=[...x.$('shop-answer').querySelectorAll('li')].map(l=>l.textContent);a.deepEqual(rows,[E.c,E.p,E.h,E.r]);const shownNodes=[...x.$('shop-answer').querySelectorAll('p,li')].map(n=>n.textContent).join(' ');a.equal(x.spoken.at(-1),SH.speechText(shownNodes),'narration = every rendered sentence, headings included, in order');a.match(shownNodes,lang==='en-IN'?/^You need to collect money from these customers\./:/^आपको इन ग्राहकों से पैसे लेने हैं।/);x.w.close();});
}
test('stored identities are unchanged: Hindi aliases are display-only; candidates stay exact keys',()=>{
 const x=page('hi-IN',{customers:{ramesh:100,'ramesh kumar':200,'ramesh [street 2]':300},history:[]});x.ask('ramesh ka baaki');const names=[...x.$('shop-answer-choices')?x.$('shop-answer-choices').querySelectorAll('button'):x.w.document.querySelectorAll('#shop-answer ~ div button, #shop-choices button, button')].map(b=>b.textContent).filter(t=>/^ramesh/.test(t));
 a.deepEqual(names.sort(),['ramesh','ramesh [street 2]','ramesh kumar']);a.deepEqual(Object.keys(JSON.parse(x.w.localStorage.getItem('bolkhata-ledger-v1')).customers),['ramesh','ramesh kumar','ramesh [street 2]']);x.w.close();});
test('language switch rebuilds the shown answer from current records without stale direction or automatic speech',()=>{
 const x=page('en-IN',CUST);x.ask('sunita ka baaki');a.equal(x.shown(),'You need to return 50 rupees to sunita.');const n=x.spoken.length;
 x.setLang('hi-IN');a.equal(x.shown(),'आपको सुनीता को 50 रुपये वापस देने हैं।');a.equal(x.spoken.length,n,'no automatic narration on language change');
 x.$('shop-ask').click();a.equal(x.spoken.at(-1),'आपको सुनीता को 50 रुपये वापस देने हैं।');x.setLang('en-IN');a.equal(x.shown(),'You need to return 50 rupees to sunita.');
 const raw=JSON.parse(x.w.localStorage.getItem('bolkhata-ledger-v1'));raw.customers.sunita=7000;x.w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify(raw));x.setLang('hi-IN');a.equal(x.shown(),'आपको सुनीता से 70 रुपये लेने हैं।','rebuilt from current records, not stale');x.w.close();});
test('historical transactions keep credit/payment wording; the current balance is a separate sentence only when asked',()=>{
 const l=build([{customer:'ramesh',paise:10000,type:'credit',note:'chai'},{customer:'ramesh',paise:2500,type:'repayment'}]);const x=page('en-IN',l);
 x.ask('what was debited to ramesh');a.match(x.shown(),/^1 credit entry to ramesh, total 100 rupees\. Latest: 100 rupees on \d{4}-\d\d-\d\d - chai\.$/);a.doesNotMatch(x.shown(),/You need to collect/,'history is not replaced by a balance');
 x.ask('last payment from ramesh');a.match(x.shown(),/^Last payment from ramesh: 25 rupees on /);a.doesNotMatch(x.shown(),/You need to collect/);
 x.ask('ramesh ka udhaar aur baaki');a.match(x.shown(),/credit entry to ramesh, total 100 rupees/);a.match(x.shown(),/You need to collect 75 rupees from ramesh\.$/);
 x.ask('ramesh ka baaki');a.equal(x.shown(),'You need to collect 75 rupees from ramesh.');x.w.close();});
test('summary states the amount direction in both languages; stock-needed answers are unchanged',()=>{
 const stock={items:[{id:1,item:'atta',brand:'',pack:'',quantity:'',done:false}],requests:[],nextId:2};
 const x=page('en-IN',CUST,stock);x.ask('summary');a.match(x.shown(),/^Shop summary\. You need to collect 9007199254841 rupees 54 paise in total from 3 customers\. You need to return 50 rupees in total to 1 customer\. 1 items need restocking\./);
 x.ask('pending stock');a.equal(x.shown(),'atta');x.setLang('hi-IN');x.ask('summary');a.match(x.shown(),/^दुकान का सारांश। आपको 3 ग्राहकों से कुल 9007199254841 रुपये 54 पैसे लेने हैं। आपको 1 ग्राहक को कुल 50 रुपये वापस देने हैं।/);x.w.close();});
test('hostile customer names are displayed and spoken as text only',()=>{
 const x=page('en-IN',{customers:{'<img src=x onerror=alert(1)>':100},history:[]});x.ask('kis kis ka baaki');a.equal(x.$('shop-answer').querySelectorAll('img').length,0);a.match(x.shown(),/collect 1 rupee from <img src=x onerror=alert\(1\)>\./);x.w.close();});
test('exact rupee/paise wording: singular and plural in English and Hindi, no decimal digits read as whole rupees',()=>{
 const S=require('../public/shop.js');
 for(const [p,en,hi] of [[100,'1 rupee','1 रुपया'],[200,'2 rupees','2 रुपये'],[5,'5 paise','5 पैसे'],[1,'1 paisa','1 पैसा'],[99,'99 paise','99 पैसे'],[10000,'100 rupees','100 रुपये'],[10001,'100 rupees 1 paisa','100 रुपये 1 पैसा'],[10002,'100 rupees 2 paise','100 रुपये 2 पैसे'],[101,'1 rupee 1 paisa','1 रुपया 1 पैसा'],[150,'1 rupee 50 paise','1 रुपया 50 पैसे'],[0,'0 rupees','0 रुपये']]){a.equal(S.amountWords(p,false),en,'en '+p);a.equal(S.amountWords(p,true),hi,'hi '+p);}
 a.equal(S.amountWords(900719925474099,false),'9007199254740 rupees 99 paise');a.equal(S.balanceLine('x',-12345,'en-IN'),'You need to return 123 rupees 45 paise to x.');a.equal(S.balanceLine('ramesh',12345,'hi-IN'),'आपको रमेश से 123 रुपये 45 पैसे लेने हैं।');a.equal(S.balanceLine('x',100,'en-IN'),'You need to collect 1 rupee from x.');a.equal(S.balanceLine('ramesh',1,'hi-IN'),'आपको रमेश से 1 पैसा लेने हैं।');a.equal(S.balanceLine('ramesh',0,'hi-IN'),'रमेश का हिसाब बराबर है।');});
test('chooser buttons stack as separate full-width touch targets with a vertical gap (CSS contract)',()=>{
 const css=fs.readFileSync(path.join(root,'styles.css'),'utf8');const m=/#clarify \.clarify-pick\s*\{([^}]*)\}/.exec(css);a.ok(m);for(const r of [/display:\s*block/,/width:\s*100%/,/min-height:\s*48px/,/margin:\s*8px 0 0 0/,/overflow-wrap:\s*anywhere/])a.match(m[1],r);});
