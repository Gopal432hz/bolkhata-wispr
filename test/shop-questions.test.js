const test=require('node:test'),a=require('node:assert/strict'),S=require('../public/shop.js'),L=require('../public/ledger.js');
function fx(){const l=L.createLedger();[['Ramesh Kumar',50000,'credit','chai'],['Ramesh Kumar',20000,'repayment',''],['Ramesh Kumar',10000,'credit',''],['Sita',3000,'credit',''],['Sita',3000,'repayment',''],['Gita',1000,'credit',''],['Gita',2500,'repayment',''],['Ramesh Sharma',7000,'credit',''],['रमेश',900,'credit',''],['रमेश',300,'repayment','']].forEach(([c,p,t,n])=>a.equal(L.applyEntry(l,{customer:c,paise:p,type:t,note:n}).ok,true));return l;}
const st={items:[{item:'rice',done:false},{item:'oil',done:true}],requests:[{brand:'ABC',count:2}]};
const hi='hi-IN',en='en-IN';
test('balance variants in Hinglish, English and Devanagari',()=>{const l=fx();
 for(const q of ['Ramesh Kumar se kitna lena hai','Ramesh Kumar ke kitne paise baaki hain','what is Ramesh Kumar\'s balance','Ramesh Kumar ka pending kitna hai','Ramesh Kumar bhai ka baaki']){const r=S.ask(q,l,st,en);a.equal(r.kind,'customer_balance',q);a.equal(r.balancePaise,40000,q);}
 let r=S.ask('रमेश से कितना लेना है',l,st,hi);a.equal(r.kind,'customer_balance');a.equal(r.balancePaise,600);a.match(r.answer,/आपको रमेश से 6 रुपये लेने हैं/);
 r=S.ask('रमेश जी का बाकी कितना है',l,st,hi);a.equal(r.customer,'रमेश');});
test('payments: ne diya, kab, se liya, with balance appended',()=>{const l=fx();
 let r=S.ask('Ramesh Kumar ne kitna diya',l,st,en);a.equal(r.kind,'customer_payments');a.equal(r.entries[0].paise,20000);
 r=S.ask('Ramesh Kumar ne kab paise diye',l,st,en);a.equal(r.kind,'customer_last_payment');
 r=S.ask('Ramesh Kumar se kitna liya',l,st,en);a.equal(r.kind,'customer_payments');
 r=S.ask('has Ramesh Kumar paid anything',l,st,en);a.equal(r.kind,'customer_payments');
 r=S.ask('Ramesh Kumar ne kitna diya aur kitna baaki',l,st,en);a.equal(r.kind,'customer_payments');a.match(r.answer,/200 rupees/);a.match(r.answer,/collect 400 rupees from Ramesh Kumar/);
 r=S.ask('रमेश ने कितना दिया',l,st,hi);a.equal(r.kind,'customer_payments');a.equal(r.entries[0].paise,300);});
test('debits: udhaar liya is debit not payment; udhaar plus payment gives history; udhaar plus baaki adds balance',()=>{const l=fx();
 let r=S.ask('Ramesh Kumar ne udhaar liya',l,st,en);a.equal(r.kind,'customer_debits');a.ok(r.entries.every(e=>e.type==='credit'));
 r=S.ask('Ramesh Kumar ne kitna liya',l,st,en);a.equal(r.kind,'customer_debits');
 r=S.ask('Ramesh Kumar ke udhaar aur payment',l,st,en);a.equal(r.kind,'customer_history');a.ok(r.entries.some(e=>e.type==='credit')&&r.entries.some(e=>e.type==='repayment'));
 r=S.ask('Ramesh Kumar ko kitna udhaar diya aur baaki',l,st,en);a.equal(r.kind,'customer_debits');a.match(r.answer,/total 600 rupees/);a.match(r.answer,/collect 400 rupees from Ramesh Kumar/);});
test('history variants: full hisaab and last transaction',()=>{const l=fx();
 let r=S.ask('Ramesh Kumar ka poora hisaab',l,st,en);a.equal(r.kind,'customer_history');a.equal(r.entries.length,3);
 r=S.ask('Ramesh Kumar ka last transaction',l,st,en);a.equal(r.kind,'customer_history');a.equal(r.entries.length,1);a.equal(r.entries[0].paise,10000);
 r=S.ask('Ramesh Kumar ka hisaab',l,st,en);a.equal(r.kind,'customer_balance');});
test('pending stock and dues wording, shop-wide outputs unchanged',()=>{const l=fx();
 a.equal(S.ask('pending stock',l,st,en).answer,'rice');a.equal(S.ask('kya khatam hua',l,st,en).kind,'restock');a.equal(S.ask('कौनसा सामान मंगाना है',l,st,hi).kind,'restock');a.equal(S.ask('pending items',l,st,en).answer,'rice');
 a.equal(S.ask('total dues',l,st,en).kind,'all_dues');a.equal(S.ask('who owes me money',l,st,en).kind,'all_dues');
 a.equal(S.query('Kis kis ka baaki hai?',{customers:{A:45000,B:0,C:-100}},{},en),'You need to collect 450 rupees from A. You need to return 1 rupee to C.');});
test('date/period questions are never answered from whole history',()=>{const l=fx();
 for(const q of ['Sita ka aaj ka baaki','Ramesh Kumar ka baaki kal','Ramesh Kumar last month payment','Ramesh Kumar this week udhaar','Ramesh Kumar ne is mahine kitna diya','Ramesh Kumar 2026-11-01 ko kitna diya','Ramesh Kumar ne 5/11 ko paise diye','Ramesh Kumar ka 15 march ka hisaab','Ramesh Kumar 3 nov payment','Ramesh Kumar ka may me baaki','Ramesh Kumar ke pichle hafte ke payment','Ramesh Kumar ka somvar ka baaki','aaj kya khatam hua','today summary','aaj ka brand','yesterday who owes','march me kitna baaki']){
  const r=S.ask(q,l,st,en);a.equal(r.kind,'unsupported',q);a.equal(r.ok,false,q);a.equal(r.period,true,q);a.deepEqual(r.entries,[],q);a.doesNotMatch(r.answer,/\d+\.\d\d rupees/,q);a.match(S.query(q,l,st,en),/period/,q);}
 const h=S.ask('रमेश का इस महीने का बाकी',l,st,hi);a.equal(h.kind,'unsupported');a.match(h.answer,/अवधि/);a.equal(S.ask('Ramesh Kumar आज का बाकी',l,st,hi).period,true);
 a.equal(S.ask('Mohan ka baaki',l,st,en).kind,'customer_not_found');});
test('period words inside a saved customer name do not block and non-period questions still answer',()=>{const l=L.createLedger();L.applyEntry(l,{customer:'Kal Singh',paise:500,type:'credit'});const r=S.ask('Kal Singh ka baaki',l,st,en);a.equal(r.kind,'customer_balance');a.equal(r.balancePaise,500);
 a.equal(S.ask('Kal Singh ka baaki last month',l,st,en).period,true);
 a.equal(S.ask('Ramesh Kumar paid 500.25 rupees?',fx(),st,en).kind,'customer_payments');});
test('sales, items and profit are explained as unsupported, never invented',()=>{const l=fx();
 for(const q of ['Ramesh Kumar ne kya kharida baaki','Ramesh Kumar profit baaki','Ramesh Kumar ke sales payment']){const r=S.ask(q,l,st,en);a.equal(r.kind,'unsupported',q);a.equal(r.ok,false);a.match(r.answer,/not recorded/);a.doesNotMatch(r.answer,/\d+\.\d\d/);}
 a.equal(S.query('How much profit?',l,st,en),null);a.equal(S.query('Ramesh Kumar ne kya kharida',l,st,en),null);a.equal(S.ask('Ramesh Kumar ne kya kharida',l,st,en).kind,'unsupported');});
test('two customers in one question ask for one at a time',()=>{const l=fx();
 for(const q of ['Ramesh Kumar aur Sita ka baaki','Sita and Gita ka baaki','Ramesh aur Sita ka baaki']){const r=S.ask(q,l,st,en);a.equal(r.kind,'clarification',q);a.equal(r.needsClarification,true);a.match(r.answer,/one customer at a time/);a.doesNotMatch(r.answer,/\d+\.\d\d/);}
 a.deepEqual(S.ask('Sita aur Gita ka baaki',l,st,en).candidates,['Gita','Sita']);
 const r=S.ask('Ramesh baaki',l,st,en);a.deepEqual(r.candidates,['Ramesh Kumar','Ramesh Sharma']);});
test('owner sibling ambiguity still holds with new vocabulary',()=>{const l={customers:{ramesh:10000,'ramesh [street 2]':20000},history:[]};const e={items:[],requests:[]};
 for(const q of ['Ramesh se kitna lena hai','Ramesh ka poora hisaab','Ramesh ne kitna diya']){const r=S.ask(q,l,e,en);a.equal(r.kind,'clarification',q);a.equal(r.candidates.length,2);}
 a.equal(S.ask('Ramesh street 2 se kitna lena hai',l,e,en).customer,'ramesh [street 2]');});
test('Hindi and Roman names never linked; hint explains',()=>{const l=fx();
 let r=S.ask('रमेश कुमार का बाकी',l,st,hi);a.equal(r.kind,'clarification');a.deepEqual(r.candidates,['रमेश']);a.equal(S.ask('रमेश का बाकी',l,st,hi).customer,'रमेश');
 const romOnly={customers:{Ramesh:100},history:[]};r=S.ask('रमेश ka baaki',romOnly,st,en);a.equal(r.kind,'customer_not_found');a.match(r.answer,/never linked/);
 r=S.ask('रमेश का बाकी',romOnly,st,hi);a.match(r.answer,/रोमन नाम अपने आप नहीं जोड़े/);
 r=S.ask('Mohan baaki',l,st,en);a.doesNotMatch(r.answer,/never linked/);});
test('negative, unknown and empty cases; no mutation',()=>{const l=fx(),snap=JSON.stringify(l);
 for(const q of ['','   ','baaki','Ramesh','what is the weather','Ramesh Kumar kaisa hai','profit']){const r=S.ask(q,l,st,en);a.equal(typeof r.answer,'string');a.equal(r.kind==='unsupported'||r.ok===false||r.kind==='all_dues',true,q);}
 a.equal(S.ask('Zzz ka baaki',l,st,en).kind,'customer_not_found');a.equal(S.ask('Ramesh Kumar ka baaki',null,null,en).kind,'customer_not_found');a.equal(S.query('weather',l,st,en),null);
 a.equal(JSON.stringify(l),snap);});

test('short base name clarifies with all saved keys; exact full keys resolve (F4)',()=>{const e={items:[],requests:[]};
 const l={customers:{ramesh:10000,'ramesh kumar':20000,'ramesh [street 2]':30000,sunita:500,'sunita [school]':700},history:[]};
 let r=S.ask('how much does ramesh owe',l,e,en);a.equal(r.kind,'clarification');a.equal(r.ok,false);a.equal(r.needsClarification,true);a.deepEqual(r.candidates,['ramesh','ramesh [street 2]','ramesh kumar']);a.doesNotMatch(r.answer,/\d+\.\d\d/);
 r=S.ask('Sunita ka baaki',l,e,en);a.equal(r.kind,'clarification');a.deepEqual(r.candidates,['sunita','sunita [school]']);
 for(const [k,p] of [['ramesh kumar',20000],['ramesh [street 2]',30000],['ramesh',10000],['sunita [school]',700],['sunita',500]]){const q='how much does '+k+' owe';const x=S.ask(q,{customers:{[k]:p},history:[]},e,en);a.equal(x.customer,k);}
 for(const c of r.candidates){const x=S.ask('how much does '+c+' owe',l,e,en);if(c==='sunita'){a.equal(x.kind,'clarification');continue;}a.equal(x.customer,c);}
 for(const c of ['ramesh kumar','ramesh [street 2]']){const x=S.ask('how much does '+c+' owe',l,e,en);a.equal(x.customer,c);a.equal(x.balancePaise,l.customers[c]);}
 a.equal(S.ask('ramesh street 2 baaki',l,e,en).customer,'ramesh [street 2]');
 const k={customers:{'ramesh kumar':2,'ramesh sharma':3},history:[]};a.equal(S.ask('ramesh baaki',k,e,en).kind,'clarification');});
test('shop-wide total dues wording (F9)',()=>{const l={customers:{A:45000,B:0,C:-100,D:500},history:[]};
 for(const q of ['how much total is due','total udhaar kitna hai','sabka baaki','total baaki kitna hai','कुल उधार कितना है']){const r=S.ask(q,l,{items:[],requests:[]},/[\u0900-\u097f]/.test(q)?hi:en);a.equal(r.kind,'all_dues',q);a.doesNotMatch(r.answer,/C:/);a.match(r.answer,/450 (?:rupees|रुपये)/);}
 a.match(S.query('how much total is due',l,{items:[],requests:[]},en),/In total you need to collect 455 rupees from customers/);a.doesNotMatch(S.query('sabka baaki',l,{items:[],requests:[]},en),/Total due/);});

test('opts.customer resolves a picked clarification candidate exactly',()=>{const e={items:[],requests:[]};
 const l={customers:{ramesh:10000,'ramesh kumar':20000,'ramesh [street 2]':30000},history:[]};
 const c=S.ask('how much does ramesh owe',l,e,en);a.equal(c.kind,'clarification');
 for(const k of c.candidates){const r=S.ask('how much does ramesh owe',l,e,en,{customer:k});a.equal(r.kind,'customer_balance');a.equal(r.customer,k);a.equal(r.balancePaise,l.customers[k]);}
 a.equal(S.ask('ramesh ka baaki',l,e,hi,{customer:'ramesh'}).customer,'ramesh');a.match(S.ask('ramesh ka baaki',l,e,hi,{customer:'ramesh'}).answer,/आपको रमेश से 100 रुपये लेने हैं/);
 a.match(S.query('how much does ramesh owe',l,e,en,{customer:'ramesh [street 2]'}),/collect 300 rupees from ramesh \[street 2\]/);
 a.equal(S.ask('',l,e,en,{customer:'ramesh'}).kind,'customer_balance');a.equal(S.ask('xyz',l,e,en,{customer:'ramesh kumar'}).balancePaise,20000);});
test('opts.customer: intents, period and unsupported rules still apply',()=>{const m=L.createLedger();L.applyEntry(m,{customer:'ramesh',paise:500,type:'credit'});L.applyEntry(m,{customer:'ramesh',paise:200,type:'repayment'});L.applyEntry(m,{customer:'ramesh kumar',paise:900,type:'credit'});const e={items:[],requests:[]};
 a.equal(S.ask('ramesh ne kitna diya',m,e,en,{customer:'ramesh'}).entries[0].paise,200);a.equal(S.ask('ramesh ne kitna diya',m,e,en,{customer:'ramesh kumar'}).kind,'customer_payments');a.equal(S.ask('udhaar',m,e,en,{customer:'ramesh'}).entries.length,1);a.equal(S.ask('history',m,e,en,{customer:'ramesh'}).kind,'customer_history');
 a.equal(S.ask('aaj ka baaki',m,e,en,{customer:'ramesh'}).period,true);a.equal(S.ask('profit',m,e,en,{customer:'ramesh'}).kind,'unsupported');});
test('opts.customer never fuzzy-matches, links scripts or reaches prototype keys',()=>{const l={customers:{ramesh:100,'रमेश':200},history:[]};const e={items:[],requests:[]};
 for(const k of ['Ramesh','ramesh ','rames','ramesh kumar','__proto__','constructor','toString','hasOwnProperty','',null===0,5,{},['ramesh']]){const r=S.ask('baaki',l,e,en,{customer:k});a.equal(r.kind,'customer_not_found',String(k));a.equal(r.ok,false);}
 a.equal(S.ask('baaki',l,e,hi,{customer:'रमेश'}).balancePaise,200);a.equal(S.ask('बाकी',l,e,hi,{customer:'ramesh'}).balancePaise,100);
 a.equal(S.ask('baaki',l,e,en,{customer:'रमेश '}).kind,'customer_not_found');
 a.equal(S.ask('baaki',{customers:{}},e,en,{customer:'ramesh'}).kind,'customer_not_found');
 const sn=JSON.stringify(l);S.ask('x',l,e,en,{customer:'ramesh'});a.equal(JSON.stringify(l),sn);
 a.equal(S.ask('Ramesh ka baaki',l,e,en,{}).customer,'ramesh');a.equal(S.ask('Ramesh ka baaki',l,e,en,null).customer,'ramesh');});
