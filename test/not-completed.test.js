const test=require('node:test'),a=require('node:assert/strict');
const P=require('../public/parser.js'),X=require('../llm-extract.js'),SH=require('../public/shop.js');
// Negation / future / condition wording is never recorded as a credit or repayment, wherever the word sits, and no model answer or explicit direction can override it.
const NEGATED=['रवि ने 100 रुपये नहीं दिए','रवि ने नहीं दिए 100 रुपये','नहीं दिए रवि ने 100 रुपये','रवि ने 100 रुपये वापस नहीं दिए','रवि ने मुझे 100 रुपये नहीं दिए','रवि ने 100 रुपये दिए नहीं','रवि ने 100 रुपये नही दिए','रवि ने 100 रुपये नहिं दिए','रवि ने 100 रुपये ना दिए','रवि ने कभी 100 रुपये नहीं दिए','रवि ने 100 रुपये बिना दिए','रवि ने 100 रुपये मत दिए',
 'Ravi ne 100 rupaye nahi diye','Ravi ne 100 rupaye nahin diye','Ravi ne nahi diye 100 rupaye','Ravi ne 100 rupaye diye nahi','Ravi ne 100 nhi diye','Ravi ne 100 rupaye nahee diye','Ravi nahi 100 rupaye diye','Ravi ne 100 rupaye abhi tak nahi diye','Ravi ne 100 rupaye mat diye','Ramesh ne 50 jama nahi kiye','Ramesh ko 50 udhaar nahi diya',
 'Ravi did not pay 100 rupees','Ravi didn\'t pay 100 rupees','Ravi didnt give 100','Ravi never paid 100','Ravi has not paid 100 yet','Ravi hasn\'t paid 100','Ravi paid nothing 100 not','Ravi 100 rupees not paid'];
const FUTURE=['रवि 100 रुपये परसों देगा','रवि ने 100 रुपये देंगे','Ravi ko 100 udhaar dunga','Ravi 100 dega','Ravi will pay 100','Ravi ne 100 rupaye parso denge','Ravi ne 100 tomorrow diye','Ravi ne 100 later diye','Ravi ko 100 chahiye'];
const COND=['agar Ravi 100 de to jama','अगर रवि 100 दे तो जमा','if Ravi pays 100 jama','Ravi 100 de jab tak udhaar','Ravi ne 100 diye warna udhaar','Ravi ne 100 rupaye abhi tak diye','रवि ने 100 रुपये अभी तक दिए'];
const POSITIVE=[['मोहन ने मुझे 50 रुपये वापस दिए','repayment'],['सीमा ने मुझे 75 रुपये वापस दिए','repayment'],['रवि ने मुझे 100 रुपये वापस दिए','repayment'],['पूजा ने मुझे 125 रुपये वापस दिए','repayment'],['नरेश ने मुझे 150 रुपये वापस दिए','repayment'],['Ravi ne 100 rupaye diye','repayment'],['रवि ने 100 रुपये दिए','repayment'],['Ramesh ko 100 udhaar','credit'],['Ramesh ne 50 jama kiye','repayment'],['सुनीता ने 75 रुपये जमा किए','repayment'],['Naresh ne 150 diye','repayment'],['Ramesh ko 120 rupaye udhaar','credit'],['Mohan ne mujhe 50 rupaye wapas diye','repayment']];
test('negation in Hindi, English and Hinglish (any position, transcribed spellings) is refused, never a repayment or credit',()=>{
 for(const t of NEGATED.concat(FUTURE,COND)){const r=P.parse(t,[]);a.equal(r.ok,false,t);a.equal(r.reason,'not_completed',t);a.match(r.detail,/Nothing is recorded/);}});
test('an explicit direction choice, known customers and every other option cannot override it',()=>{
 for(const t of NEGATED.concat(FUTURE,COND))for(const o of [{direction:'repayment'},{direction:'credit'}])a.equal(P.parse(t,['रवि','ravi','ramesh'],o).reason,'not_completed',t+JSON.stringify(o));});
test('positive exact receipts and credits are preserved',()=>{
 for(const [t,type] of POSITIVE){const r=P.parse(t,[]);a.equal(r.ok,true,t);a.equal(r.intent.type,type,t);}});
test('a model answer can never override it, at any confidence and direction; and no provider call is made for these sentences',async()=>{
 for(const t of NEGATED.slice(0,12).concat(FUTURE.slice(0,4),COND.slice(0,3)))for(const direction of ['received','credit'])a.equal(X.validateProposal(t,{customerText:t.split(' ')[0],amountText:'100',direction,confidence:'high'}).decision,'ask',t);
 for(const broad of [false,true]){let calls=0;const ex=X.createExtractor({enabled:true,apiKey:'k',model:'m',usdCapMicro:1e6,priceInPerM:1,priceOutPerM:2,totalCallCap:50,minuteCap:50,clientMinuteCap:50,broad},{provider:async()=>{calls++;return JSON.stringify({customerText:'रवि',amountText:'100',direction:'received',confidence:'high'});}});
  const r=await ex.extract('रवि ने 100 रुपये नहीं दिए');a.deepEqual([r.decision,r.reason,r.local],['ask','local_refusal_stands','not_completed']);a.equal(calls,0,'broad='+broad);}});
test('"everyone owes" questions are dues/summary, never a customer lookup',()=>{
 const L={customers:{ramesh:10050,sunita:-8500},history:[],seq:0},ST={items:[],requests:[]};
 for(const q of ['what does everyone owe','everybody owes','how much does everyone owe me','everyone ka baaki','सभी का बाकी','सबका बाकी','who owes me','what do all my customers owe']){const r=SH.ask(q,L,ST,'en-IN');a.equal(r.kind,'all_dues',q);a.match(r.answer,/ramesh/i);}
 for(const q of ['Sunita balance','tell me about Sunita'])a.notEqual(SH.ask(q,L,ST,'en-IN').kind,'all_dues',q);});
