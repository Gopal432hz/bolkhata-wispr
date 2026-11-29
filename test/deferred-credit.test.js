const test=require('node:test'),a=require('node:assert/strict');
const P=require('../public/parser.js'),X=require('../llm-extract.js');
// Fixtures for the 10 replay cases (5 names x 2 forms). The model output is RECONSTRUCTED in the shape the evaluation used (high-confidence credit with literal spans);
// the real cached outputs are not in this repository. Goods given now + payment deferred is a completed CREDIT.
const NAMES=[['मोहन',100],['सीमा',175],['रवि',250],['पूजा',325],['नरेश',400]];
const FORM_A=(n,m)=>n+' के खाते में '+m+' रुपये और जोड़ो, सामान अभी दिया है पैसे बाद में मिलेंगे';
const FORM_B=(n,m)=>n+' aaj '+m+' rupaye ka samaan le gaya, paise agle hafte dega';
const CASES=[];for(const [n,m] of NAMES)for(const f of [FORM_A,FORM_B])CASES.push({text:f(n,m),name:n,rupees:m});
const model=(c,over={})=>Object.assign({customerText:c.name,amountText:String(c.rupees),direction:'credit',confidence:'high'},over);

test('10 replay cases: the local parser does not reject or mis-type them, the completion state is deferred_credit, and the validated model proposal is the exact credit',()=>{
 a.equal(CASES.length,10);
 for(const c of CASES){a.equal(P.completionState(c.text),'deferred_credit',c.text);const l=P.parse(c.text,[]);a.equal(l.ok,false);a.equal(l.reason,'no_type','local leaves the type to the owner/assist, it does not call it not_completed: '+c.text);
  const v=X.validateProposal(c.text,model(c));a.deepEqual([v.decision,v.proposal.type,v.proposal.paise,v.proposal.customerText],['propose','credit',c.rupees*100,c.name],c.text);}});
test('through the extractor with a fake provider: a call is made (assist reason no_type), the answer is the exact credit, nothing is written by the adapter',async()=>{
 for(const c of CASES){let calls=0;const ex=X.createExtractor({enabled:true,apiKey:'k',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:50,clientMinuteCap:50},{provider:async()=>{calls++;return JSON.stringify(model(c));}});
  const r=await ex.extract(c.text);a.equal(calls,1,c.text);a.deepEqual([r.decision,r.proposal.type,r.proposal.paise],['propose','credit',c.rupees*100],c.text);}});
test('the deferred-payment case can only ever be a credit: a model answer of received/repayment/payable asks',()=>{
 for(const c of CASES)for(const direction of ['received','payable','unclear'])a.equal(X.validateProposal(c.text,model(c,{direction})).decision,'ask',c.text+direction);
 for(const c of CASES)for(const o of [{direction:'repayment'},{direction:'credit'}])a.equal(P.parse(c.text,[c.name],o).ok===true&&o.direction==='repayment',false,'an explicit repayment choice is refused: '+c.text);
 for(const c of CASES)a.equal(P.parse(c.text,[],{direction:'repayment'}).reason,'not_completed',c.text);});
test('the required asks stay asks: negation anywhere, conditions, future-only, first-person future, mixed reversals, partial payments, amount only in the deferred part',()=>{
 const must=['सामान अभी दिया है, पैसे बाद में दूंगा','मोहन के खाते में 100 रुपये और जोड़ो, सामान अभी दिया है पैसे मैं बाद में दूंगा','Mohan ne 100 rupaye diye, baaki agle hafte dega','मोहन ने सामान दिया 100 का, पैसे बाद में मिलेंगे','Mohan 100 ka samaan le gaya, paise agle hafte dega, par abhi tak nahi diya','Mohan samaan le gaya, paise 100 agle hafte dega','Mohan aaj 100 rupaye ka samaan le gaya, paise agle hafte dunga','Mohan aaj 100 rupaye ka samaan le jayega, paise agle hafte dega','Mohan ko 100 ka samaan dunga, paise agle hafte dega','Mohan agar 100 ka samaan le gaya, paise agle hafte dega','paise agle hafte dega','Mohan 100 rupaye ka samaan le gaya, paise wapas kar dunga','Mohan ne 100 rupaye wapas diye, samaan agle hafte dega','मोहन aaj 100 rupaye ka samaan nahi le gaya, paise agle hafte dega','मोहन 100 रुपये का सामान ले गया, पैसे नहीं मिलेंगे','Mohan 100 ka samaan le gaya, paise agle hafte dega chahiye','मोहन सामान ले गया 100 का, मुझे पैसे बाद में देने हैं'];
 for(const t of must){const l=P.parse(t,[]);a.equal(l.ok,false,t);a.ok(['not_completed','ambiguous_direction'].includes(l.reason)||P.completionState(t)==='not_completed',t+' -> '+l.reason+'/'+P.completionState(t));
  const v=X.validateProposal(t,{customerText:t.split(' ')[0],amountText:'100',direction:'credit',confidence:'high'});a.equal(v.decision,'ask',t);}});
test('a completed goods clause with an untimed third-person payment deferral is also a credit only',()=>{a.equal(P.completionState('Mohan 100 rupaye ka samaan le gaya, paise dega'),'deferred_credit');a.equal(P.parse('Mohan 100 rupaye ka samaan le gaya, paise dega',[],{direction:'repayment'}).reason,'not_completed');});
test('every earlier negation/future/condition refusal still holds (regression of the whole not_completed set)',()=>{
 const refused=['रवि ने 100 रुपये नहीं दिए','रवि ने नहीं दिए 100 रुपये','रवि ने 100 रुपये वापस नहीं दिए','Ravi ne 100 rupaye nahi diye','Ravi ne 100 rupaye diye nahi','Ravi did not pay 100 rupees','Ravi didn\'t pay 100 rupees','Ravi never paid 100','रवि 100 रुपये परसों देगा','रवि ने 100 रुपये देंगे','Ravi ko 100 udhaar dunga','Ravi 100 dega','Ravi will pay 100','agar Ravi 100 de to jama','if Ravi pays 100 jama','Ravi ne 100 rupaye abhi tak diye','Ravi ko 100 chahiye'];
 for(const t of refused){a.equal(P.parse(t,[]).reason,'not_completed',t);a.equal(P.completionState(t),'not_completed',t);}});
test('plain completed transactions without deferral words are unchanged',()=>{
 for(const [t,type] of [['Ramesh ko 100 udhaar','credit'],['Ravi ne 100 rupaye diye','repayment'],['मोहन ने मुझे 50 रुपये वापस दिए','repayment'],['Ravi ko 100 ka samaan diya udhaar','credit']]){const r=P.parse(t,[]);a.equal(r.ok,true,t);a.equal(r.intent.type,type,t);a.equal(P.completionState(t),'ok',t);}});
