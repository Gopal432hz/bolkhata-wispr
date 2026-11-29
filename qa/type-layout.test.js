'use strict';
// Layout contract (real pixel positions are checked in Chromium by the scripted check recorded in the commit message).
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');const root=path.join(__dirname,'..','public');
test('type summary, Change button and the expanded selector are stacked below the promised date in one grid cell',()=>{
 const d=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8')).window.document;
 const col=d.querySelector('.due-type-column');a.ok(col);a.equal(col.parentElement.className,'preview-grid','one grid cell');
 a.deepEqual([...col.children].map(c=>c.tagName+(c.className?'.'+c.className:'')),['LABEL','DIV.type-field']);
 a.ok(col.firstElementChild.contains(d.getElementById('pv-due-date')));
 const tf=col.querySelector('.type-field');a.deepEqual([...tf.children].map(c=>c.id),['pv-type-display','pv-type-change','pv-type-editor']);a.ok(tf.contains(d.getElementById('pv-type')));
 const css=fs.readFileSync(path.join(root,'styles.css'),'utf8');a.match(css,/\.due-type-column\s*\{[^}]*flex-direction:\s*column/);a.match(css,/\.due-type-column \.type-field\s*\{[^}]*flex-direction:\s*column/);});
test('behavior is unchanged: ids, summary text, Change toggling and the saved type',()=>{
 const w=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://demo.invalid'}).window;w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 for(const f of ['language.js','parser.js','ledger.js','app.js','stock.js','stock-ui.js','shop.js','shop-ui.js','interface-ui.js','language-ui.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 const $=id=>w.document.getElementById(id);$('lang').value='hi-IN';$('lang').dispatchEvent(new w.Event('change'));$('sentence').value='geeta ne 100 rupaye diye';$('review-btn').click();
 a.equal($('pv-type-display').textContent,'जमा: ₹100.00');a.equal($('pv-type-editor').hidden,true);$('pv-type-change').click();a.equal($('pv-type-editor').hidden,false);$('pv-type').value='credit';$('pv-type').dispatchEvent(new w.Event('change'));a.equal($('pv-type-display').textContent,'उधार: ₹100.00');a.equal($('pv-type-editor').hidden,true);a.match($('pv-readback').textContent,/सेव के बाद/);w.close();});
