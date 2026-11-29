const test=require('node:test'),a=require('node:assert/strict'),S=require('../public/shop.js'),L=require('../public/ledger.js');
const en='en-IN',E={items:[],requests:[]};
const led=c=>({customers:c,history:[]});
const ask=(q,l,o)=>S.ask(q,l,E,en,o);
function mk(es){const l=L.createLedger();for(const e of es)a.equal(L.applyEntry(l,{customer:e[0],type:e[1],paise:e[2]}).ok,true);return l;}

test('D1 numbers in a saved name are identity: a different or extra number never matches',()=>{
 const l=led({'shop 12':100,'flat 101':200,ramesh:300});
 for(const q of ['shop 13 ka baaki','shop 1 ka baaki','flat 102 baaki','flat 10 baaki','shop 120 ka baaki','shop 13 payments','how much does shop 13 owe','शॉप 13 baaki']){const r=ask(q,l);a.equal(r.ok,false,q);a.equal(r.customer,undefined,q);a.ok(['customer_not_found','clarification'].includes(r.kind),q);a.doesNotMatch(r.answer,/\d+\.\d\d/,q);}
 a.match(ask('shop 13 ka baaki',l).answer,/shop 13/);
 a.equal(ask('shop 12 ka baaki',l).customer,'shop 12');a.equal(ask('flat 101 payments',l).customer,'flat 101');a.equal(ask('shop ka baaki',l).customer,'shop 12');
 a.equal(ask('baaki',l,{customer:'shop 12'}).balancePaise,100);
 const two=led({'shop 12':1,'shop 13':2});a.equal(ask('shop 13 ka baaki',two).customer,'shop 13');a.equal(ask('shop 14 ka baaki',two).kind,'customer_not_found');a.equal(ask('shop ka baaki',two).kind,'clarification');
 const base=led({shop:5});const r=ask('shop 1 ka baaki',base);a.equal(r.ok,false);a.equal(r.customer,undefined);});
test('D1 digit forms of the same number match; amounts, counts and periods keep working',()=>{
 const l=led({'shop 12':100,ramesh:300});
 a.equal(ask('shop १२ ka baaki',l).customer,'shop 12');a.equal(ask('shop ١٢ baaki',l).customer,'shop 12');a.equal(ask('baaki',led({'शॉप १२':9}),{customer:'शॉप १२'}).balancePaise,9);a.equal(ask('शॉप 12 ka baaki',led({'शॉप १२':9})).customer,'शॉप १२');
 for(const q of ['ramesh ne 500 rupees diye?','ramesh paid 500.25 rupees?','did ramesh pay 500','kya ramesh ne 500 rs diye','ramesh ka baaki 15 march ka']){const r=ask(q,l);a.ok(r.kind==='customer_payments'||r.period===true,q+' '+r.kind);}
 a.equal(ask('ramesh baaki 2025',l).period,true);a.equal(ask('ramesh baaki on 15',l).period,true);a.equal(ask('ramesh 15th baaki',l).period,true);
 const r=ask('last 5 payments of ramesh',l);a.equal(r.kind,'customer_payments');a.equal(ask('ramesh last 5 payments',l).kind,'customer_payments');});
test('D3 pichle/last time/us time/recent/latest are period words unless a payment/credit/history noun is asked',()=>{
 const l=mk([['ramesh','credit',300],['ramesh','repayment',50]]);
 for(const q of ['ramesh baaki pichle','ramesh baaki pichla','ramesh baaki pichli','ramesh baaki pichhle','ramesh baaki pichhla','ramesh pichli baar baaki','ramesh baaki last time','ramesh baaki us time','ramesh baaki recent','ramesh baaki latest','ramesh baaki पिछले']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.equal(r.period,true,q);a.equal(r.ok,false);a.doesNotMatch(r.answer,/\d+\.\d\d/);}
 for(const q of ['ramesh last payment','ramesh pichla payment','recent payments ramesh','latest entries ramesh','ramesh ka last time payment kab']){const r=ask(q,l);a.equal(r.ok,true,q);}
 a.equal(ask('ramesh last payment',l).kind,'customer_last_payment');a.equal(ask('ramesh pichla payment',l).kind,'customer_last_payment');
 a.equal(ask('ramesh baaki',l).kind,'customer_balance');});
test('D4 last payment kab (aaya) answers the single last payment',()=>{const l=mk([['ramesh','credit',300],['ramesh','repayment',100],['ramesh','repayment',50]]);
 for(const q of ['ramesh ka last payment kab','ramesh ka last payment kab aaya','ramesh ka aakhri payment kab aaya','when was ramesh last payment','ramesh ne kab diya']){const r=ask(q,l);a.equal(r.kind,'customer_last_payment',q);a.equal(r.entries.length,1);a.equal(r.entries[0].paise,50);}});
test('false refusals: common fillers next to a single saved name still answer',()=>{const l=led({ramesh:300});
 for(const q of ['ramesh ka baaki kitna ho gaya','ramesh plz baaki','please ramesh baaki','ramesh dikhao na baaki','ramesh baaki bataiye','ramesh kitna aaya baaki','ramesh kitna chadha baaki','ramesh kitna rehta hai baaki','ramesh kitna rahta hai baaki','ramesh ke naam par baaki','ramesh ke naam ka baaki','ramesh ke account me baaki','ramesh ke khate me baaki','ramesh ke khate ka baaki','ramesh ke paas baaki','ramesh ke upar kitna baaki','ramesh ke dene baaki','ramesh ka jo baaki','ramesh saheb ka baaki','ramesh sahab ka baaki','ramesh mam ka baaki','ramesh madam ka baaki','ramesh didi ka baaki','ramesh ji ka baaki','ramesh bhai ka baaki','ramesh uncle ka baaki','ramesh aunty ka baaki','ramesh sir ka baaki','how much does ramesh owe on the whole','how much does ramesh owe overall','how much does ramesh owe in total','how much does ramesh owe on the account','रमेश के खाते में बाकी','ramesh ka jo bacha hai']){const r=ask(q,led({ramesh:300,'रमेश':300}));a.equal(r.customer,q.includes('रमेश')?'रमेश':'ramesh',q);a.equal(r.kind,'customer_balance',q);}
 a.equal(ask('what was debited to ramesh on the account',l).kind,'customer_debits');
 a.equal(ask('ramesh ka aakhri payment kab aaya',mk([['ramesh','credit',300],['ramesh','repayment',50]])).kind,'customer_last_payment');});
test('fillers do not weaken the wrong-person guards',()=>{const g=led({'priya sharma':1,'ramesh kumar':2,'sunita verma':3,mohan:4,'mohan lal':5,ramesh:6});
 for(const q of ['amit sharma ka baaki','amit sharma saheb ka baaki','amit kumar plz baaki','mohan verma owe','suresh [street 2] baaki','ramesh verma ka baaki','ramesh xyz baaki','ramesh kitna xyz baaki']){const r=ask(q,g);a.notEqual(r.ok,true,q);a.equal(r.customer,undefined);}
 for(const q of ['sharma ji ka baaki','kumar saheb baaki']){const r=ask(q,g);a.equal(r.kind,'clarification',q);a.equal(r.candidates.length,1);}
 a.equal(ask('priya ka baaki',g).customer,'priya sharma');a.equal(ask('priya plz ka baaki',g).customer,'priya sharma');
 a.deepEqual(ask('mohan ka baaki',g).candidates,['mohan','mohan lal']);a.equal(ask('ramesh xyz baaki',led({ramesh:1})).kind,'clarification');
 for(const c of ask('ramesh ka baaki',g).candidates){const r=ask('ramesh ka baaki',g,{customer:c});a.equal(r.customer,c);}});
test('shop-wide dues phrasings answer all_dues, never an invented customer name',()=>{
 const l=mk([['ramesh','credit',300],['x','credit',20],['x','repayment',70]]);
 for(const q of ['kul baaki','list of dues','सबका बाकी','sabka baaki','kitna paisa baaki hai market me','total baaki','sab ka hisab','dues list','kis kis ka baaki','kul udhaar','सब का हिसाब','who owes']){const r=ask(q,l);a.equal(r.kind,'all_dues',q);a.equal(r.duesOnly,true);a.deepEqual(r.shopOwes,[{customer:'x',paise:50}]);a.match(r.answer,/collect 3 rupees from ramesh/);a.equal(typeof S.query(q,l,E,en),'string');}
 a.equal(ask('who owes',led({A:45000,B:0,C:-100})).answer,'You need to collect 450 rupees from A. You need to return 1 rupee to C.');
 const named=mk([['ramesh','credit',300],['Kul','credit',5],['Sab','credit',6],['Market','credit',7],['List','credit',8]]);
 for(const q of ['kul baaki','sab ka hisab','list of dues','kitna paisa baaki hai market me']){const r=ask(q,named);a.equal(r.kind,'all_dues',q);a.deepEqual(r.candidates,[]);}
 for(const k of ['Kul','Sab','Market','List']){const r=ask('baaki',named,{customer:k});a.equal(r.customer,k);}
 a.equal(ask('xyz baaki',l).kind,'customer_not_found');});
test('clarification candidates still round-trip through opts.customer',()=>{
 const l=led({ramesh:1,'ramesh kumar':2,'ramesh [street 2]':3,'shop 12':4,'shop 13':5,'priya sharma':6,'sunita devi':7,'sunita verma':8});
 for(const q of ['ramesh ka baaki','shop ka baaki','sunita ka baaki','ramesh history','ramesh payments','kumar baaki','street 2 baaki','sharma ji ka baaki','ramesh plz baaki']){const r=ask(q,l);if(r.kind!=='clarification')continue;a.ok(r.candidates.length>=1);for(const c of r.candidates){const x=ask(q,l,{customer:c});a.equal(x.ok,true,q+' '+c);a.equal(x.customer,c);}}});
