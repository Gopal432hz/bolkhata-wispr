'use strict';
// Rendered-text checks with the real language dictionary and language-ui loaded (no substring fallbacks).
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('./jsdom-seeded.js');const root=path.join(__dirname,'..','public');
function page(lang){const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id),ev=n=>new w.Event(n);const x={w,$,ev,set(id,v,e='input'){$(id).value=v;$(id).dispatchEvent(ev(e));},setLang(l){$('lang').value=l;$('lang').dispatchEvent(ev('change'));}};x.setLang(lang);return x;}
const T={
 'hi-IN':{labels:['यह कौन सा ग्राहक है?','अलग ग्राहक का लेबल (अलग व्यक्ति चुनने पर जरूरी)'],options:['ग्राहक की पहचान चुनें (जरूरी)','पुराना खाता: इसी नाम के सेव बैलेंस में जोड़ें','नया खाता: नई एंट्री बनाएं, पुराना बैलेंस नहीं जुड़ेगा'],
  none:'सेव करने से पहले चुनें कि यह पुराना ग्राहक है या अलग व्यक्ति (ऊपर का विकल्प देखें)। कुछ सेव नहीं हुआ।',
  nolabel:'अलग व्यक्ति के लिए लेबल लिखें (जैसे street 2)। कुछ सेव नहीं हुआ।',
  dup:'यह लेबल वाला ग्राहक पहले से है। उसी पूरे नाम के साथ "पुराना खाता" चुनें, या दूसरा लेबल लिखें। कुछ सेव नहीं हुआ।',
  dec:'रुपये अधिकतम दो दशमलव अंक तक लिखें। कुछ सेव नहीं हुआ।',
  bad:'बदले हुए मान सही नहीं हैं। ग्राहक और रकम जांचें। कुछ सेव नहीं हुआ।',
  locked:'अकाउंट खुल रहा है या साइन आउट है। सेव से पहले साइन इन करें। कुछ सेव नहीं हुआ।',
  name:'ग्राहक का नाम जांचें और पुष्टि के लिए बॉक्स पर टिक करें। कुछ सेव नहीं हुआ।',
  rb:'ramesh kumar [लेबल जरूरी]: अभी हिसाब बराबर। सेव के बाद: दुकान को 100.00 रुपये देने हैं।'},
 'en-IN':{labels:['Which customer is this?','Label for separate customer (required if separate)'],options:['Choose customer identity (required)',"Existing account: add to this name's saved balance",'New account: create a separate entry; previous balance is not added'],
  none:'Choose whether this is the existing customer or a separate person before saving (see the choice above). Nothing was saved.',
  nolabel:'Type a label for the separate person (for example street 2). Nothing was saved.',
  dup:'That labelled customer already exists. Choose Existing account with that full name, or use a different label. Nothing was saved.',
  dec:'Enter rupees with at most two decimal places. Nothing was saved.',
  bad:'Edited values are not valid. Check customer and amount. Nothing was saved.',
  locked:'Account is loading or signed out. Sign in before saving. Nothing was saved.',
  name:'Check the customer name and tick the box to confirm it. Nothing was saved.',
  rb:'ramesh kumar [label required]: now settled. After saving: shop owes Rs100.00.'}};
for(const lang of ['hi-IN','en-IN']){const E=T[lang];
 test('exact rendered identity labels and options in '+lang,()=>{const x=page(lang);
  a.deepEqual([...x.$('identity-choice').querySelectorAll('label')].map(l=>l.firstChild.textContent),E.labels);
  a.deepEqual([...x.$('identity-action').options].map(o=>o.textContent),E.options);
  a.deepEqual([...x.$('identity-action').options].map(o=>o.value),['','existing','separate'],'values unchanged');x.w.close();});
 test('exact blocked-save messages in '+lang,()=>{const x=page(lang);x.set('sentence','geeta ne 100 rupaye diye');x.$('review-btn').click();x.set('pv-customer','ramesh kumar');
  x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.none);a.equal(x.$('identity-error').textContent,E.none);
  x.set('identity-action','separate','change');x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.nolabel);a.equal(x.$('pv-readback').textContent,E.rb);
  x.set('identity-label','street 2');x.$('confirm-btn').click();a.equal(x.$('preview-section').hidden,true,'saved');
  x.set('sentence','geeta ne 50 rupaye diye');x.$('review-btn').click();x.set('pv-customer','ramesh kumar');x.$('identity-action').value='separate';x.$('identity-label').value='street 2';x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.dup);
  x.set('pv-amount','10.555');x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.dec);
  x.set('pv-amount','50');x.set('pv-customer','__proto__');x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.bad);
  x.w.BolKhataAccountLocked=true;x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.locked);x.w.close();});
 test('exact uncertain-name message in '+lang,()=>{const x=page(lang);x.set('sentence','omi ne 50 rupaye diye');x.$('review-btn').click();x.$('confirm-btn').click();a.equal(x.$('confirm-error').textContent,E.name);x.w.close();});
}
test('typed customer names and labels are never translated',()=>{const x=page('hi-IN');x.set('sentence','geeta ne 100 rupaye diye');x.$('review-btn').click();x.set('pv-customer','ramesh kumar');x.set('identity-action','separate','change');x.set('identity-label','street 2');a.equal(x.$('pv-customer').value,'ramesh kumar');a.equal(x.$('identity-label').value,'street 2');a.match(x.$('pv-readback').textContent,/^ramesh kumar \[street 2\]: /);x.w.close();});
test('switching language back restores the exact English labels',()=>{const x=page('hi-IN');x.setLang('en-IN');a.deepEqual([...x.$('identity-action').options].map(o=>o.textContent),T['en-IN'].options);a.deepEqual([...x.$('identity-choice').querySelectorAll('label')].map(l=>l.firstChild.textContent),T['en-IN'].labels);x.w.close();});
test('balance consequence sits directly under the amount field in the same column cell',()=>{const x=page('en-IN');const cell=x.$('pv-amount').closest('.amount-field');a.ok(cell);a.equal(cell.parentElement.className,'preview-grid','one grid cell');a.deepEqual([...cell.children].map(c=>c.tagName+(c.id?'#'+c.id:'')),['LABEL','P#pv-readback']);a.equal(x.$('pv-readback').previousElementSibling.contains(x.$('pv-amount')),true);
 x.set('sentence','ramesh kumar ne 20 rupaye diye');x.$('review-btn').click();a.equal(x.$('pv-readback').textContent,'ramesh kumar: now Rs45.00 due from this customer. After saving: Rs25.00 due from this customer.');a.doesNotMatch(x.$('pv-readback').textContent,/credit|repayment|Rs20\b/);x.w.close();});
