'use strict';
// Test helper only. Production no longer injects a sample ledger (a new install is empty). Older tests that exercise ledger behaviour start from the same four-entry
// fictional sample the app used to inject, written to storage BEFORE the app loads; pass {emptyInstall:true} to start from nothing.
const {JSDOM:Base}=require('jsdom');
const SAMPLE=[{customer:'ramesh',paise:12050,type:'credit',note:'demo: atta + dal'},{customer:'ramesh',paise:2000,type:'repayment',note:'demo: part payment'},{customer:'sunita',paise:8500,type:'credit',note:'demo: oil + sugar'},{customer:'ramesh kumar',paise:4500,type:'credit',note:'demo: rice 5kg'}];
function sampleLedger(){const customers={},history=[];SAMPLE.forEach((e,i)=>{const d=e.type==='credit'?e.paise:-e.paise;customers[e.customer]=(customers[e.customer]||0)+d;history.push({id:'sample-'+(i+1),seq:i+1,customer:e.customer,paise:e.paise,type:e.type,note:e.note,dueDate:'',at:'2026-11-29T00:00:00.000Z',undone:false});});return JSON.stringify({customers,history,seq:SAMPLE.length});}
class JSDOM extends Base{constructor(html,opts){const o=Object.assign({},opts);const empty=o.emptyInstall;delete o.emptyInstall;super(html,o);if(!empty){try{const ls=this.window.localStorage;if(!ls.getItem('bolkhata-ledger-v1'))ls.setItem('bolkhata-ledger-v1',sampleLedger());}catch(e){/* ignore */}}}}
module.exports={JSDOM,sampleLedger};
