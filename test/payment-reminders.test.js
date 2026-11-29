'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const L=require('../public/ledger.js'),P=require('../public/payment-reminders.js');
function led(entries){const l=L.createLedger();for(const e of entries){const r=L.applyEntry(l,e);if(!r.ok)throw Error(r.error);}return l;}
const credit=(c,p)=>({customer:c,paise:p,type:'credit'}),pay=(c,p)=>({customer:c,paise:p,type:'repayment'});
function mk(l,steps){let s=P.emptyStore();const ids=[];for(const st of steps){const r=P.create(s,st,l);a.equal(r.ok,true,JSON.stringify(r));s=r.store;ids.push(r.id);}return {s,ids};}
const D=(n)=>'2026-12-'+String(n).padStart(2,'0');
const rem=(s,l,id)=>P.allocate(s,l).byId[id];
test('200 rupees due permits one 200 or 100+100 and rejects 100+120',()=>{
 const l=led([credit('ramesh',20000)]);
 let r=P.create(P.emptyStore(),{customer:'ramesh',plannedPaise:20000,dueDate:D(5)},l);a.equal(r.ok,true);
 const two=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)},{customer:'ramesh',plannedPaise:10000,dueDate:D(9)}]);a.equal(P.availability(two.s,l,'ramesh').availablePaise,0);
 const bad=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)}]);const x=P.create(bad.s,{customer:'ramesh',plannedPaise:12000,dueDate:D(9)},l);a.equal(x.ok,false);a.equal(x.code,'exceeds_available');a.equal(x.availablePaise,10000);});
test('invalid amounts, dates, customers and unowed khatas are blocked',()=>{
 const l=led([credit('ramesh',20000),credit('geeta',5000),pay('geeta',5000)]);const E=P.emptyStore();
 for(const p of [0,-1,1.5,NaN,Infinity,'100',null,Number.MAX_SAFE_INTEGER+1,9007199254740993])a.equal(P.create(E,{customer:'ramesh',plannedPaise:p,dueDate:D(5)},l).code,'bad_amount',String(p));
 for(const d of ['2026-02-30','12/05/2026','',null,undefined,'2026-13-01'])a.equal(P.create(E,{customer:'ramesh',plannedPaise:100,dueDate:d},l).code,'bad_date');
 a.equal(P.create(E,{customer:'nobody',plannedPaise:100,dueDate:D(5)},l).code,'bad_customer');a.equal(P.create(E,{customer:'__proto__',plannedPaise:100,dueDate:D(5)},l).code,'bad_customer');a.equal(P.create(E,{customer:'geeta',plannedPaise:100,dueDate:D(5)},l).code,'not_owed');
 a.equal(P.create(E,{customer:'ramesh',plannedPaise:20001,dueDate:D(5)},l).code,'exceeds_available');});
test('partial 100 payment consumes the reminder; remaining and the new schedule room follow',()=>{
 const l=led([credit('ramesh',20000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);
 L.applyEntry(l,pay('ramesh',10000));let x=rem(s,l,ids[0]);a.deepEqual([x.consumedPaise,x.remainingPaise,x.status],[10000,10000,'active']);
 const av=P.availability(s,l,'ramesh');a.deepEqual([av.receivablePaise,av.scheduledPaise,av.availablePaise],[10000,10000,0]);
 L.applyEntry(l,pay('ramesh',10000));x=rem(s,l,ids[0]);a.deepEqual([x.remainingPaise,x.status],[0,'settled']);a.equal(P.availability(s,l,'ramesh').availablePaise,0);});
test('earliest due first; same date uses creation order then stable id, never amount',()=>{
 const l=led([credit('ramesh',50000)]);
 const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(9)},{customer:'ramesh',plannedPaise:30000,dueDate:D(5)},{customer:'ramesh',plannedPaise:5000,dueDate:D(5)},{customer:'ramesh',plannedPaise:5000,dueDate:D(5)}]);
 L.applyEntry(l,pay('ramesh',32500));const r=ids.map(i=>rem(s,l,i));
 a.equal(r[1].consumedPaise,30000,'D5 first created fills first');a.equal(r[2].consumedPaise,2500,'same date: second created next, even though smaller');a.equal(r[3].consumedPaise,0);a.equal(r[0].consumedPaise,0);
 a.deepEqual(P.list(s,l).map(x=>x.id),[ids[1],ids[2],ids[3],ids[0]],'listed by date then creation order');});
test('five same-name accounts are isolated by exact key',()=>{
 const keys=['ramesh kumar [chai]','ramesh kumar [gali2]','ramesh kumar [doodh]','ramesh kumar [shop 500]','ramesh kumar [naya]'];
 const l=led(keys.map((k,i)=>credit(k,10000*(i+1))));const {s,ids}=mk(l,keys.map((k,i)=>({customer:k,plannedPaise:10000*(i+1),dueDate:D(5+i)})));
 L.applyEntry(l,pay(keys[2],15000));const r=ids.map(i=>rem(s,l,i));a.deepEqual(r.map(x=>x.consumedPaise),[0,0,15000,0,0]);
 a.equal(P.create(s,{customer:'ramesh kumar',plannedPaise:100,dueDate:D(5)},l).code,'bad_customer','plain base name does not exist');
 a.equal(P.availability(s,l,keys[0]).availablePaise,0);a.equal(P.availability(s,l,keys[3]).scheduledPaise,40000);});
test('overpayment settles only up to what is owed and the remainder never goes negative',()=>{
 const l=led([credit('ramesh',20000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);L.applyEntry(l,pay('ramesh',50000));
 const x=rem(s,l,ids[0]);a.deepEqual([x.consumedPaise,x.remainingPaise,x.status],[20000,0,'settled']);a.equal(l.customers.ramesh,-30000,'ledger untouched by reminders');});
test('a later credit does not resurrect paid amounts',()=>{
 const l=led([credit('ramesh',20000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);L.applyEntry(l,pay('ramesh',20000));L.applyEntry(l,credit('ramesh',15000));
 a.equal(rem(s,l,ids[0]).status,'settled');a.equal(rem(s,l,ids[0]).remainingPaise,0);a.equal(P.availability(s,l,'ramesh').availablePaise,15000);});
test('payment before reminder creation never consumes it; later creation after a prior partial payment does not double count',()=>{
 const l=led([credit('ramesh',20000),pay('ramesh',5000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:15000,dueDate:D(5)}]);
 a.deepEqual([rem(s,l,ids[0]).consumedPaise,rem(s,l,ids[0]).remainingPaise],[0,15000]);
 a.equal(P.create(s,{customer:'ramesh',plannedPaise:1,dueDate:D(6)},l).code,'exceeds_available');
 L.applyEntry(l,pay('ramesh',5000));a.equal(rem(s,l,ids[0]).consumedPaise,5000);});
test('undo restores the allocation and a later payment can reroute to the earliest due',()=>{
 const l=led([credit('ramesh',30000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(3)},{customer:'ramesh',plannedPaise:20000,dueDate:D(9)}]);
 L.applyEntry(l,pay('ramesh',10000));L.applyEntry(l,pay('ramesh',10000));a.deepEqual(ids.map(i=>rem(s,l,i).consumedPaise),[10000,10000]);
 L.undoLast(l);a.deepEqual(ids.map(i=>rem(s,l,i).consumedPaise),[10000,0],'last payment undone');
 const l2=led([credit('ramesh',30000)]);const m=mk(l2,[{customer:'ramesh',plannedPaise:10000,dueDate:D(3)},{customer:'ramesh',plannedPaise:20000,dueDate:D(9)}]);
 L.applyEntry(l2,pay('ramesh',10000));L.applyEntry(l2,pay('ramesh',10000));const first=l2.history[1];first.undone=true;l2.customers.ramesh+=10000;
 a.deepEqual(m.ids.map(i=>rem(m.s,l2,i).consumedPaise),[10000,0],'earlier payment undone: the later one reroutes to the earliest due');
 const again=P.allocate(m.s,l2);a.deepEqual(P.allocate(m.s,l2),again,'idempotent on reload');});
test('edit, cancel and reopen use windows: history is kept, released amounts are not reused, edits below paid are blocked',()=>{
 const l=led([credit('ramesh',30000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);const id=ids[0];
 L.applyEntry(l,pay('ramesh',5000));
 a.equal(P.edit(s,id,{plannedPaise:4000},l).code,'below_paid');let e=P.edit(s,id,{plannedPaise:25000},l);a.equal(e.ok,true);s=e.store;a.equal(rem(s,l,id).remainingPaise,20000);
 a.equal(P.edit(s,id,{plannedPaise:30001},l).code,'exceeds_available');a.equal(P.edit(s,id,{plannedPaise:25000},l).code,'no_change');
 e=P.edit(s,id,{dueDate:D(12)},l);s=e.store;a.equal(rem(s,l,id).dueDate,D(12));
 const c=P.cancel(s,id,l);a.equal(c.ok,true);s=c.store;let x=rem(s,l,id);a.deepEqual([x.status,x.remainingPaise,x.consumedPaise],['cancelled',0,5000],'cancel releases only unpaid and keeps past consumption');
 const before=l.customers.ramesh;L.applyEntry(l,pay('ramesh',3000));x=rem(s,l,id);a.equal(x.consumedPaise,5000,'payments while cancelled never apply');a.equal(l.customers.ramesh,before-3000);
 a.equal(P.availability(s,l,'ramesh').scheduledPaise,0);
 const ro=P.reopen(s,id,l);a.equal(ro.ok,true);s=ro.store;x=rem(s,l,id);a.deepEqual([x.status,x.consumedPaise,x.remainingPaise],['active',5000,20000]);
 a.equal(P.reopen(s,id,l).code,'bad_state');a.equal(P.cancel(s,'pr-99',l).code,'not_found');});
test('reopen is blocked when it would exceed the receivable; settled reminders cannot be edited or cancelled',()=>{
 const l=led([credit('ramesh',20000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);s=P.cancel(s,ids[0],l).store;
 const m=P.create(s,{customer:'ramesh',plannedPaise:20000,dueDate:D(6)},l);a.equal(m.ok,true);a.equal(P.reopen(m.store,ids[0],l).code,'exceeds_available');
 const l2=led([credit('geeta',10000)]);const g=mk(l2,[{customer:'geeta',plannedPaise:10000,dueDate:D(5)}]);L.applyEntry(l2,pay('geeta',10000));a.equal(P.edit(g.s,g.ids[0],{plannedPaise:20000},l2).code,'settled');a.equal(P.cancel(g.s,g.ids[0],l2).code,'settled');});
test('same-ledger-seq edits are ordered by their event counter; a payment sees only earlier events',()=>{
 const l=led([credit('ramesh',30000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)}]);
 s=P.edit(s,ids[0],{plannedPaise:15000},l).store;s=P.edit(s,ids[0],{dueDate:D(2)},l).store;a.equal(s.reminders[0].events.length,3);a.equal(new Set(s.reminders[0].events.map(e=>e.ledgerSeq)).size,1);
 const x=rem(s,l,ids[0]);a.deepEqual([x.plannedPaise,x.dueDate],[15000,D(2)]);L.applyEntry(l,pay('ramesh',15000));a.equal(rem(s,l,ids[0]).status,'settled');});
test('ledger replaced by an older copy marks reminders for review instead of guessing',()=>{
 const l=led([credit('ramesh',20000),pay('ramesh',100)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)}]);
 const older=led([credit('ramesh',20000)]);a.equal(rem(s,older,ids[0]).status,'review');a.equal(P.edit(s,ids[0],{plannedPaise:9000},older).code,'needs_review');
 const other=led([credit('ramesh',20000),credit('ramesh',500)]);a.equal(rem(s,other,ids[0]).status,'review','different entry at the anchor');});
test('validation rejects malformed linked rows and preserves unknown fields through operations',()=>{
 const l=led([credit('ramesh',20000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)}]);
 const bads=[x=>{x.schema=2},x=>{x.nextN=0},x=>{x.reminders[0].customer=''},x=>{x.reminders[0].id='pr-7x'},x=>{x.reminders[0].events[0].plannedPaise=1.5},x=>{x.reminders[0].events[0].dueDate='2026-02-31'},x=>{x.reminders[0].events[0].type='edit'},x=>{x.reminders[0].events[0].active=false},x=>{x.reminders[0].events[0].n=99},x=>{x.reminders.push(JSON.parse(JSON.stringify(x.reminders[0])))},x=>{x.reminders[0].events=[]},x=>{x.reminders[0].events[0].ledgerSeq=-1}];
 for(const f of bads){const c=JSON.parse(JSON.stringify(s));f(c);a.equal(P.validateStore(c).ok,false,f.toString());a.equal(P.create(c,{customer:'ramesh',plannedPaise:100,dueDate:D(6)},l).code,'store_corrupt');}
 const u=JSON.parse(JSON.stringify(s));u.extra={keep:1};u.reminders[0].note='x';u.reminders[0].events[0].extra=[1];const r=P.edit(u,ids[0],{plannedPaise:9000},l);a.equal(r.ok,true);a.equal(r.store.extra.keep,1);a.equal(r.store.reminders[0].note,'x');a.deepEqual(r.store.reminders[0].events[0].extra,[1]);
 a.equal(P.validateStore(JSON.parse('{"schema":1,"nextN":1,"reminders":[],"__proto__":{"x":1}}')).ok,false,'own __proto__ key is rejected, not stripped');});
test('reload idempotence and operations never mutate their inputs or the ledger',()=>{
 const l=led([credit('ramesh',20000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:10000,dueDate:D(5)}]);L.applyEntry(l,pay('ramesh',4000));
 const snap=JSON.stringify([s,l]);P.edit(s,ids[0],{plannedPaise:9000},l);P.cancel(s,ids[0],l);P.allocate(s,l);a.equal(JSON.stringify([s,l]),snap);
 const text=P.serialize(s);const p=P.parse(text);a.equal(p.ok,true);a.deepEqual(P.allocate(p.store,l),P.allocate(s,l));a.equal(P.parse('{bad').ok,false);a.equal(P.parse(null).empty,true);});
test('huge safe amounts stay exact and sums outside the safe range are refused',()=>{
 const big=900719925474099,l=led([credit('big',big)]);l.customers.big=big;
 const r=P.create(P.emptyStore(),{customer:'big',plannedPaise:big,dueDate:D(5)},l);a.equal(r.ok,true);a.equal(rem(r.store,l,r.id).remainingPaise,big);
 const l2={customers:{x:Number.MAX_SAFE_INTEGER},history:[],seq:0};const s=P.create(P.emptyStore(),{customer:'x',plannedPaise:Number.MAX_SAFE_INTEGER-1,dueDate:D(5)},l2);a.equal(s.ok,true);a.equal(P.create(s.store,{customer:'x',plannedPaise:1,dueDate:D(5)},l2).ok,true);a.equal(P.create(s.store,{customer:'x',plannedPaise:2,dueDate:D(5)},l2).code,'exceeds_available');});

// ---- budget invariants (release gate) ----
test('undo an older payment: later payments reroute into the lowered plan; allocations never exceed the plan or a payment, and ledger debt stays authoritative',()=>{
 const l=led([credit('ramesh',30000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:5000,dueDate:D(1)},{customer:'ramesh',plannedPaise:20000,dueDate:D(3)}]);const [x,y]=ids;
 L.applyEntry(l,pay('ramesh',5000));L.applyEntry(l,pay('ramesh',15000));
 s=P.edit(s,y,{plannedPaise:15000},l).store;L.applyEntry(l,pay('ramesh',5000));
 let ax=rem(s,l,x),ay=rem(s,l,y);a.deepEqual([ax.consumedPaise,ay.consumedPaise,ay.remainingPaise],[5000,15000,0]);
 l.history[1].undone=true;l.customers.ramesh+=5000;   // undo the OLDEST payment (index 0 is the credit)
 ax=rem(s,l,x);ay=rem(s,l,y);a.deepEqual([ax.consumedPaise,ax.remainingPaise,ay.consumedPaise,ay.remainingPaise],[5000,0,15000,0],'later payment reroutes; never above the lowered plan');
 const tr=P.allocate(s,l).trace;for(const t of tr)a.ok(t.allocatedPaise<=t.paise,'a payment is never allocated twice');
 a.equal(tr.reduce((n,t)=>n+t.allocatedPaise,0),20000,'exactly the two live reminders\' plans');a.equal(l.customers.ramesh,10000,'ledger debt is the authority and was not changed by reminders');
 a.equal(P.availability(s,l,'ramesh').scheduledPaise,0);});
test('consumption can never exceed the lowest plan from that payment onward, even when an undo changes who consumed what',()=>{
 const l=led([credit('ramesh',50000)]);let {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(3)}]);const id=ids[0];
 L.applyEntry(l,pay('ramesh',12000));s=P.edit(s,id,{plannedPaise:12000},l).store;L.applyEntry(l,pay('ramesh',9000));
 const x=rem(s,l,id);a.deepEqual([x.consumedPaise,x.remainingPaise,x.status],[12000,0,'settled']);
 l.history[1].undone=true;l.customers.ramesh+=12000;const y=rem(s,l,id);a.ok(y.consumedPaise<=12000&&y.remainingPaise>=0);a.equal(y.consumedPaise,9000);a.equal(y.remainingPaise,3000);});
test('an undone credit makes scheduled amounts exceed the debt: flagged, not hidden; new schedules blocked',()=>{
 const l=led([credit('ramesh',20000)]);const {s,ids}=mk(l,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);L.undoLast(l);
 const x=rem(s,l,ids[0]);a.equal(x.exceedsDebt,true);a.equal(x.remainingPaise,20000,'derived numbers are not silently rewritten');a.equal(P.availability(s,l,'ramesh').availablePaise,0);a.equal(P.create(s,{customer:'ramesh',plannedPaise:1,dueDate:D(6)},l).code,'not_owed');
 const ok=led([credit('ramesh',20000)]);const m=mk(ok,[{customer:'ramesh',plannedPaise:20000,dueDate:D(5)}]);a.equal(rem(m.s,ok,m.ids[0]).exceedsDebt,false);});
test('property: random credits, payments, undos and reminder operations always keep the budget invariants and never touch the ledger',()=>{
 let seed=123456789;const rnd=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;};
 for(let run=0;run<300;run++){
  const l=L.createLedger();let s=P.emptyStore();const names=['a','b [x]'];names.forEach(n=>L.applyEntry(l,credit(n,10000*(1+rnd(5)))));
  for(let step=0;step<28;step++){
   const n=names[rnd(2)],op=rnd(8),before=JSON.stringify(l);
   if(op===0)L.applyEntry(l,credit(n,100*(1+rnd(300))));
   else if(op===1||op===2)L.applyEntry(l,pay(n,100*(1+rnd(300))));
   else if(op===3)L.undoLast(l);
   else{
    const al=P.allocate(s,l).byId,ids=Object.keys(al).filter(i=>al[i].customer===n);let r;
    if(op===4){const av=P.availability(s,l,n).availablePaise;if(av>0)r=P.create(s,{customer:n,plannedPaise:1+rnd(av),dueDate:D(1+rnd(9))},l);}
    else if(op===5&&ids.length){const id=ids[rnd(ids.length)];r=P.edit(s,id,{plannedPaise:1+rnd(40000),dueDate:D(1+rnd(9))},l);}
    else if(op===6&&ids.length)r=P.cancel(s,ids[rnd(ids.length)],l);
    else if(op===7&&ids.length)r=P.reopen(s,ids[rnd(ids.length)],l);
    if(r&&r.ok)s=r.store;
    a.equal(JSON.stringify(l),before,'reminder operations never change the ledger');}
   const A=P.allocate(s,l);a.equal(A.ok,true);
   for(const id of Object.keys(A.byId)){const x=A.byId[id];a.ok(x.consumedPaise>=0&&x.consumedPaise<=x.plannedPaise,'consumed within plan');a.ok(x.remainingPaise>=0&&x.consumedPaise+x.remainingPaise<=x.plannedPaise+(x.status==='cancelled'?x.plannedPaise:0));if(x.status==='active')a.equal(x.consumedPaise+x.remainingPaise,x.plannedPaise);}
   for(const t of A.trace)a.ok(t.allocatedPaise<=t.paise,'no payment allocated twice');
   for(const c of names){const paid=l.history.filter(e=>e.customer===c&&e.type==='repayment'&&!e.undone).reduce((q,e)=>q+e.paise,0),got=A.trace.filter(t=>t.customer===c).reduce((q,t)=>q+t.allocatedPaise,0),mine=Object.values(A.byId).filter(x=>x.customer===c).reduce((q,x)=>q+x.consumedPaise,0);a.ok(got<=paid);a.equal(mine,got,'per-reminder consumption equals per-payment allocation');}
   a.deepEqual(P.allocate(s,l),A,'deterministic');}}});
