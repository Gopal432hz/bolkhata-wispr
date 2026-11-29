(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BolKhataMerge=factory();})(typeof self!=='undefined'?self:this,function(){'use strict';
var ledgerKey='bolkhata-ledger-v1',keys=[ledgerKey,'bolkhata-stock-v1','bolkhata-reminders-v1','bolkhata-payment-reminders-v1'];
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function clone(x){return JSON.parse(JSON.stringify(x));}
function effect(e){return e.undone?0:(e.type==='credit'?e.paise:-e.paise);}
function core(e){var c=clone(e);delete c.seq;delete c.undone;return c;}
function index(rows){var m=new Map();rows.forEach(function(e){if(!e.id||m.has(e.id))throw Error('New entries need unique transaction IDs.');m.set(e.id,e);});return m;}
function mergeLedger(base,local,remote){
 var b=base?JSON.parse(base):{customers:{},history:[],seq:0},l=local?JSON.parse(local):{customers:{},history:[],seq:0},r=remote?JSON.parse(remote):{customers:{},history:[],seq:0};
 if(l.history.length<b.history.length||r.history.length<b.history.length)throw Error('History was removed. Review both copies.');
 var result=clone(b),deltas={};
 function add(name,n){deltas[name]=(deltas[name]||0)+n;}
 // Existing history is immutable except for a one-way undo. Legacy entries keep their original sequence.
 b.history.forEach(function(e,i){var le=l.history[i],re=r.history[i];if(!le||!re||!equal(core(le),core(e))||!equal(core(re),core(e))||le.seq!==e.seq||re.seq!==e.seq||e.undone&&(!le.undone||!re.undone))throw Error('Existing history changed. Review both copies.');var merged=clone(e);merged.undone=!!(e.undone||le.undone||re.undone);result.history[i]=merged;add(e.customer,effect(merged)-effect(e));});
 var la=l.history.slice(b.history.length),ra=r.history.slice(b.history.length),lm=index(la),rm=index(ra),all=new Map();
 la.concat(ra).forEach(function(e){if(b.history.some(function(x){return x.id&&x.id===e.id;}))throw Error('Transaction ID reused.');var prior=all.get(e.id);if(prior&&!equal(core(prior),core(e)))throw Error('Transaction ID has conflicting contents.');var n=clone(e);n.undone=!!(n.undone||prior&&prior.undone);all.set(e.id,n);});
 // Balances must be fully explained by this history delta, never trust an unexplained manual balance change.
 function verify(x,added){var expected=Object.assign({},b.customers);b.history.forEach(function(e,i){expected[e.customer]=(expected[e.customer]||0)+effect(x.history[i])-effect(e);});added.forEach(function(e){expected[e.customer]=(expected[e.customer]||0)+effect(e);});var names=new Set(Object.keys(expected).concat(Object.keys(x.customers)));names.forEach(function(n){if((expected[n]||0)!==(x.customers[n]||0))throw Error('Unexplained balance change. Review both copies.');});}
 verify(l,la);verify(r,ra);
 Array.from(all.values()).sort(function(a,b){return String(a.at).localeCompare(String(b.at))||a.id.localeCompare(b.id);}).forEach(function(e){e.seq=++result.seq;result.history.push(e);add(e.customer,effect(e));});
 Object.keys(deltas).forEach(function(n){var v=(result.customers[n]||0)+deltas[n];if(!Number.isSafeInteger(v))throw Error('Balance exceeds safe money range.');result.customers[n]=v;});
 return JSON.stringify(result);
}
var paymentKey='bolkhata-payment-reminders-v1';
// Payment reminders anchor to the ledger sequence. Merging concurrent ledger edits renumbers appended entries, and a payment made
// earlier on another device could then be counted against a reminder created later. That cannot be inferred safely, so any case
// where reminders (on any side) meet a ledger change made without them fails safe and keeps both copies for review.
function hasReminders(raw){if(raw===undefined||raw===null||raw==='')return false;try{var v=JSON.parse(raw);return !!(v&&Array.isArray(v.reminders)&&v.reminders.length);}catch(e){return true;}}
function reminderLedgerConflict(base,local,remote){
 var any=hasReminders(base[paymentKey])||hasReminders(local[paymentKey])||hasReminders(remote[paymentKey]);if(!any)return false;
 var lLedger=local[ledgerKey]!==base[ledgerKey],rLedger=remote[ledgerKey]!==base[ledgerKey],lRem=local[paymentKey]!==base[paymentKey],rRem=remote[paymentKey]!==base[paymentKey];
 if(lLedger&&rLedger&&local[ledgerKey]!==remote[ledgerKey])return true;   // concurrent ledger merge would renumber entries
 if(lRem&&rLedger&&local[ledgerKey]!==remote[ledgerKey])return true;     // reminder created/changed here, ledger entries added elsewhere
 if(rRem&&lLedger&&local[ledgerKey]!==remote[ledgerKey])return true;     // reminder created/changed elsewhere, ledger entries added here
 return false;}
function snapshots(base,local,remote,valid){if(!valid(base)||!valid(local)||!valid(remote))return {ok:false,error:'Invalid snapshot'};try{if(reminderLedgerConflict(base,local,remote))throw Error('Payment reminders depend on the order of saved payments, and both devices changed records. Nothing was merged automatically. Both copies are kept for review.');var out={};keys.forEach(function(k){var b=base[k],l=local[k],r=remote[k],v;if(l===r)v=l;else if(l===b)v=r;else if(r===b)v=l;else if(k===ledgerKey)v=mergeLedger(b,l,r);else throw Error('Both devices changed the same stock or reminder records. Nothing was merged automatically. Review both copies.');if(v!==undefined)out[k]=v;});if(!valid(out))throw Error('Merged snapshot failed validation');return {ok:true,snapshot:out};}catch(e){return {ok:false,error:e.message};}}
return {snapshots:snapshots,ledger:mergeLedger};});
