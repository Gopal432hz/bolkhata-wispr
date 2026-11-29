// Real-browser layout check for the identity warning/selector (needs Playwright Chromium: NODE_PATH=$(npm root -g) node qa/identity-layout-check.cjs). Not part of the jsdom suite.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();let bad=0;
for(const lang of ['en-IN','hi-IN'])for(const w of [1280,768,320]){const c=await b.newContext({viewport:{width:w,height:1100}});const p=await c.newPage();
await p.addInitScript(()=>localStorage.setItem('bolkhata-ledger-v1',JSON.stringify({customers:{ramesh:10050},history:[],seq:0})));
await p.goto('file://'+require('path').join(__dirname,'..','public','index.html')+'');await p.selectOption('#lang',lang);await p.fill('#sentence','Omi ramesh ko 100 udhaar');await p.click('#review-btn');await p.fill('#pv-customer','ramesh');
for(const val of ['','existing','separate']){ if(val)await p.selectOption('#identity-action',val);
const r=await p.evaluate(()=>{const q=id=>document.getElementById(id),R=e=>e.getBoundingClientRect(),cust=R(q('pv-customer')),ic=q('identity-choice'),icr=R(ic),sel=q('identity-action'),selr=R(sel),echo=q('identity-selected'),lab=sel.parentElement,labr=R(lab),warn=q('entry-name-check'),wr=R(warn),parent=R(ic.parentElement);
const clipped=e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1;
return{visibleIC:!ic.hidden,icBelowCustomer:icr.top>=cust.bottom-1,icWidthRatio:+(icr.width/parent.width).toFixed(2),warnVisible:!warn.hidden,warnWidthRatio:warn.hidden?null:+(wr.width/parent.width).toFixed(2),selW:Math.round(selr.width),labelAboveSelect:selr.top>=labr.top,echo:echo.textContent,echoClipped:clipped(echo),echoVisible:echo.textContent===''||echo.offsetHeight>0,hscroll:document.documentElement.scrollWidth>innerWidth,selectedText:sel.options[sel.selectedIndex].text,icClipped:ic.scrollWidth>ic.clientWidth+1,warnClipped:warn.hidden?false:clipped(q('entry-name-warning'))};});
const ok=r.visibleIC&&r.icBelowCustomer&&r.icWidthRatio>=0.95&&(!r.warnVisible||r.warnWidthRatio>=0.95)&&!r.hscroll&&!r.echoClipped&&!r.icClipped&&!r.warnClipped&&(!val||r.echo===r.selectedText);if(!ok)bad++;console.log(lang,w,val||'-',ok?'OK':'BAD',JSON.stringify(r));}
if(w!==768)await p.locator('#preview-section').screenshot({path:`${process.env.OUT||'.'}/identity-${lang}-${w}.png`});await c.close();}
await b.close();console.log(bad?'FAIL '+bad:'ALL OK');})();
