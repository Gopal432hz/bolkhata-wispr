const test=require('node:test'),a=require('node:assert/strict'),S=require('../public/shop.js'),L=require('../public/ledger.js');
const en='en-IN',hi='hi-IN',E={items:[],requests:[]};
const led=c=>({customers:c,history:[]});
const ask=(q,l,o,lang)=>S.ask(q,l,E,lang||en,o);
const digits=/\d+\.\d\d/;

test('#1 shared surname/label token never answers for another customer',()=>{
 const l=led({'priya sharma':100,'ramesh kumar':200,'sunita verma':300,'sunita devi':400});
 for(const q of ['amit sharma ka baaki','mohan sharma owe','amit kumar ka baaki kitna hai','mohan verma owe','amit devi baaki','amit sharma payments','last payment from amit sharma','amit sharma history','how much does amit kumar owe']){const r=ask(q,l);a.equal(r.kind,'customer_not_found',q);a.equal(r.ok,false);a.doesNotMatch(r.answer,digits,q);a.equal(r.customer,undefined);}
 for(const [q,c] of [['sharma ji ka baaki',['priya sharma']],['kumar baaki',['ramesh kumar']],['verma baaki',['sunita verma']],['devi payments',['sunita devi']]]){const r=ask(q,l);a.equal(r.kind,'clarification',q);a.equal(r.needsClarification,true);a.deepEqual(r.candidates,c);a.doesNotMatch(r.answer,digits);}
 a.deepEqual(ask('sunita baaki',l).candidates,['sunita devi','sunita verma']);
 a.equal(ask('priya sharma ka baaki',l).balancePaise,100);a.equal(ask('priya ka baaki',l).customer,'priya sharma');
 const x=ask('ramesh verma ka baaki',l);a.equal(x.kind,'customer_not_found');a.equal(x.customer,undefined);a.doesNotMatch(x.answer,digits);
 a.equal(ask('sita ka baaki',l).kind,'customer_not_found');});
test('#2 labelled siblings: foreign name or bare label never resolves to the labelled customer',()=>{
 const l=led({ramesh:100,'ramesh [street 2]':200});
 let r=ask('suresh [street 2] baaki',l);a.equal(r.kind,'customer_not_found');a.equal(r.customer,undefined);
 r=ask('suresh street 2 baaki',l);a.equal(r.kind,'customer_not_found');
 r=ask('street 2 baaki',l);a.equal(r.kind,'clarification');a.deepEqual(r.candidates,['ramesh [street 2]']);a.equal(r.customer,undefined);
 a.equal(ask('ramesh street 2 baaki',l).customer,'ramesh [street 2]');a.equal(ask('ramesh baaki',l).kind,'clarification');
 a.equal(ask('baaki',l,{customer:'ramesh [street 2]'}).balancePaise,200);});
test('#3 widened period guard',()=>{const l=led({ramesh:100});
 for(const q of ['ramesh baaki Diwali ke baad','ramesh baaki before Holi','ramesh baaki after Eid','ramesh baaki in 2025','ramesh baaki 2025','ramesh fortnight baaki','ramesh quarter baaki','ramesh weekend baaki','ramesh baaki Q3','ramesh parsoon baaki','ramesh kl baaki','ramesh yday baaki','ramesh tmrw baaki','ramesh 15th baaki','ramesh baaki on 15','ramesh 1st baaki','ramesh last night baaki','ramesh recently baaki','ramesh earlier baaki','ramesh lastweek baaki','ramesh hftw baaki','ramesh baaki Navratri se pehle','ramesh baaki since Monday','ramesh payments until Christmas','रमेश का बाकी दिवाली के बाद','ramesh ka payment रक्षाबंधन से पहले','who owes after Eid','shop summary 2025','pending stock Diwali ke baad']){
  const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.equal(r.period,true,q);a.equal(r.ok,false);a.doesNotMatch(r.answer,digits);}
 a.equal(ask('ramesh ne 2000 rupees diye?',l).kind,'customer_payments');
 a.equal(ask('baaki',l,{customer:'ramesh'}).kind,'customer_balance');a.equal(ask('baaki Diwali ke baad',l,{customer:'ramesh'}).period,true);
 a.equal(ask('amit sharma ka baaki Diwali ke baad',l).period,true);});
test('#4 customer literally named Kal: name consumed once',()=>{const l=led({kal:50,ramesh:100});
 let r=ask('Kal ka baaki',l);a.equal(r.customer,'kal');a.equal(r.balancePaise,50);
 for(const q of ['Kal ka baaki kal','kal baaki kal','Kal ka baaki last month','Kal ka baaki 2025']){r=ask(q,l);a.equal(r.period,true,q);}
 a.equal(ask('ramesh ka baaki kal',led({ramesh:100})).period,true);a.notEqual(ask('ramesh ka baaki kal',l).ok,true);});
test('#5-#8 customers named like stop/intent words never hijack shop-wide or normal questions',()=>{
 const names=['Stock','Me','Sab','Baaki','Hai','Kitna','Ji','Bhai','Owe','Last','Payment','Total','Pending','Owes'];const c={ramesh:500};names.forEach((n,i)=>c[n]=i+1);const l=led(c);const st={items:[{item:'rice',done:false}],requests:[{brand:'ABC',count:2}]};
 for(const q of ['who owes me','sab ka baaki','kis kis ka baaki','total due','total baaki kitna hai','who owes']){const r=S.ask(q,l,st,en);a.equal(r.kind,'all_dues',q);a.deepEqual(r.candidates,[]);}
 a.equal(S.ask('pending stock',l,st,en).answer,'rice');a.equal(S.ask('pending stock',l,st,en).kind,'restock');a.equal(S.ask('shop summary',l,st,en).kind,'summary');a.equal(S.ask('top brand',l,st,en).kind,'brand');
 for(const q of ['ramesh ka baaki','how much does ramesh owe me','last payment from ramesh ji','ramesh bhai ka total baaki','Ramesh ka payment kab aaya?']){const r=S.ask(q,l,st,en);a.equal(r.customer==='ramesh'||r.kind==='clarification'&&r.candidates.length===1&&r.candidates[0]==='ramesh',true,q);a.ok(!r.candidates.some(n=>names.includes(n)),q);}
 a.equal(S.ask('last payment from ramesh',l,st,en).kind,'customer_payments');
 for(const n of names){const r=S.ask('x',l,st,en,{customer:n});a.equal(r.kind,'customer_balance',n);a.equal(r.customer,n);}
 a.equal(S.ask('Stock ka baaki',l,st,en).kind,'all_dues');});
test('#9 symbol-only name or emoji never becomes all dues',()=>{const l=led({ramesh:500,'🙂':5});
 for(const q of ['🙂 baaki','how much does 🙂 owe','🙂 payments']){const r=ask(q,l);a.equal(r.kind,'customer_not_found',q);a.doesNotMatch(r.answer,/ramesh/);}
 a.equal(ask('baaki',l,{customer:'🙂'}).balancePaise,5);a.equal(ask('who owes',l).kind,'all_dues');});
test('#10 unsupported attributes: limit, interest, phone, address',()=>{const l=led({ramesh:500});
 for(const q of ['ramesh ka credit limit','ramesh ka credit limit kitna hai','ramesh interest baaki','ramesh phone baaki']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.equal(r.explained,true);a.doesNotMatch(r.answer,digits);}
 a.equal(S.query('ramesh ka credit limit',l,E,en).length>0,true);});
test('#11 statements and commands are refused; nothing recorded',()=>{const l=led({ramesh:500}),snap=JSON.stringify(l);
 for(const q of ['ramesh ko 500 udhaar do','ramesh ne 500 diye','add ramesh payment 500','ramesh baaki 500 kar do','ramesh ka baaki mita do','ramesh ka baaki hata do','delete ramesh udhaar','received 500 from ramesh','ramesh ne 500 rupaye jama kiye','record ramesh credit 200']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.equal(r.statement,true,q);a.match(r.answer,/Nothing was recorded or changed/);a.doesNotMatch(r.answer,digits);}
 a.match(ask('रमेश को 500 उधार दो',led({'रमेश':5}),null,hi).answer,/कुछ दर्ज या बदला नहीं गया/);
 for(const q of ['did ramesh pay 500?','kya ramesh ne 500 diye','how much did ramesh pay','ramesh ne kitna diya','ramesh ka baaki bata do']){a.notEqual(ask(q,l).statement,true,q);}
 a.equal(JSON.stringify(l),snap);
 a.equal(ask('ramesh street 2 ka baaki',led({'ramesh [street 2]':3})).customer,'ramesh [street 2]');});
test('#12 item questions are explained unsupported',()=>{const l=led({ramesh:500});
 for(const q of ['ramesh ne kaunsa saman liya','ramesh ka baaki kis item ka','ke baaki me kya kya','ramesh ne kya items liye']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.equal(r.explained,true,q);a.doesNotMatch(r.answer,digits);}
 a.equal(S.ask('pending items',l,{items:[{item:'rice',done:false}],requests:[]},en).answer,'rice');
 a.equal(ask('ramesh ko kya kya udhaar diya',l).kind,'customer_debits');});
test('#13 "do I owe" never answers "X owes"',()=>{const l=led({ramesh:500,amit:-300});
 for(const q of ['do i owe ramesh','how much do I owe ramesh','do we owe amit']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.doesNotMatch(r.answer,/owes \d/);a.doesNotMatch(r.answer,digits);}
 a.match(ask('amit ka baaki',l).answer,/return 3 rupees to amit/);a.match(ask('how much does ramesh owe me',l).answer,/collect 5 rupees from ramesh/);});
test('#14 ranking questions are unsupported, no invented name',()=>{const l=led({ramesh:500,sita:900});
 for(const q of ['sabse zyada baaki kiska','who has the highest baaki','biggest dues','सबसे ज्यादा बाकी किसका']){const r=ask(q,l);a.equal(r.kind,'unsupported',q);a.doesNotMatch(r.answer,/ramesh|sita/);}
 a.equal(S.ask('Kaunsa brand sabse zyada maanga gaya?',l,{items:[],requests:[{brand:'A',count:1},{brand:'B',count:3}]},hi).answer.slice(0,4),'B: 3');
 a.equal(ask('most recent payment from ramesh',l).kind,'customer_payments');});
test('#15 NFC/NFD forms of the same name match; Hindi and Roman never linked',()=>{
 const nfd='café devi',nfc='café devi';const l=led({[nfd]:100});
 a.equal(ask(nfc+' ka baaki',l).customer,nfd);a.equal(ask(nfd+' ka baaki',l).customer,nfd);
 const nf=ask('baaki',l,{customer:nfc});a.equal(nf.kind,'customer_not_found');a.match(nf.answer,/differently encoded/);
 const m=led({ramesh:5,'रमेश':7});a.equal(ask('रमेश ka baaki',m).customer,'रमेश');a.equal(ask('ramesh ka baaki',m).customer,'ramesh');
 a.equal(ask('रमेश ka baaki',led({ramesh:5})).kind,'customer_not_found');});
test('#16 opts.customer with text naming a different saved customer is refused',()=>{const l=led({ramesh:100,'ramesh kumar':200,suresh:300,sita:5});
 for(const [q,o] of [['suresh ka baaki','ramesh'],['suresh payment','ramesh kumar'],['ramesh kumar baaki','ramesh'],['sita ka baaki','ramesh kumar']]){const r=ask(q,l,{customer:o});a.equal(r.kind,'clarification',q);a.equal(r.ok,false);a.ok(r.candidates.includes(o));a.doesNotMatch(r.answer,digits);}
 a.equal(ask('ramesh baaki',l,{customer:'ramesh'}).balancePaise,100);a.equal(ask('ramesh baaki',l,{customer:'ramesh kumar'}).balancePaise,200);
 a.equal(ask('ramesh aur suresh baaki',l,{customer:'suresh'}).balancePaise,300);a.equal(ask('ramesh aur suresh baaki',l,{customer:'ramesh'}).balancePaise,100);a.equal(ask('ramesh kumar baaki',l,{customer:'ramesh kumar'}).balancePaise,200);});
test('#17 corrupt or partial data never throws and never displays bad numbers',()=>{
 const bads=[{customers:{ramesh:NaN},history:[]},{customers:{ramesh:Infinity},history:[]},{customers:{ramesh:'100'},history:[]},{customers:{ramesh:12.5},history:[]},{customers:{ramesh:null},history:[]},{customers:{ramesh:{}},history:[]},{customers:{ramesh:-Infinity},history:[]}];
 for(const l of bads){for(const q of ['ramesh baaki','ramesh history','ramesh payments','who owes','shop summary','total dues']){const r=S.ask(q,l,{},en);a.equal(r.ok,false,JSON.stringify(l)+q);a.equal(r.unreadable,true);a.doesNotMatch(r.answer,/NaN|Infinity|12\.5|undefined|\[object/);}}
 const weird=[[{history:[]},{}],[{customers:{ramesh:100},history:{}},{}],[{customers:{ramesh:100},history:[null,1,'x']},null],[null,undefined],[undefined,{items:null,requests:'x'}],[{customers:[]},{}],[{customers:'x'},{}],[{customers:{ramesh:100},history:[{customer:'ramesh',type:'credit',paise:NaN,seq:1}]},{}],[{customers:{ramesh:100},history:[{customer:'ramesh',type:'weird',paise:5,seq:1}]},{}],[{customers:{ramesh:100},history:[{customer:'ramesh',type:'credit',paise:12.5,seq:1}]},{}],[{customers:{ramesh:100},history:[{customer:'ramesh',type:'credit',paise:100,seq:'x',at:5,note:{}}]},{}]];
 for(const [l,st] of weird)for(const q of ['ramesh baaki','ramesh history','last payment from ramesh','ramesh udhaar','who owes','shop summary','pending stock','top brand','x']){let r;a.doesNotThrow(()=>{r=S.ask(q,l,st,en);},q);a.equal(typeof r.answer,'string');a.doesNotMatch(r.answer,/NaN|Infinity|undefined|\[object/,q);a.doesNotThrow(()=>S.query(q,l,st,hi));a.doesNotThrow(()=>S.ask(q,l,st,en,{customer:'ramesh'}));}
 a.equal(S.ask('ramesh baaki',{customers:{ramesh:100},history:[{customer:'ramesh',type:'credit',paise:12.5,seq:1}]},{},en).unreadable,true);
 a.equal(S.ask('ramesh baaki',{customers:{ramesh:100},history:[null]},{},en).balancePaise,100);
 a.equal(S.ask('who owes',{customers:{a:100,b:'x'}},{},en).unreadable,true);
 a.doesNotThrow(()=>S.ask({toString(){throw new Error('x');}},led({a:1}),E,en));a.doesNotThrow(()=>S.ask('baaki',led({a:1}),E,en,{customer:{toString(){throw new Error('x');}}}));
 a.equal(S.ask('pending stock',{customers:{a:'bad'}},{items:[{item:'rice',done:false}]},en).answer,'rice');});
test('#18 brand rows missing count never print undefined',()=>{
 for(const rq of [[{brand:'Tata'}],[{brand:'Tata',count:undefined},{brand:'Amul',count:2}],[null,{brand:'Tata'}],[{brand:'Tata',count:'x'}],[{item:'salt'}]]){for(const lang of [en,hi]){const r=S.ask('top brand',{customers:{}},{items:[],requests:rq},lang);a.doesNotMatch(r.answer,/undefined|NaN|null/);}}
 a.equal(S.ask('top brand',{customers:{}},{requests:[{brand:'Tata'}]},en).answer,'Tata (count not recorded)');
 a.equal(S.ask('top brand',{customers:{}},{requests:[{brand:'Tata'},{brand:'Amul',count:2}]},en).answer,'Amul: 2 requests');
 a.equal(S.ask('pending restock',{customers:{}},{items:[{done:false},{item:'rice',done:false}]},en).answer,'rice');});
test('#19 summary / total dues disclose customers the shop owes; exact wording kept otherwise',()=>{
 const none=S.ask('shop summary',led({A:45000,B:0}),{items:[],requests:[]},en);a.equal(none.answer,'Shop summary. You need to collect 450 rupees in total from 1 customer. 0 items need restocking. 0 brand request groups recorded.');
 const l=led({A:45000,C:-100,D:-250});const r=S.ask('shop summary',l,{items:[],requests:[]},en);a.match(r.answer,/^Shop summary\. You need to collect 450 rupees in total from 1 customer\./);a.match(r.answer,/You need to return/);a.match(r.answer,/You need to return 3 rupees 50 paise in total to 2 customers/);
 a.deepEqual(r.shopOwes,[{customer:'C',paise:100},{customer:'D',paise:250}]);a.equal(r.duesOnly,true);
 const t=S.ask('total dues',l,E,en);a.match(t.answer,/In total you need to collect 450 rupees from customers\./);a.match(t.answer,/You need to return 1 rupee to C\. You need to return 2 rupees 50 paise to D\./);
 const w=S.ask('who owes',l,E,en);a.equal(w.answer,'You need to collect 450 rupees from A. You need to return 1 rupee to C. You need to return 2 rupees 50 paise to D.');a.deepEqual(w.shopOwes.map(x=>x.customer),['C','D']);a.equal(w.duesOnly,true);
 const h=S.ask('shop summary',l,E,hi);a.match(h.answer,/आपको 2 ग्राहकों को कुल 3 रुपये 50 पैसे वापस/);
 a.equal(S.ask('who owes',led({A:1,B:0}),E,en).shopOwes.length,0);});
test('#20 #21 zero-width, split-word and punctuation-insensitive names do not silently match',()=>{
 const l=led({ram:100,'(x+y)':5,'x.y':6,ramesh:7});
 let r=ask('ram esh baaki',led({ram:100}));a.equal(r.kind,'clarification');a.deepEqual(r.candidates,['ram']);a.equal(r.customer,undefined);
 a.equal(ask('x y baaki',led({'(x+y)':5})).kind,'customer_not_found');a.equal(ask('x+y baaki',led({'(x+y)':5})).kind,'customer_not_found');
 a.equal(ask('baaki',led({'(x+y)':5}),{customer:'(x+y)'}).balancePaise,5);
 a.equal(ask('ramesh baaki',l).customer,'ramesh');
 const zw=led({'ram​esh':9});a.equal(ask('ramesh ka baaki',zw).customer,'ram​esh');
 const both=led({ramesh:1,'ram​esh':2});r=ask('ramesh baaki',both);a.equal(r.kind,'clarification');a.equal(r.candidates.length,2);
 a.equal(ask('baaki',both,{customer:'ramesh'}).balancePaise,1);a.equal(ask('baaki',both,{customer:'ram​esh'}).balancePaise,2);
 r=ask('rame sh baaki',led({ramesh:1}));a.equal(r.kind,'customer_not_found');
 r=ask('ramesh k baaki',led({ramesh:1}));a.notEqual(r.balancePaise,1);});
test('regression: owner siblings, base-name clarification, opts picks and legacy outputs still hold',()=>{
 const l=led({ramesh:10000,'ramesh [street 2]':20000,'ramesh kumar':1,'sunita':5,'sunita [school]':6});
 a.deepEqual(ask('How much does Ramesh owe?',l).candidates,['ramesh','ramesh [street 2]','ramesh kumar']);
 a.equal(ask('How much does Ramesh street 2 owe?',l).customer,'ramesh [street 2]');a.equal(ask('how much does ramesh kumar owe',l).customer,'ramesh kumar');
 for(const k of Object.keys(l.customers))a.equal(ask('how much does ramesh owe',l,{customer:k}).customer,k.indexOf('ramesh')===0?k:undefined);
 a.equal(S.query('Kis kis ka baaki hai?',{customers:{A:45000,B:0,C:-100}},{},en),'You need to collect 450 rupees from A. You need to return 1 rupee to C.');a.equal(S.query('How much profit?',{},{}),null);});
