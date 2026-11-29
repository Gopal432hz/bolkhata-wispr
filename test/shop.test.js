const test=require('node:test'),a=require('node:assert/strict'),S=require('../public/shop.js');
test('real calendar dates only',()=>{a.equal(S.validDate('2026-02-29'),false);a.equal(S.validDate('2028-02-29'),true);a.equal(S.validDate('tomorrow'),false);});
test('owner reminder needs explicit date and words',()=>{const r=[];a.equal(S.addReminder(r,{text:'Restock',date:'2026-11-29'}).ok,true);a.equal(S.addReminder(r,{text:'',date:'2026-11-29'}).ok,false);a.equal(r.length,1);a.equal(S.reminderLabel(r[0],'2026-11-30'),'overdue');});
test('dues query excludes paid and advance customers',()=>{const v=S.query('Kis kis ka baaki hai?',{customers:{A:45000,B:0,C:-100}},{},'en-IN');a.match(v,/You need to collect 450 rupees from A/);a.doesNotMatch(v,/B:|C:/);});
test('top brand query selects actual max',()=>a.match(S.query('Kaunsa brand sabse zyada maanga gaya?',{}, {requests:[{brand:'A',count:1},{brand:'B',count:3}]},'hi-IN'),/^B: 3/));
test('unknown question no guessed answer',()=>a.equal(S.query('How much profit?',{},{}),null));
test('order draft requires supplier and explicit quantity',()=>{a.equal(S.orderDraft('Seller',[{item:'rice'}]).ok,false);a.equal(S.orderDraft('',[{item:'rice',quantity:'2 bags'}]).ok,false);const r=S.orderDraft('Seller',[{item:'rice',brand:'ABC',pack:'5kg',quantity:'2 bags'}]);a.equal(r.ok,true);a.match(r.text,/rice \/ ABC \/ 5kg: 2 bags/);a.match(r.text,/confirm total/);});
test('ledger promised date rejects impossible dates without writing',()=>{const L=require('../public/ledger.js'),l=L.createLedger();a.equal(L.applyEntry(l,{customer:'a',paise:100,type:'credit',dueDate:'2026-02-29'}).ok,false);a.equal(l.seq,0);a.equal(L.applyEntry(l,{customer:'a',paise:100,type:'credit',dueDate:'2026-12-01'}).ok,true);a.equal(l.history[0].dueDate,'2026-12-01');});

test("shop summary uses current balances and only pending restock",()=>{const r=S.query("shop summary",{customers:{A:45000,B:-2000}},{items:[{done:false},{done:true}],requests:[{brand:"ABC",count:5}]},"en-IN");a.match(r,/You need to collect 450 rupees in total from 1 customer/);a.match(r,/1 items need restocking/);});

test('fictional supplier delivery-area filter preserves provenance and catalog matches',()=>{a.equal(S.supplierMatches('',[{item:'rice'}],[]).length,0);const rows=S.supplierMatches('Demo Market North',[{item:'rice',done:false},{item:'biscuits',done:true}],[{brand:'ABC',count:2}]);a.equal(rows.length,2);a.ok(rows.every(r=>r.area==='Demo Market North'));a.ok(!rows.some(r=>/South/.test(r.name)));a.equal(S.supplierMatches('Real Bengaluru',[{item:'rice'}],[]).length,0);a.equal(S.supplierMatches('Demo Market South',[{item:'unknown'}],[]).length,0);});

// ---- grounded customer questions (synthetic fixtures) ----
const L=require('../public/ledger.js');
function fx(){const l=L.createLedger();[['Ramesh Kumar',50000,'credit','chai'],['Ramesh Kumar',20000,'repayment',''],['Ramesh Kumar',10000,'credit',''],['Sita',3000,'credit',''],['Sita',3000,'repayment',''],['Gita',1000,'credit',''],['Gita',2500,'repayment',''],['Ramesh Sharma',7000,'credit',''],['रमेश',900,'credit','']].forEach(([c,p,t,n])=>a.equal(L.applyEntry(l,{customer:c,paise:p,type:t,note:n}).ok,true));return l;}
const st={items:[{item:'rice',done:false}],requests:[{brand:'ABC',count:2}]};
test('customer balance: owes, settled, shop owes',()=>{const l=fx();
 let r=S.ask('how much does Ramesh Kumar owe',l,st,'en-IN');a.equal(r.kind,'customer_balance');a.equal(r.state,'owes');a.equal(r.balancePaise,40000);a.match(r.answer,/collect 400 rupees from Ramesh Kumar/);
 r=S.ask('Sita ka kitna baaki hai',l,st,'en-IN');a.equal(r.state,'settled');a.match(r.answer,/account is settled/);
 r=S.ask('Gita ka kitna baaki hai',l,st,'en-IN');a.equal(r.state,'shop_owes');a.equal(r.balancePaise,-1500);a.match(r.answer,/return 15 rupees to Gita/);
 a.match(S.query('Gita ka baaki',l,st,'hi-IN'),/15 रुपये वापस देने/);});
test('debits vs receipts vs last payment use only that customer entries',()=>{const l=fx();
 let r=S.ask('what was debited to Ramesh Kumar',l,st,'en-IN');a.equal(r.kind,'customer_debits');a.ok(r.entries.every(e=>e.type==='credit'));a.equal(r.entries.length,2);a.match(r.answer,/total 600 rupees/);a.doesNotMatch(r.answer,/70 rupees|30 rupees/);
 r=S.ask('Ramesh Kumar ko kya kya udhaar diya',l,st,'en-IN');a.equal(r.kind,'customer_debits');
 r=S.ask('last payment from Ramesh Kumar',l,st,'en-IN');a.equal(r.kind,'customer_last_payment');a.equal(r.entries.length,1);a.equal(r.entries[0].paise,20000);a.match(r.answer,/200 rupees/);
 r=S.ask('last payment from Gita',l,st,'en-IN');a.match(r.answer,/25 rupees/);
 r=S.ask('Ramesh Sharma ka payment',l,st,'en-IN');a.match(r.answer,/No payments recorded/);});
test('same-name ambiguity asks clarification, no numbers',()=>{const l=fx();const r=S.ask('Ramesh ka kitna baaki hai',l,st,'en-IN');a.equal(r.needsClarification,true);a.equal(r.ok,false);a.deepEqual(r.candidates,['Ramesh Kumar','Ramesh Sharma']);a.doesNotMatch(r.answer,/\d{2}\.\d{2}/);a.match(S.query('Ramesh ka kitna baaki hai',l,st,'en-IN'),/full name/);});
test('unknown customer and unsupported question',()=>{const l=fx();let r=S.ask('how much does Mohan owe',l,st,'en-IN');a.equal(r.kind,'customer_not_found');a.match(r.answer,/No saved customer named "mohan"/);
 r=S.ask('what is the weather',l,st,'en-IN');a.equal(r.kind,'unsupported');a.match(r.answer,/Ask about one customer/);a.equal(S.query('what is the weather',l,st,'en-IN'),null);});
test('Devanagari input and Hindi output',()=>{const l=fx();const r=S.ask('रमेश का कितना बाकी है',l,st,'hi-IN');a.equal(r.customer,'रमेश');a.equal(r.balancePaise,900);a.match(r.answer,/आपको रमेश से 9 रुपये लेने हैं/);a.equal(S.ask('रमेश को क्या क्या उधार दिया',l,st,'hi-IN').kind,'customer_debits');});
test('questions never mutate ledger and shop-wide outputs unchanged',()=>{const l=fx(),snap=JSON.stringify(l);['Ramesh ka baaki','Gita ka last payment','Mohan baaki','junk','shop summary'].forEach(q=>S.ask(q,l,st,'en-IN'));a.equal(JSON.stringify(l),snap);
 const v=S.query('Kis kis ka baaki hai?',{customers:{A:45000,B:0,C:-100}},{},'en-IN');a.equal(v,'You need to collect 450 rupees from A. You need to return 1 rupee to C.');
 a.equal(S.ask('shop summary',{customers:{A:100},history:[]},{items:[],requests:[]},'en-IN').kind,'summary');a.equal(S.ask('pending restock',l,st,'en-IN').answer,'rice');a.equal(S.ask('top brand',l,st,'en-IN').kind,'brand');});
test('undone entries are excluded from answers',()=>{const l=L.createLedger();L.applyEntry(l,{customer:'Ravi',paise:500,type:'credit'});L.applyEntry(l,{customer:'Ravi',paise:900,type:'credit'});L.undoLast(l,'Ravi');const r=S.ask('Ravi ko kya udhaar diya',l,st,'en-IN');a.equal(r.entries.length,1);a.equal(r.undoneExcluded,1);a.equal(r.consistent,true);a.match(r.answer,/total 5 rupees/);});

test('base customer name with a labelled sibling asks rather than silently picking exact base',()=>{const l={customers:{ramesh:10000,'ramesh [street 2]':20000},history:[]};const r=S.ask('How much does Ramesh owe?',l,{items:[],requests:[]},'en-IN');a.equal(r.kind,'clarification');a.equal(r.ok,false);a.equal(r.candidates.length,2);const exact=S.ask('How much does Ramesh street 2 owe?',l,{items:[],requests:[]},'en-IN');a.equal(exact.customer,'ramesh [street 2]');a.equal(exact.balancePaise,20000);});
