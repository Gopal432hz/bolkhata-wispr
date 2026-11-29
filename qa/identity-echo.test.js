const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom'),root=path.join(__dirname,'..','public');
test('identity selector: the chosen option is also shown in full outside the closed select, in both languages; warning stays in the full-width identity block',()=>{
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid/'}).window;w.scrollTo=()=>{};w.localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers:{ramesh:10050},history:[],seq:0}));
 for(const f of ['language','parser','ledger','app','interface-ui','language-ui'])w.eval(fs.readFileSync(path.join(root,f+'.js'),'utf8'));
 const $=id=>w.document.getElementById(id);for(const lang of ['en-IN','hi-IN']){$('lang').value=lang;$('lang').dispatchEvent(new w.Event('change'));$('sentence').value='ramesh ko 100 udhaar';$('review-btn').click();
  const sel=$('identity-action');a.equal($('identity-choice').hidden,false);a.equal($('identity-selected').textContent,'');sel.value='separate';sel.dispatchEvent(new w.Event('change'));a.equal($('identity-selected').textContent,sel.options[sel.selectedIndex].text);a.ok($('identity-selected').textContent.length>20);
  sel.value='existing';sel.dispatchEvent(new w.Event('change'));a.equal($('identity-selected').textContent,sel.options[sel.selectedIndex].text);$('cancel-btn').click();}
 a.match(fs.readFileSync(path.join(root,'styles.css'),'utf8'),/\.preview-grid > #identity-choice[^{]*\{ grid-column: 1 \/ -1/);});
