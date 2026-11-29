const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function app(recognize=true,pre){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};let current,spoken=[];if(pre)pre(w);if(recognize)w.SpeechRecognition=function(){current=this;this.start=()=>{};this.abort=()=>{this.aborted=true};};w.speechSynthesis={getVoices:()=>[{lang:'en-IN',name:'test'},{lang:'hi-IN',name:'test-hi'}],speak:u=>spoken.push(u.text),cancel:()=>{}};w.SpeechSynthesisUtterance=function(t){this.text=t;};['parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js'].forEach(f=>w.eval(fs.readFileSync(path.join(root,f),'utf8')));return {w,$:id=>w.document.getElementById(id),rec:()=>current,spoken,hear:t=>current.onresult({results:[[{transcript:t}]]})};}
const raw=x=>x.w.localStorage.getItem('bolkhata-ledger-v1');
test('transaction confirmation has no spoken-summary section or playback button',()=>{
 const x=app();x.$('lang').value='en-IN';x.$('sentence').value='geeta ne 100 rupaye diye';x.$('review-btn').click();
 const sec=x.$('preview-section');a.equal(sec.hidden,false);
 a.equal(sec.querySelector('.readback'),null,'no yellow readback block in the transaction preview');
 a.equal([...sec.querySelectorAll('button')].filter(b=>/aloud|बोलकर सुन/i.test(b.textContent)).length,0,'no playback button');
 a.deepEqual([...sec.querySelectorAll('button')].map(b=>b.id).sort(),['back-btn','cancel-btn','confirm-btn','pv-type-change'],'only confirm, back, cancel and the type Change affordance');
 a.equal(x.w.document.querySelector('.original').hidden,true,'raw transcript not repeated as another summary');
 x.w.close();});
test('transaction confirmation is one editable form: identity, amount, type, dates, concise balance, confirm',()=>{
 const x=app();x.$('lang').value='en-IN';x.$('sentence').value='ramesh kumar ne 20 rupaye diye';x.$('review-btn').click();
 for(const id of ['pv-customer','pv-amount','pv-type','pv-due-date','pv-recorded-date','pv-readback','confirm-btn'])a.ok(x.$(id)&&x.$(id).closest('#preview-section'),id);
 a.equal(x.$('pv-amount').closest('label').nextElementSibling.id,'pv-readback','balance consequence sits right under the amount');
 const bal=x.$('pv-readback').textContent;a.match(bal,/^ramesh kumar: now Rs45\.00 due from this customer\. After saving: Rs25\.00 due from this customer\.$/);a.doesNotMatch(bal,/Confirm\?|Review:|credit|repayment|Rs20\b/);a.equal(x.$('pv-readback').className,'pv-balance');
 x.w.close();});
test('no automatic speech while reviewing, editing or saving a transaction; nothing written before final Confirm',()=>{
 const x=app();x.$('lang').value='en-IN';const before=raw(x);x.$('sentence').value='geeta ne 100 rupaye diye';x.$('review-btn').click();
 x.$('pv-amount').value='150';x.$('pv-amount').dispatchEvent(new x.w.Event('input'));x.$('pv-type').value='credit';x.$('pv-type').dispatchEvent(new x.w.Event('change'));
 a.match(x.$('pv-readback').textContent,/Rs150/);a.equal(raw(x),before,'no write before confirm');a.equal(x.spoken.length,0,'no speech after review/edit');
 x.$('confirm-btn').click();a.equal(JSON.parse(raw(x)).customers.geeta,15000);a.equal(x.spoken.length,0,'no speech after save');x.w.close();});
test('Hindi transaction confirmation also has no spoken-summary control',()=>{
 const x=app();x.$('lang').value='hi-IN';x.$('lang').dispatchEvent(new x.w.Event('change'));x.$('sentence').value='geeta ne 100 rupaye diye';x.$('review-btn').click();
 a.equal([...x.$('preview-section').querySelectorAll('button')].filter(b=>/बोलकर सुन|aloud/i.test(b.textContent)).length,0);
 a.match(x.$('pv-readback').textContent,/^geeta: अभी हिसाब बराबर। सेव के बाद: दुकान को 100.00 रुपये देने हैं।$/);a.doesNotMatch(x.$('pv-readback').textContent,/सही है\?|जांचें:/);x.w.close();});
test('stock review has no spoken summary or playback control; voice stays input only',()=>{
 const x=app();x.$('lang').value='en-IN';x.$('stock-sentence').value='atta khatam';x.$('stock-review').click();
 a.equal(x.$('stock-readback').hidden,true);a.equal([...x.$('stock-preview').querySelectorAll('button')].filter(b=>/aloud|बोलकर सुन/i.test(b.textContent)).length,0);a.equal(x.$('stock-readback').nextElementSibling&&/aloud|बोलकर सुन/i.test(x.$('stock-readback').nextElementSibling.textContent||''),false);a.equal(x.spoken.length,0);x.w.close();});
