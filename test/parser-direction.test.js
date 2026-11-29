'use strict';
const test=require('node:test'),a=require('node:assert/strict'),P=require('../public/parser.js');
const K=['राजेश','rajesh','ramesh kumar [chai]','ramesh kumar [gali2]'];
test('the ambiguous_direction refusal is unchanged for callers without an explicit choice (also when a type word is appended)',()=>{
 for(const t of ['राजेश को 500 देना है mujhe','राजेश को 500 देना है मुझे','राजेश को 500 देना है','Rajesh ko 500 dena hai mujhe','राजेश को 500 देना है mujhe udhaar','राजेश को 500 देना है mujhe jama','राजेश को 500 वापस दिए','paid 500 to Ramesh']){const r=P.parse(t,K);a.equal(r.ok,false,t);a.equal(r.reason,'ambiguous_direction',t);}});
test('an explicit direction supplies only the missing type; customer, amount and note come from the sentence',()=>{
 for(const t of ['राजेश को 500 देना है mujhe','राजेश को 500 देना है मुझे','राजेश को 500 देना है']){for(const d of ['credit','repayment']){const r=P.parse(t,K,{direction:d});a.equal(r.ok,true,t+d);a.deepEqual(r.intent,{customer:'राजेश',paise:50000,type:d,note:t});}}
 const g=P.parse('Rajesh ko 500 dena hai mujhe',K,{direction:'credit'});a.equal(g.intent.customer,'rajesh');a.equal(g.intent.paise,50000);});
test('explicit direction does not weaken the other guards',()=>{
 for(const [t,reason] of [['राजेश को देना है मुझे','no_amount'],['500 देना है मुझे','no_customer'],['राजेश को 500 1000 देना है','ambiguous_amount'],['','empty']]){const r=P.parse(t,K,{direction:'credit'});a.equal(r.ok,false,t);a.equal(r.reason,reason,t);}
 for(const bad of ['bogus',null,undefined,'',1,{}]){const r=P.parse('राजेश को 500 देना है mujhe',K,{direction:bad});a.equal(r.reason,'ambiguous_direction','ignored value '+String(bad));}
 a.equal(P.parse('राजेश को 500 देना है mujhe',K,{}).reason,'ambiguous_direction');});
test('same-name accounts still ask which account after an explicit direction',()=>{
 const r=P.parse('ramesh kumar ko 100 dena hai',K,{direction:'credit'});a.equal(r.ok,false);a.equal(r.reason,'ambiguous_name');a.ok(r.candidates.length>=2);});
