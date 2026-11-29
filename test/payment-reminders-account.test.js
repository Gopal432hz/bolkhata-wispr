'use strict';
// Backup / export / import / account-state / merge / server validation for the separate payment reminder store.
const test=require('node:test'),a=require('node:assert/strict');
const L=require('../public/ledger.js'),P=require('../public/payment-reminders.js'),Snap=require('../public/snapshot.js'),Merge=require('../public/account-merge.js'),AS=require('../public/account-state.js'),Srv=require('../accounts.js');
const LK='bolkhata-ledger-v1',RK='bolkhata-payment-reminders-v1',LEG='bolkhata-reminders-v1';
function ledger(){const l=L.createLedger();L.applyEntry(l,{customer:'ramesh kumar [chai]',paise:20000,type:'credit'});L.applyEntry(l,{customer:'ramesh kumar [gali2]',paise:5000,type:'credit'});return l;}
function snap(l,store){const s={[LK]:JSON.stringify(l)};if(store)s[RK]=P.serialize(store);return s;}
function withReminder(l,planned=10000,date='2026-12-05',customer='ramesh kumar [chai]'){return P.create(P.emptyStore(),{customer,plannedPaise:planned,dueDate:date},l).store;}
test('snapshot accepts a valid payment reminder store and the legacy note array side by side; unknown keys still rejected',()=>{
 const l=ledger(),s=snap(l,withReminder(l));s[LEG]=JSON.stringify([{text:'call',date:'2026-12-01',done:false}]);a.equal(Snap.valid(s),true);a.equal(Snap.valid(Object.assign({},s,{'bolkhata-other':'{}'})),false);});
test('snapshot rejects malformed or inconsistent linked rows instead of stripping them',()=>{
 const l=ledger(),st=withReminder(l),mut=f=>{const c=JSON.parse(JSON.stringify(st));f(c);return snap(l,c);};
 for(const f of [c=>{c.schema=2},c=>{c.reminders[0].events[0].plannedPaise=1.5},c=>{c.reminders[0].customer='ghost'},c=>{c.reminders[0].events[0].ledgerSeq=99},c=>{c.reminders[0].events[0].dueDate='2026-02-31'},c=>{c.nextN=0},c=>{c.reminders[0].events[0].type='cancel'}])a.equal(Snap.valid(mut(f)),false,f.toString());
 a.equal(Snap.valid({[RK]:'{bad'}),false);a.equal(Snap.valid({[RK]:'[]'}),false);a.equal(Snap.valid({[RK]:'{"schema":1,"nextN":1,"reminders":[],"__proto__":{"x":1}}'}),false);
 const u=JSON.parse(JSON.stringify(st));u.extra={keep:true};a.equal(Snap.valid(snap(l,u)),true,'unknown fields are allowed and untouched');});
test('restore replaces and clears the new store as part of an account switch (isolation) and rolls back on failure',()=>{
 const l=ledger(),st=withReminder(l);const m=new Map();const store={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};
 Snap.restore(store,snap(l,st));a.equal(m.get(RK),P.serialize(st));
 Snap.restore(store,{});a.equal(m.has(RK),false,'another account never sees these reminders');a.equal(m.has(LK),false);
 Snap.restore(store,snap(l,st));let fail=true;const flaky={getItem:store.getItem,removeItem:store.removeItem,setItem:(k,v)=>{if(k===RK&&fail){fail=false;throw Error('quota');}m.set(k,v);}};
 const other=snap(ledger(),withReminder(ledger(),5000,'2026-12-09','ramesh kumar [gali2]'));
 a.throws(()=>Snap.restore(flaky,other),/Restore failed/);a.equal(m.get(RK),P.serialize(st),'previous reminder store preserved after failed restore');});
test('account state reads the new key and detects its changes',()=>{
 const m=new Map([[LK,'x'],[RK,'y'],['unrelated','z']]);const st={getItem:k=>m.has(k)?m.get(k):null};const r=AS.read(st);a.equal(r[RK],'y');a.equal(r.unrelated,undefined);a.equal(AS.same({[RK]:'a'},{[RK]:'b'}),false);});
test('merge: one-sided reminder change is kept; both-sided change fails safe for review; unknown fields pass through untouched',()=>{
 const l=ledger(),base=snap(l),s1=withReminder(l,10000,'2026-12-05');const u=JSON.parse(JSON.stringify(s1));u.extra={keep:1};
 const local=snap(l,u),remote=snap(l);
 const one=Merge.snapshots(base,local,remote,Snap.valid);a.equal(one.ok,true);a.equal(one.snapshot[RK],P.serialize(u),'bytes preserved');
 const other=withReminder(l,5000,'2026-12-09','ramesh kumar [gali2]'),both=Merge.snapshots(base,local,snap(l,other),Snap.valid);a.equal(both.ok,false);a.match(both.error,/Nothing was merged automatically/);
 const same=Merge.snapshots(base,local,local,Snap.valid);a.equal(same.ok,true);});
test('merge keeps the ledger authoritative: a remote payment merges and reduces the reminder only through derivation',()=>{
 const l=ledger(),st=withReminder(l,10000,'2026-12-05'),base=snap(l,st);const l2=JSON.parse(JSON.stringify(l));L.applyEntry(l2,{customer:'ramesh kumar [chai]',paise:4000,type:'repayment'});
 const m=Merge.snapshots(base,base,snap(l2,st),Snap.valid);a.equal(m.ok,true);const merged=JSON.parse(m.snapshot[LK]);const alloc=P.allocate(JSON.parse(m.snapshot[RK]),merged);a.equal(alloc.byId['pr-1'].consumedPaise,4000);a.equal(m.snapshot[RK],P.serialize(st),'reminder bytes unchanged by a ledger merge');});
test('server snapshot whitelist accepts the new key with a valid shape and rejects malformed rows',()=>{
 const l=ledger(),st=withReminder(l);a.equal(Srv.validSnapshot(snap(l,st)),true);a.equal(Srv.validSnapshot({[RK]:'[]'}),false);a.equal(Srv.validSnapshot({[RK]:'{"schema":2,"nextN":1,"reminders":[]}'}),false);
 const bad=JSON.parse(JSON.stringify(st));bad.reminders[0].events[0].plannedPaise=0;a.equal(Srv.validSnapshot(snap(l,bad)),false);a.equal(Srv.validSnapshot({'bolkhata-unknown':'{}'}),false);});

// ---- release gate: concurrent ledger changes meeting payment reminders fail safe ----
const MSG=/Nothing was merged automatically\. Both copies are kept for review/;
test('device B older payment merged after device A reminder never consumes it automatically: merge fails safe',()=>{
 const baseL=ledger(),base=snap(baseL);                       // base: no reminders yet
 const A=snap(baseL,withReminder(baseL,10000,'2026-12-05'));    // device A: creates the reminder (ledger unchanged)
 const lB=JSON.parse(JSON.stringify(baseL));L.applyEntry(lB,{customer:'ramesh kumar [chai]',paise:4000,type:'repayment'});const B=snap(lB);   // device B: an older payment
 for(const [local,remote] of [[A,B],[B,A]]){const m=Merge.snapshots(base,local,remote,Snap.valid);a.equal(m.ok,false);a.match(m.error,MSG);a.equal(m.snapshot,undefined,'no merged snapshot is produced');}
 a.equal(A[RK]!==undefined&&JSON.parse(A[RK]).reminders.length,1,'both inputs are untouched for review');});
test('concurrent ledger merge with payment reminders on either side or in the base fails safe',()=>{
 const l0=ledger(),st=withReminder(l0,10000,'2026-12-05');const base=snap(l0,st);
 const l1=JSON.parse(JSON.stringify(l0));L.applyEntry(l1,{customer:'ramesh kumar [chai]',paise:1000,type:'repayment'});const l2=JSON.parse(JSON.stringify(l0));L.applyEntry(l2,{customer:'ramesh kumar [gali2]',paise:500,type:'repayment'});
 const m=Merge.snapshots(base,snap(l1,st),snap(l2,st),Snap.valid);a.equal(m.ok,false);a.match(m.error,MSG);
 const none=snap(l0),n1=snap(l1),n2=snap(l2);const ok=Merge.snapshots(none,n1,n2,Snap.valid);a.equal(ok.ok,true,'without reminders the existing ledger merge is unchanged');
 const empty=P.emptyStore(),e0=snap(l0,empty),e1=snap(l1,empty),e2=snap(l2,empty);a.equal(Merge.snapshots(e0,e1,e2,Snap.valid).ok,true,'an empty reminder store does not block');});
test('benign one-sided paths still merge: reminders in base with only one device changing the ledger, or one device doing both',()=>{
 const l0=ledger(),st=withReminder(l0,10000,'2026-12-05'),base=snap(l0,st);const l1=JSON.parse(JSON.stringify(l0));L.applyEntry(l1,{customer:'ramesh kumar [chai]',paise:4000,type:'repayment'});
 const oneSided=Merge.snapshots(base,base,snap(l1,st),Snap.valid);a.equal(oneSided.ok,true);a.equal(oneSided.snapshot[RK],P.serialize(st));
 const oneSided2=Merge.snapshots(base,snap(l1,st),base,Snap.valid);a.equal(oneSided2.ok,true);
 const both=withReminder(l1,2000,'2026-12-09','ramesh kumar [gali2]'),dev=Merge.snapshots(base,snap(l1,both),base,Snap.valid);a.equal(dev.ok,true,'the same device changed the ledger and the reminders');a.equal(dev.snapshot[RK],P.serialize(both));
 const nothing=Merge.snapshots(base,base,base,Snap.valid);a.equal(nothing.ok,true);});
test('only reminders changed on both sides, or on one side while the other changed the ledger, never merges automatically',()=>{
 const l0=ledger(),base=snap(l0,withReminder(l0,10000,'2026-12-05'));const st2=withReminder(l0,10000,'2026-12-05');const edited=P.edit(st2,'pr-1',{plannedPaise:9000},l0).store;
 const l1=JSON.parse(JSON.stringify(l0));L.applyEntry(l1,{customer:'ramesh kumar [chai]',paise:1000,type:'repayment'});
 a.equal(Merge.snapshots(base,snap(l0,edited),snap(l1,st2),Snap.valid).ok,false);a.equal(Merge.snapshots(base,snap(l1,st2),snap(l0,edited),Snap.valid).ok,false);});
test('account engine: a conflicting merge keeps both copies for review and applies nothing',async()=>{
 const m=new Map();const storage={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};
 const E=AS.engine(storage,Snap.valid,Snap.restore,Merge.snapshots);const l0=ledger(),base=snap(l0);
 const o1=await E.open('owner-1',async()=>({revision:1,payload:base}));a.ok(['ready','pending'].includes(o1.status));
 const A=snap(l0,withReminder(l0,10000,'2026-12-05'));Snap.restore(storage,A);E.changed();
 const lB=JSON.parse(JSON.stringify(l0));L.applyEntry(lB,{customer:'ramesh kumar [chai]',paise:4000,type:'repayment'});const B=snap(lB);
 const out=await E.flush(async()=>({conflict:true}),async()=>({revision:2,payload:B}));
 a.equal(out.status,'conflict','no automatic merge');a.equal(storage.getItem(RK),A[RK],'local reminders kept untouched');a.equal(JSON.parse(storage.getItem(LK)).history.length,JSON.parse(A[LK]).history.length,'local ledger kept untouched');
 const st=E.state();a.equal(st.conflict,true);a.equal(st.dirty,true);a.equal(st.base[LK],base[LK],'the common base is kept so the review can still compare both copies');});
test('no merge bypass: the engine only merges through the supplied function and the server stores whole snapshots by revision',()=>{
 const fs=require('fs'),path=require('path');const auto=fs.readFileSync(path.join(__dirname,'..','public','account-auto-ui.js'),'utf8');a.equal((auto.match(/BolKhataMerge\.snapshots/g)||[]).length,1);
 const srv=fs.readFileSync(path.join(__dirname,'..','accounts.js'),'utf8');a.equal(/merge/i.test(srv),false,'accounts.js never merges');});
