// BolKhata payment reminders: pure, deterministic allocation of saved repayments onto exact-khata reminders.
//
// Store (localStorage key bolkhata-payment-reminders-v1), kept apart from the legacy free-text notes:
//   { schema:1, nextN:<int>, reminders:[ { id:'pr-<n>', customer:<exact ledger key>,
//       events:[ { n, type:'create'|'edit'|'cancel'|'reopen', ledgerSeq, anchorId?, plannedPaise, dueDate, active } ] } ] }
// Each event is append-only history. `ledgerSeq` is the ledger.seq when the event happened, so a saved repayment with
// seq s only sees events with ledgerSeq < s (a payment that happened before an event never uses it; events at the same
// ledgerSeq are ordered by their global counter n). Unknown fields are preserved by every operation.
//
// Allocation is DERIVED from the ledger (the authority): non-undone repayments in seq order consume the customer's
// reminders that were active at that moment, ordered by due date, then creation order, then id. Nothing here writes the
// ledger or any other store; undo of a payment simply disappears from the derivation, a later credit never revives
// consumed amounts, cancelling only stops future consumption and past consumption stays with the reminder.
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BolKhataPaymentReminders=api;})(typeof self!=='undefined'?self:this,function(){
'use strict';
var KEY='bolkhata-payment-reminders-v1',MAX_REMINDERS=2000,MAX_EVENTS=500,BAD=['__proto__','constructor','prototype'];
function isObj(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}
function safeInt(x){return typeof x==='number'&&Number.isSafeInteger(x);}
function ownKey(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;var d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function clone(x){return JSON.parse(JSON.stringify(x));}
function emptyStore(){return {schema:1,nextN:1,reminders:[]};}
function treeSafe(v,d){if(d>12)return false;if(v&&typeof v==='object'){return Object.keys(v).every(function(k){return BAD.indexOf(k)<0&&treeSafe(v[k],d+1);});}return typeof v!=='number'||isFinite(v);}

// ---- validation: any malformed row makes the whole store unusable (fail safe, never silently stripped) ----
function validateStore(v){
 if(!isObj(v))return {ok:false,error:'Payment reminder store is not an object.'};
 if(!treeSafe(v,0))return {ok:false,error:'Payment reminder store has unsafe keys.'};
 if(v.schema!==1)return {ok:false,error:'Unknown payment reminder schema.'};
 if(!safeInt(v.nextN)||v.nextN<1)return {ok:false,error:'Invalid reminder counter.'};
 if(!Array.isArray(v.reminders)||v.reminders.length>MAX_REMINDERS)return {ok:false,error:'Invalid reminder list.'};
 var ids={},i,j;
 for(i=0;i<v.reminders.length;i++){var r=v.reminders[i];
  if(!isObj(r)||typeof r.id!=='string'||!/^pr-[1-9]\d{0,15}$/.test(r.id)||ids[r.id])return {ok:false,error:'Invalid or duplicate reminder id.'};ids[r.id]=1;
  if(typeof r.customer!=='string'||!r.customer.trim()||BAD.indexOf(r.customer)>=0)return {ok:false,error:'Reminder has no exact customer key.'};
  if(!Array.isArray(r.events)||!r.events.length||r.events.length>MAX_EVENTS)return {ok:false,error:'Reminder history is missing.'};
  var prev=null;
  for(j=0;j<r.events.length;j++){var e=r.events[j];
   if(!isObj(e)||!safeInt(e.n)||e.n<1||e.n>=v.nextN)return {ok:false,error:'Invalid reminder event counter.'};
   if(prev&&e.n<=prev.n)return {ok:false,error:'Reminder events are out of order.'};
   if(!safeInt(e.ledgerSeq)||e.ledgerSeq<0||(prev&&e.ledgerSeq<prev.ledgerSeq))return {ok:false,error:'Invalid ledger anchor.'};
   if(e.anchorId!==undefined&&typeof e.anchorId!=='string')return {ok:false,error:'Invalid ledger anchor id.'};
   if(!safeInt(e.plannedPaise)||e.plannedPaise<1)return {ok:false,error:'Planned amount must be a positive whole number of paise.'};
   if(!validDate(e.dueDate))return {ok:false,error:'Invalid due date.'};
   if(['create','edit','cancel','reopen'].indexOf(e.type)<0||typeof e.active!=='boolean')return {ok:false,error:'Invalid reminder event.'};
   var wantActive=e.type!=='cancel';if(e.active!==wantActive)return {ok:false,error:'Reminder event state mismatch.'};
   if(j===0?e.type!=='create':(e.type==='create'||((e.type==='edit'||e.type==='cancel')&&!prev.active)||(e.type==='reopen'&&prev.active)))return {ok:false,error:'Reminder event sequence is not valid.'};
   if(e.type==='cancel'&&(e.plannedPaise!==prev.plannedPaise||e.dueDate!==prev.dueDate))return {ok:false,error:'Cancel must not change the plan.'};
   prev=e;}
  }
 var seen={};for(i=0;i<v.reminders.length;i++)for(j=0;j<v.reminders[i].events.length;j++){var n=v.reminders[i].events[j].n;if(seen[n])return {ok:false,error:'Duplicate event counter.'};seen[n]=1;}
 return {ok:true};}
function parse(text){if(text===null||text===undefined||text==='')return {ok:true,store:emptyStore(),empty:true};var v;try{v=JSON.parse(text);}catch(e){return {ok:false,error:'Payment reminders cannot be read.'};}var c=validateStore(v);return c.ok?{ok:true,store:v}:c;}
function serialize(store){return JSON.stringify(store);}

// ---- ledger reading (explicit input, never mutated) ----
function readLedger(ledger){if(!isObj(ledger)||!isObj(ledger.customers)||!Array.isArray(ledger.history))return null;if(!safeInt(ledger.seq)||ledger.seq<0)return null;return ledger;}
function current(r){return r.events[r.events.length-1];}
function stateAt(r,s){var st=null;for(var i=0;i<r.events.length;i++){if(r.events[i].ledgerSeq<s)st=r.events[i];else break;}return st;}
function byOrder(a,b){return a.due<b.due?-1:a.due>b.due?1:a.createdN-b.createdN||(a.id<b.id?-1:a.id>b.id?1:0);}

// ---- allocation ----
function allocate(store,ledger){
 var L=readLedger(ledger),out={ok:!!L,byId:{},trace:[],byCustomer:{},error:L?null:'Ledger is unreadable.'};if(!L)return out;
 var check=validateStore(store);if(!check.ok){out.ok=false;out.error=check.error;return out;}
 var groups={};
 store.reminders.forEach(function(r){(groups[r.customer]=groups[r.customer]||[]).push(r);});
 Object.keys(groups).forEach(function(customer){
  var rs=groups[customer],consumed={};rs.forEach(function(r){consumed[r.id]=0;});
  var pays=L.history.filter(function(e){return isObj(e)&&e.customer===customer&&e.type==='repayment'&&!e.undone&&safeInt(e.paise)&&e.paise>0&&safeInt(e.seq);}).sort(function(a,b){return a.seq-b.seq;});
  pays.forEach(function(p){
   var pool=p.paise,live=[];
   // Budget invariant: a payment may consume a reminder only up to the LOWEST plan that reminder has from that moment on
   // (so an edit that lowered the plan can never be exceeded when an older payment is undone and later ones reroute).
   rs.forEach(function(r){var st=stateAt(r,p.seq);if(!st||!st.active)return;var cap=st.plannedPaise,k;for(k=0;k<r.events.length;k++)if(r.events[k].ledgerSeq>=p.seq&&r.events[k].plannedPaise<cap)cap=r.events[k].plannedPaise;
    if(cap>consumed[r.id])live.push({id:r.id,due:st.dueDate,createdN:r.events[0].n,room:cap-consumed[r.id]});});
   var allocated=0;
   live.sort(byOrder).forEach(function(x){if(pool<=0)return;var take=Math.min(pool,x.room);consumed[x.id]+=take;pool-=take;allocated+=take;});
   out.trace.push({seq:p.seq,customer:customer,paise:p.paise,allocatedPaise:allocated});});
  rs.forEach(function(r){var c=current(r),paid=consumed[r.id],review=false,i;
   for(i=0;i<r.events.length;i++){var e=r.events[i];if(e.ledgerSeq>L.seq)review=true;if(e.anchorId){var row=L.history.filter(function(h){return isObj(h)&&h.seq===e.ledgerSeq;})[0];if(!row||row.id!==e.anchorId)review=true;}}
   var cancelled=!c.active,settled=c.active&&paid>=c.plannedPaise;
   out.byId[r.id]={id:r.id,customer:customer,plannedPaise:c.plannedPaise,dueDate:c.dueDate,createdN:r.events[0].n,
    consumedPaise:Math.min(paid,c.active?c.plannedPaise:paid),remainingPaise:c.active?Math.max(0,c.plannedPaise-paid):0,
    status:review?'review':cancelled?'cancelled':settled?'settled':'active'};});
  // The ledger stays the authority on debt: if what is still scheduled is more than the khata owes now (for example a credit was undone), say so.
  var sched=0;rs.forEach(function(r){var x=out.byId[r.id];if(x.status==='active'||x.status==='review')sched+=x.remainingPaise;});
  var owed=receivable(L,customer);out.byCustomer[customer]={scheduledPaise:sched,receivablePaise:owed,exceedsDebt:sched>owed};
  rs.forEach(function(r){out.byId[r.id].exceedsDebt=sched>owed&&out.byId[r.id].remainingPaise>0;});});
 return out;}
function receivable(ledger,customer){var L=readLedger(ledger);if(!L||!ownKey(L.customers,customer)||!safeInt(L.customers[customer]))return 0;return Math.max(0,L.customers[customer]);}
function availability(store,ledger,customer,excludeId){
 var a=allocate(store,ledger);if(!a.ok)return {ok:false,error:a.error};var rec=receivable(ledger,customer),sched=0;
 Object.keys(a.byId).forEach(function(id){var x=a.byId[id];if(x.customer===customer&&id!==excludeId&&(x.status==='active'||x.status==='review'))sched+=x.remainingPaise;});
 if(!safeInt(sched))return {ok:false,error:'Amount is outside the safe range.'};
 return {ok:true,receivablePaise:rec,scheduledPaise:sched,availablePaise:Math.max(0,rec-sched)};}

// ---- operations: return a NEW store (input untouched) or a coded error; they never write anywhere ----
function fail(code,extra){return Object.assign({ok:false,code:code},extra||{});}
function nextEvent(store,ledger,fields){var seq=ledger.seq,row=ledger.history.filter(function(h){return isObj(h)&&h.seq===seq;})[0],e=Object.assign({n:store.nextN,ledgerSeq:seq},fields);if(row&&typeof row.id==='string')e.anchorId=row.id;return e;}
function create(store,input,ledger){
 var L=readLedger(ledger);if(!L)return fail('ledger_unreadable');var chk=validateStore(store);if(!chk.ok)return fail('store_corrupt',{error:chk.error});
 input=input||{};var customer=input.customer;
 if(typeof customer!=='string'||!ownKey(L.customers,customer)||BAD.indexOf(customer)>=0)return fail('bad_customer');
 if(!safeInt(L.customers[customer])||L.customers[customer]<=0)return fail('not_owed');
 var p=input.plannedPaise;if(!safeInt(p)||p<1)return fail('bad_amount');if(!validDate(input.dueDate))return fail('bad_date');
 if(store.reminders.length>=MAX_REMINDERS)return fail('too_many');
 var av=availability(store,L,customer,null);if(!av.ok)return fail('unsafe',{error:av.error});if(p>av.availablePaise)return fail('exceeds_available',{availablePaise:av.availablePaise});
 var s=clone(store),ev=nextEvent(s,L,{type:'create',plannedPaise:p,dueDate:input.dueDate,active:true}),id='pr-'+s.nextN;s.nextN+=1;s.reminders.push({id:id,customer:customer,events:[ev]});
 return {ok:true,store:s,id:id};}
function find(s,id){return s.reminders.filter(function(r){return r.id===id;})[0];}
function edit(store,id,changes,ledger){
 var L=readLedger(ledger);if(!L)return fail('ledger_unreadable');var chk=validateStore(store);if(!chk.ok)return fail('store_corrupt',{error:chk.error});
 var s=clone(store),r=find(s,id);if(!r)return fail('not_found');var a=allocate(store,L).byId[id],c=current(r);
 if(a.status==='review')return fail('needs_review');if(a.status==='cancelled')return fail('bad_state');if(a.status==='settled')return fail('settled');
 changes=changes||{};var p=changes.plannedPaise===undefined?c.plannedPaise:changes.plannedPaise,d=changes.dueDate===undefined?c.dueDate:changes.dueDate;
 if(!safeInt(p)||p<1)return fail('bad_amount');if(!validDate(d))return fail('bad_date');if(p===c.plannedPaise&&d===c.dueDate)return fail('no_change');
 if(p<a.consumedPaise)return fail('below_paid',{paidPaise:a.consumedPaise});
 var av=availability(store,L,r.customer,id);if(!av.ok)return fail('unsafe',{error:av.error});if(p-a.consumedPaise>av.availablePaise)return fail('exceeds_available',{availablePaise:av.availablePaise+a.consumedPaise});
 r.events.push(nextEvent(s,L,{type:'edit',plannedPaise:p,dueDate:d,active:true}));s.nextN+=1;return {ok:true,store:s,id:id};}
function cancel(store,id,ledger){
 var L=readLedger(ledger);if(!L)return fail('ledger_unreadable');var chk=validateStore(store);if(!chk.ok)return fail('store_corrupt',{error:chk.error});
 var s=clone(store),r=find(s,id);if(!r)return fail('not_found');var a=allocate(store,L).byId[id],c=current(r);
 if(a.status==='review')return fail('needs_review');if(a.status==='cancelled')return fail('bad_state');if(a.status==='settled')return fail('settled');
 r.events.push(nextEvent(s,L,{type:'cancel',plannedPaise:c.plannedPaise,dueDate:c.dueDate,active:false}));s.nextN+=1;return {ok:true,store:s,id:id};}
function reopen(store,id,ledger){
 var L=readLedger(ledger);if(!L)return fail('ledger_unreadable');var chk=validateStore(store);if(!chk.ok)return fail('store_corrupt',{error:chk.error});
 var s=clone(store),r=find(s,id);if(!r)return fail('not_found');var a=allocate(store,L).byId[id],c=current(r);
 if(a.status==='review')return fail('needs_review');if(a.status!=='cancelled')return fail('bad_state');
 // Payments saved while it was cancelled are never applied retroactively; only what it already consumed stays consumed.
 var paid=a.consumedPaise;if(paid>=c.plannedPaise)return fail('settled');
 var av=availability(store,L,r.customer,id);if(!av.ok)return fail('unsafe',{error:av.error});if(c.plannedPaise-paid>av.availablePaise)return fail('exceeds_available',{availablePaise:av.availablePaise+paid});
 r.events.push(nextEvent(s,L,{type:'reopen',plannedPaise:c.plannedPaise,dueDate:c.dueDate,active:true}));s.nextN+=1;return {ok:true,store:s,id:id};}
function list(store,ledger){var a=allocate(store,ledger);if(!a.ok)return [];return Object.keys(a.byId).map(function(id){return a.byId[id];}).sort(function(x,y){return x.dueDate<y.dueDate?-1:x.dueDate>y.dueDate?1:x.createdN-y.createdN;});}
return {KEY:KEY,emptyStore:emptyStore,validateStore:validateStore,parse:parse,serialize:serialize,allocate:allocate,availability:availability,receivable:receivable,create:create,edit:edit,cancel:cancel,reopen:reopen,list:list};
});
