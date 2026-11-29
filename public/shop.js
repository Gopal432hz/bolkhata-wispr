// BolKhata shop helpers. Pure logic, no DOM, never mutates ledger/stock.
//
// ask(text, ledger, stock, lang) -> structured answer (new):
//   { ok, kind, answer, needsClarification, candidates:[names], entries:[...] , ...}
//   answer: text to show/speak (hi-IN gets Hindi, otherwise English).
//   kind: summary | all_dues | brand | restock (legacy shop-wide answers, text unchanged)
//         customer_balance | customer_debits | customer_last_debit | customer_payments
//         customer_last_payment | customer_history   (ok:true; one customer only)
//         clarification (ok:false, needsClarification:true, candidates = matching names)
//         customer_not_found (ok:false, queryName) | unsupported (ok:false, answer = what can be asked)
//   Customer kinds also carry: customer, balancePaise (signed integer paise),
//   state ('owes' >0 | 'settled' =0 | 'shop_owes' <0), entries (non-undone saved
//   history rows used: {id,seq,type,paise,at,note}; max 5, newest first),
//   undoneExcluded (count), consistent (false if history sum != stored balance).
//   'credit' entries = udhaar/debit to the customer; 'repayment' = payments received.
// query(text, ledger, stock, lang) -> string | null (unchanged contract: null when
//   unsupported). Customer answers now come back as strings through it too.
// Period words (today/aaj/kal/week/month/year/dates/weekdays) are never answered from the whole history:
//   ask() returns {ok:false,kind:'unsupported',period:true,explained:true,answer:<why>}; query() returns that text
//   (generic unsupported still gives null). Saved answers are current balance / whole saved history only.
//   Item-level sales/purchases/profit are not stored: customer questions about them are explained-unsupported.
// Optional 5th arg for ask()/query(): opts={customer:'<exact saved key>'} (use a clarification candidate verbatim,
//   brackets included). Skips name matching: the key must be an own property of ledger.customers, else
//   customer_not_found (never fuzzy, never Hindi<->Roman). The question's intent is answered for that customer;
//   no intent word defaults to balance. Period/unsupported rules still apply. Without opts behaviour is unchanged.
// Limits: customer names match only in the same script as saved (Devanagari vs
// Roman are not transliterated); matching is whole-word, case-insensitive.
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BolKhataShop=api;})(typeof self!=='undefined'?self:this,function(){
'use strict';
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;var d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function reminderLabel(r,today){if(r.done)return 'done';return r.date<today?'overdue':r.date===today?'today':'upcoming';}
function addReminder(rows,d){if(!d.text||!d.text.trim())return {ok:false,error:'Reminder text is required.'};if(!validDate(d.date))return {ok:false,error:'Choose a valid explicit date.'};var r={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),text:d.text.trim(),date:d.date,done:false};rows.push(r);return {ok:true,row:r};}
var RE_SUM=/summary|saar|सारांश/,RE_DUES=/baaki|baki|hisab|hisaab|हिसाब|owe|बाकी|बकाया|\bdues?\b|outstanding|bakaya|bakaaya|udhaar|udhar|udhari|उधार/,RE_BRAND=/brand|ब्रांड/,RE_STOCK=/restock|stock|स्टॉक|खत्म|खतम|khatam|khatm|pending|mangana|mangwana|mangvana|मंगाना|मंगवाना|reorder/;
function isObj(x){return !!x&&typeof x==='object';}
function balOK(v){return typeof v==='number'&&Number.isSafeInteger(v);}
function cleanLedger(l){var c=(isObj(l)&&isObj(l.customers)&&!Array.isArray(l.customers))?l.customers:{};return {customers:c,history:(isObj(l)&&Array.isArray(l.history))?l.history.filter(isObj):[]};}
function cleanStock(s){return {items:(isObj(s)&&Array.isArray(s.items))?s.items.filter(isObj):[],requests:(isObj(s)&&Array.isArray(s.requests))?s.requests.filter(isObj):[]};}
function badBalances(ledger){return Object.keys(ledger.customers).filter(function(n){return !balOK(ledger.customers[n]);});}
function shopOwes(ledger){return Object.keys(ledger.customers).filter(function(n){return balOK(ledger.customers[n])&&ledger.customers[n]<0;}).sort().map(function(n){return {customer:n,paise:-ledger.customers[n]};});}
// Explicit stock nouns outrank the shared 'remaining/baaki' dues word.
function shopKind(text){var s=String(text||'').toLowerCase();return RE_SUM.test(s)?'summary':RE_BRAND.test(s)?'brand':/(?:\bstock\b|\brestock\b|स्टॉक)/.test(s)&&!/(?:\bstock|स्टॉक)\s+(?:ka|ke|ki|का|के|की)\s+(?:baaki|baki|बाकी|बकाया)/.test(s)?'restock':RE_DUES.test(s)?'all_dues':RE_STOCK.test(s)?'restock':null;}
function legacyQuery(text,ledger,stock,lang){var s=String(text||'').toLowerCase(),kind=shopKind(text);if(kind==='summary'){var due=Object.keys(ledger.customers).filter(function(n){return ledger.customers[n]>0;}),total=due.reduce(function(a,n){return a+ledger.customers[n];},0)/100,pending=stock.items.filter(function(r){return !r.done;});return lang==='hi-IN'?'दुकान का सारांश। '+due.length+' ग्राहकों के '+total.toFixed(2)+' रुपये बाकी हैं। '+pending.length+' सामान फिर से मंगाने हैं। '+stock.requests.length+' ब्रांड अनुरोध दर्ज हैं।':'Shop summary. '+due.length+' customers owe '+total.toFixed(2)+' rupees. '+pending.length+' items need restocking. '+stock.requests.length+' brand request groups recorded.';}if(kind==='all_dues'){var names=Object.keys(ledger.customers).filter(function(n){return ledger.customers[n]>0;});if(!names.length)return lang==='hi-IN'?'कोई बकाया नहीं है।':'No outstanding dues.';return names.map(function(n){return n+': '+(ledger.customers[n]/100).toFixed(2)+(lang==='hi-IN'?' रुपये बाकी':' rupees due');}).join('. ');}
if(kind==='brand'){var cnt=function(r){return typeof r.count==='number'&&isFinite(r.count)?r.count:0;},rows=stock.requests.filter(function(r){return typeof r.brand==='string'&&r.brand;}).sort(function(a,b){return cnt(b)-cnt(a);});if(!rows.length)return lang==='hi-IN'?'अभी कोई ब्रांड अनुरोध नहीं है।':'No brand requests yet.';var r=rows[0];return r.brand+(r.item?' / '+r.item:'')+(r.pack?' / '+r.pack:'')+(typeof r.count==='number'&&isFinite(r.count)?': '+r.count+(lang==='hi-IN'?' अनुरोध':' requests'):(lang==='hi-IN'?' (गिनती दर्ज नहीं)':' (count not recorded)'));}
if(kind==='restock'){var pending=stock.items.filter(function(r){return !r.done;}).map(function(r){return [r.item,r.brand,r.pack,r.quantity].filter(Boolean).join(', ');}).filter(Boolean);return pending.length?pending.join('. '):(lang==='hi-IN'?'कोई स्टॉक बाकी नहीं है।':'No pending restock items.');}
return null;}

// ---- Grounded customer questions -------------------------------------------
var STOP=('how much does do did is was were the what whom whose who which to from of for a an on in at by me my us our ever all everyone everybody everything anyone anybody and or has have had been be are '+
'सभी सारे सबको सबके सबकी everyone-else '+
'tell show give please can you i it this that '+
'ka ki ke ko ne se hai hain hua hui hue tha thi kya kitna kitne kitni kuch bata batao bataiye batana dikhao dikha mujhe humko hum sab sabka kab kaun kis kaunsa kaunse rupaye rupees rupee rs paisa paise tak abhi total ab aur ya mera meri mere ji kiya kiye kari '+
'का की के को ने से है हैं हुआ हुई था थी क्या कितना कितने कितनी कुछ बताओ बताइए बताएं बताना दिखाओ मुझे हमें सब कौन किस कौनसा रुपये रुपया रुपए पैसे पैसा अभी कुल मेरा मेरी मेरे जी किया और या '+
'so far anything any money amount about regarding there their his her him they them with more than time customer customers sabhi saare saara sara kab kabhi bar baar par pe mein main bhai bhaiya bhaiyya didi sahab sahib sir madam mr mrs ms shri shree bhabhi uncle aunty karo kar kare kijiye dijiye de do dein dena bata batayiye bataye batayen dikhaiye hoga hogi honge raha rahi rahe rha h he hy wala wali rakam grahak log kiska kiske kisko kisne '+
'तक अब बार पर में भी कर करो दो दें दें कब बता बताइये बताईए बताएँ बतायें दिखाइए दिखा भाई भैया दीदी साहब साहिब जी सारा सारी सभी सारे रकम ग्राहक ग्राहकों लोग वाला वाली हो गया गई गए रहा रही रहे किसका किसके किसको किसने '+
'ho gaya gayi gaye hogaya dene denaa देने plz pls na aaya aaye aayi aaega chadha chadhe chadhi chada rehta rahta rehte rahte rehti rahti naam nam account acount khate khaate paas upar jo saheb sab saab saheba mam maam ma\'am overall whole entire kul list lists market bazaar bazar dukan dukaan sabka sabke '+
'नाम खाते पास ऊपर जो सर मैडम सबका सबके कुल दुकान बाज़ार बाजार आया आए').split(' ');
var BAL=/^(baaki|baki|bakaya|bakaaya|owe|owes|owed|owing|due|dues|balance|outstanding|hisab|hisaab|हिसाब|बाकी|बकाया|बाक़ी|pending|remaining|bacha|bachi|bache|बचा|बची|बचे|lena|lene|लेना|लेने)$/;
var FULL=/^(pura|poora|puri|poori|full|complete|पूरा|पूरी|detail|details|vivaran|विवरण)$/;
var WHEN=/^(kab|when|कब)$/;
var DEBW=/^(udhaar|udhar|uddhar|udhari|उधार|उधारी|credit|credits|debit|debits|debited|credited)$/;
var TOOK=/^(liya|liye|lia|लिया|लिए)$/;
var UNS=/^(kharida|kharide|kharidi|kharidari|kharidaari|खरीदा|खरीदे|खरीदी|खरीद|खरीदारी|bought|buy|purchase|purchased|purchases|profit|margin|munafa|nafa|मुनाफा|मुनाफ़ा|नफा|नफ़ा|sale|sales|bikri|बिक्री|bika|bike|बिका|बिके|limit|limits|interest|byaj|ब्याज|discount|commission|address|phone|mobile|contact|rating)$/;
var ITEMT=/^(saman|samaan|saaman|सामान|item|items|cheez|cheezein|cheeze|चीज़|चीज|चीजें|product|products|maal|माल)$/;
var SHOPW=/^(brand|brands|stock|restock|summary|saar|profit|item|items|samaan|saman|mangana|mangwana|khatam|khatm|reorder|dues|ब्रांड|स्टॉक|सारांश|सामान|मंगाना|मंगवाना|खत्म|खतम)$/;
var RANK=/^(sabse|सबसे|highest|biggest|largest|maximum)$/;
var QW=/^(kitna|kitne|kitni|kya|kab|kaun|kaunsa|kaunse|kis|kisne|kisko|kiska|kiske|how|what|when|which|who|whom|did|does|has|have|is|are|was|were|क्या|कितना|कितने|कितनी|कब|कौन|किस|किसने|किसका|किसको|bata|batao|bataiye|बताओ|बताइए|बताएं|dikhao|dikha|दिखाओ|show|tell|list)$/;
var CMD=/^(add|added|insert|enter|save|delete|remove|clear|reset|settle|create|update|jod|jodo|joro|likh|likho|likhdo|likhna|mita|mitao|mitado|hata|hatao|hatado|daalo|dalo|daal|डालो|जोड़ो|जोड़|लिखो|लिख|मिटा|मिटाओ|हटा|हटाओ|kardo)$/;
var CONJ=/^(and|aur|और|ya|or|तथा)$/;
var PERIOD=/^(today|todays|tonight|yesterday|tomorrow|aaj|aj|आज|kal|kl|कल|parso|parson|parsoon|parsun|परसों|परसो|yday|ystrday|tmrw|tmr|tomorow|tommorow|week|weeks|weekly|weekend|weekends|weekday|weekdays|lastweek|nextweek|thisweek|hafta|hafte|haftay|hftw|hfta|हफ्ता|हफ्ते|हफ़्ते|सप्ताह|fortnight|fortnightly|quarter|quarterly|month|months|monthly|lastmonth|thismonth|nextmonth|mahina|mahine|mahinay|maheena|maheene|महीना|महीने|महिना|महिने|year|years|yearly|lastyear|thisyear|saal|sal|साल|varsh|वर्ष|day|days|din|dino|दिन|night|nights|noon|midnight|dopahar|दोपहर|tarikh|tareekh|तारीख|तारीख़|date|dates|dated|dinank|दिनांक|since|until|till|before|after|between|during|ago|baad|बाद|pehle|पहले|recently|lately|earlier|previously|ytd|mtd|financial|diwali|deepawali|दिवाली|दीवाली|दीपावली|holi|होली|eid|ईद|navratri|navratra|नवरात्रि|नवरात्र|dussehra|dasara|dussera|दशहरा|christmas|क्रिसमस|rakhi|raksha|bandhan|राखी|रक्षाबंधन|festival|festivals|tyohar|त्योहार|subah|shaam|raat|morning|evening|सुबह|शाम|रात|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|somwar|mangalwar|budhwar|guruwar|shukrawar|shaniwar|raviwar|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|january|february|april|june|july|august|september|october|november|december|march|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)$/;
var MONABB=/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)$/;
var DATERE=/\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?\b|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/;
var PAY=/^(payment|payments|paid|pay|pays|received|receipt|receipts|repay|repaid|repayment|repayments|jama|जमा|वापस|चुकाया|चुकाए|भुगतान|मिला|मिले|लौटाया)$/;
var DEB=/^(udhaar|udhar|uddhar|udhari|उधार|उधारी|credit|credits|debit|debits|debited|credited|diya|diye|दिया|दिए|दी|liya|liye|lia|लिया|लिए)$/;
var HIS=/^(transaction|transactions|history|entries|entry|ledger|khata|खाता|लेनदेन|हिस्ट्री|statement|record|records|रिकॉर्ड)$/;
var LAST=/^(last|latest|recent|most|aakhri|akhri|aakhiri|आखिरी|आख़िरी|पिछला|पिछली|पिछले|pichla|pichli|pichle|pichhle)$/;
var NE=/^(ne|ने)$/;
function asciiDigits(s){return s.replace(/[\u0966-\u096F\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,function(c){var k=c.charCodeAt(0);return String(k>=0xFF10?k-0xFF10:k>=0x966?k-0x966:k>=0x6F0?k-0x6F0:k-0x660);});}
function words(text){return asciiDigits(String(text==null?'':text).normalize('NFC')).toLowerCase().replace(/[​-‍⁠﻿]/g,'').replace(/['’]s\b/g,'').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);}
function own(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
// Exact integer formatting (no floating point): 10050 -> "100.50".
function money(p){var t=String(Math.abs(p));while(t.length<3)t='0'+t;return t.slice(0,-2)+'.'+t.slice(-2);}
// ---- One accounting-grounded formatter: who collects and who returns money (display and speech use the same text) ----
// amountWords(10050,false) = "100 rupees 50 paise"; 5 -> "5 paise"; Hindi "100 रुपये 50 पैसे". Exact for safe integers.
function amountWords(p,hi){var t=String(Math.abs(p));while(t.length<3)t='0'+t;var r=t.slice(0,-2).replace(/^0+(?=\d)/,''),ps=Number(t.slice(-2)),parts=[];
 if(r!=='0')parts.push(r+(hi?(r==='1'?' रुपया':' रुपये'):(r==='1'?' rupee':' rupees')));if(ps>0)parts.push(ps+(hi?(ps===1?' पैसा':' पैसे'):(ps===1?' paisa':' paise')));if(!parts.length)parts.push('0'+(hi?' रुपये':' rupees'));return parts.join(' ');}
// Display-only Hindi aliases for the familiar demo names; stored keys are never changed.
var ALIAS={ramesh:'रमेश','ramesh kumar':'रमेश कुमार',sunita:'सुनीता'};
function displayName(name,hi){return hi&&Object.prototype.hasOwnProperty.call(ALIAS,String(name).toLowerCase())?ALIAS[String(name).toLowerCase()]:String(name);}
// Signed balance: >0 customer owes the shop (you collect), <0 shop owes the customer (you return), 0 settled.
function balanceLine(name,bal,lang){var hi=lang==='hi-IN',n=displayName(name,hi);
 if(bal>0)return hi?'आपको '+n+' से '+amountWords(bal,true)+' लेने हैं।':'You need to collect '+amountWords(bal,false)+' from '+n+'.';
 if(bal<0)return hi?'आपको '+n+' को '+amountWords(bal,true)+' वापस देने हैं।':'You need to return '+amountWords(bal,false)+' to '+n+'.';
 return hi?n+' का हिसाब बराबर है।':n+"'s account is settled.";}
function isHi(lang){return lang==='hi-IN';}
function isIntentTok(t){return BAL.test(t)||PAY.test(t)||DEB.test(t)||HIS.test(t)||LAST.test(t)||FULL.test(t)||WHEN.test(t)||UNS.test(t);}
function isFiller(t){return STOP.indexOf(t)>=0||isIntentTok(t)||SHOPW.test(t)||/^\d+$/.test(t);}
var MONEYW=/^(rupees|rupee|rs|rupaye|rupaiye|paise|रुपये|रुपया|रुपए|पैसे)$/;
var LASTP=/^(pichle|pichla|pichli|pichhle|pichhla|pichhli|पिछले|पिछला|पिछली|recent|latest)$/;
function isPeriodAt(toks,i){var t=toks[i],nx=toks[i+1]||'';if(t==null)return false;if(PERIOD.test(t))return true;
 if((LASTP.test(t)||(t==='time'&&/^(last|us|uss|उस|पिछली)$/.test(toks[i-1]||'')))&&!toks.some(function(x){return PAY.test(x)||DEB.test(x)||HIS.test(x);}))return true;if(/^\d{1,2}(st|nd|rd|th)$/.test(t)||/^q[1-4]$/.test(t)||/^fy\d{0,4}$/.test(t))return true;
 if(/^(19|20)\d{2}$/.test(t)&&!MONEYW.test(nx))return true;if(t==='on'&&/^\d{1,2}$/.test(nx))return true;
 if(t==='may'&&/^(me|mein|ka|ke|ki|tak|में|का|के|की|तक)$/.test(nx))return true;
 if(MONABB.test(t)&&((i>0&&/^\d+$/.test(toks[i-1]))||/^\d+$/.test(nx)))return true;return false;}
var COUNTPREV=/^(last|latest|recent|top|first|pichle|pichla|pichli|aakhri|akhri|आखिरी|पिछले|पिछला|पिछली|rs|rupees|rupee|more|about)$/,VERBN=/^(diye|diya|dia|liye|liya|lia|paid|pay|received|jama|दिए|दिया|लिए|लिया|जमा|चुकाए|चुकाया|credit|debit|udhaar|udhar|udhari|उधार|उधारी)$/;
// A number in a spoken name is identity (shop 13 is not shop 12) unless it is clearly an amount, count, date or period number.
function idNumAt(toks,i,lo,hi){var t=toks[i];if(!/^\d+$/.test(t)||(i>=lo&&i<hi)||isPeriodAt(toks,i))return false;var pv=toks[i-1]||'',nx=toks[i+1]||'',n2=toks[i+2]||'';
 return !(COUNTPREV.test(pv)||VERBN.test(pv)||VERBN.test(nx)||MONEYW.test(nx)||MONEYW.test(n2)||isPeriodAt(toks,i-1)||isPeriodAt(toks,i+1)||/^\d+$/.test(pv)||/^\d+$/.test(nx));}
// A saved name is reachable by free text only if it is plain letters/digits/space/[]'.-_, and not made only of filler words.
function matchable(n){var nt=words(n);if(!nt.length)return false;if(/[^\p{L}\p{M}\p{N} \[\]'’.\-_,​-‍⁠﻿]/u.test(String(n).normalize('NFC')))return false;return !nt.every(isFiller);}
function fullHits(toks,M){var hits=[];M.forEach(function(n){var nt=words(n),pos=-1;for(var i=0;i+nt.length<=toks.length&&pos<0;i++){var ok=true;for(var j=0;j<nt.length;j++)if(toks[i+j]!==nt[j]){ok=false;break;}if(ok)pos=i;}if(pos>=0)hits.push({n:n,len:nt.length,pos:pos});});return hits;}
function subset(a,b){return a.every(function(t){return b.indexOf(t)>=0;});}
// resolve spoken text to saved customers. Returns {t:'ok',name}|{t:'multi'|'one'|'dym',c:[names]}|{t:'none'}
function resolve(toks,ledger){
 var all=Object.keys(ledger.customers),M=all.filter(matchable),hits=fullHits(toks,M);
 if(hits.length){var best=0;hits.forEach(function(h){if(h.len>best)best=h.len;});var top=hits.filter(function(h){return h.len===best;});
  if(top.length===1){var h=top[0],base=words(h.n);
   var sib=M.filter(function(n){var nt=words(n);return nt.length>=base.length&&base.every(function(t,i){return nt[i]===t;});});
   if(sib.length>1)return {t:'multi',c:sib};
   var leftover=toks.filter(function(t,i){return (i<h.pos||i>=h.pos+h.len)&&((!isFiller(t)&&!isPeriodAt(toks,i))||idNumAt(toks,i,h.pos,h.pos+h.len));});
   if(leftover.length){var others=M.filter(function(n){return n!==h.n&&words(n).some(function(t){return !isFiller(t)&&leftover.indexOf(t)>=0;});});
    if(others.length)return {t:'one',c:[h.n].concat(others)};
    return {t:'dym',c:[h.n]};}
   return {t:'ok',name:h.n};}
  var names=top.map(function(h){return h.n;});
  var prefix=function(a,b){var x=words(a),y=words(b),m=Math.min(x.length,y.length);for(var i=0;i<m;i++)if(x[i]!==y[i])return false;return true;};
  var distinct=names.every(function(a,i){return names.every(function(b,j){return i===j||!prefix(a,b);});});
  return {t:(distinct&&toks.some(function(t){return CONJ.test(t);}))?'one':'multi',c:names};}
 var N=toks.filter(function(t,i){return (!isFiller(t)&&!isPeriodAt(toks,i))||idNumAt(toks,i,0,0);});
 if(!N.length)return {t:'none'};
 var cands=M.filter(function(n){return subset(N,words(n));});
 if(!cands.length)return {t:'none'};
 if(cands.length===1){var nt=words(cands[0]);if(N.every(function(t,i){return nt[i]===t;}))return {t:'ok',name:cands[0]};return {t:'dym',c:cands};}
 return {t:'multi',c:cands};}
function entriesFor(ledger,name){var out=[],undone=0,bad=false;(ledger.history||[]).forEach(function(e){if(e.customer!==name)return;if(e.undone){undone++;return;}if((e.type!=='credit'&&e.type!=='repayment')||!balOK(e.paise)||e.paise<0){bad=true;return;}out.push({id:e.id,seq:typeof e.seq==='number'?e.seq:0,type:e.type,paise:e.paise,at:typeof e.at==='string'?e.at:'',note:typeof e.note==='string'?e.note:''});});return {entries:out,undone:undone,bad:bad};}
function describeEntry(e,hi){var d=e.at?e.at.slice(0,10):'';return amountWords(e.paise,hi)+(d?(hi?' ('+d+')':' on '+d):'')+(e.note?' - '+e.note:'');}
function scriptOf(s){return /[ऀ-ॿ]/.test(s)?'dev':'lat';}
function scriptHint(q,ledger,hi){var sc=scriptOf(q),names=Object.keys((ledger&&ledger.customers)||{});if(!names.length||names.some(function(n){return scriptOf(n)===sc;}))return '';return hi?' हिंदी और रोमन नाम अपने आप नहीं जोड़े जाते।':' Hindi and Roman spellings are never linked automatically.';}
function unsup(answer,extra){var o={ok:false,kind:'unsupported',needsClarification:false,candidates:[],entries:[],answer:answer};for(var k in (extra||{}))o[k]=extra[k];return o;}
function unreadable(hi){return unsup(hi?'सेव किया हुआ डेटा पढ़ने लायक नहीं है (बैलेंस या एंट्री की रकम सही नहीं), इसलिए जवाब नहीं दिया गया। कुछ बदला नहीं गया।':'Saved data is unreadable (a balance or entry amount is not a valid whole number of paise), so nothing was answered or displayed. Nothing was changed.',{explained:true,unreadable:true});}
// Period words are consumed once per word of the answered customer's own name ("Kal ka baaki" ok, "Kal ka baaki kal" refused).
function periodHit(text,customer){var toks=words(text),skip=customer?words(customer).slice():[];
 for(var i=0;i<toks.length;i++){var k=skip.indexOf(toks[i]);if(k>=0){skip.splice(k,1);continue;}if(isPeriodAt(toks,i))return toks[i];}
 var m=DATERE.exec(String(text||'').toLowerCase());return m?m[0]:null;}
function periodAnswer(p,lang){return unsup(isHi(lang)?'"'+p+'" जैसे दिन, तारीख या अवधि के हिसाब से जवाब नहीं दिया जा सकता। यहाँ सिर्फ अभी का बैलेंस और पूरी सेव की हुई हिस्ट्री दिखती है, इसलिए पूरी हिस्ट्री को उस अवधि का जवाब नहीं बनाया गया। अवधि हटाकर पूछें। कुछ बदला नहीं गया।':'I cannot answer for a date or period ("'+p+'"). Saved answers here cover the current balance and the whole saved history only, so I did not pass the whole history off as that period. Ask again without the date or period. Nothing was changed.',{period:true,explained:true,periodText:p});}
function clar(c,type,hi){c=c.slice().sort();var l=c.join(', ');return {ok:false,kind:'clarification',needsClarification:true,candidates:c,entries:[],answer:type==='one'?(hi?'एक बार में एक ही ग्राहक के बारे में पूछें: '+l+'।':'Please ask about one customer at a time: '+l+'.'):type==='dym'?(hi?'इस नाम का सेव किया हुआ ग्राहक ठीक से नहीं मिला। क्या आपका मतलब: '+l+'? नाम चुनें या पूरा सेव किया हुआ नाम बोलें।':'No saved customer matches that name exactly. Did you mean: '+l+'? Pick one or say the full saved name. Nothing was guessed.'):(hi?'एक से ज़्यादा ग्राहक मिलते हैं: '+l+'। पूरा नाम बताएं।':'More than one customer matches: '+l+'. Please say the full name.')};}
function notFound(q,ledger,hi){return {ok:false,kind:'customer_not_found',needsClarification:false,candidates:[],queryName:q,answer:hi?'"'+q+'" नाम का कोई ग्राहक सेव नहीं है। नाम जैसा खाते में लिखा है वैसा बोलें।'+scriptHint(q,ledger,true):'No saved customer named "'+q+'". Say the name as it is written in the ledger. Nothing was guessed.'+scriptHint(q,ledger,false)};}
function customerAnswer(toks,ledger,lang,pick,flags){
 flags=flags||{};
 var hi=isHi(lang),has=function(re){return toks.some(function(t){return re.test(t);});};
 var hasBal=has(BAL),hasPay=has(PAY),hasDeb=has(DEB),hasHis=has(HIS),hasLast=has(LAST)||has(WHEN);
 var hasNe=toks.some(function(t){return NE.test(t);}),hasSe=toks.indexOf('se')>=0||toks.indexOf('से')>=0;
 if(hasDeb&&!has(DEBW)){if(has(TOOK)){if(hasSe&&!hasPay){hasDeb=false;hasPay=true;}}else if(hasNe&&!hasPay){hasDeb=false;hasPay=true;}}
 if(hasBal&&has(FULL)&&!hasPay&&!hasDeb)hasHis=true;
 if(pick!=null&&!(hasBal||hasPay||hasDeb||hasHis))hasBal=true;
 if(!(hasBal||hasPay||hasDeb||hasHis))return null;
 var balNonPending=toks.some(function(t){return BAL.test(t)&&t!=='pending';});
 if(has(UNS)||(has(ITEMT)&&(hasPay||hasDeb||balNonPending)))return unsup(hi?'सेव की हुई हिस्ट्री में सिर्फ रकम, तरह (उधार/जमा) और नोट होते हैं। बिक्री, सामान, मुनाफ़ा, लिमिट या दूसरी जानकारी दर्ज नहीं है, इसलिए जवाब नहीं दिया जा सकता।':'Saved history has only amounts, type (credit/payment) and notes. Sales, items, profit, limits and other details are not recorded, so I cannot answer that. Nothing was guessed.',{explained:true});
 for(var oi=1;oi<toks.length;oi++)if(/^(owe|owed|owing)$/.test(toks[oi])&&(toks[oi-1]==='i'||toks[oi-1]==='we'))return unsup(hi?'मैं सिर्फ यह बता सकता हूँ कि ग्राहक पर दुकान का कितना बाकी है। दुकान को ग्राहक को कितना देना है, यह तभी दिखता है जब सेव बैलेंस उसके पक्ष में हो ("ग्राहक का बाकी" पूछें)।':'I can only tell what a customer owes the shop, or the saved balance (which shows when the shop owes the customer). Ask "how much does <name> owe" or "<name> balance". Nothing was guessed.',{explained:true});
 if(toks.some(function(t){return RANK.test(t);})&&(hasBal||hasDeb))return unsup(hi?'मैं ग्राहकों को रैंक नहीं करता। सबका बाकी पूछें या एक ग्राहक का नाम लेकर पूछें।':'I do not rank customers. Ask "sabka baaki" for everyone\'s dues, or name one customer. Nothing was guessed.',{explained:true});
 var countN=toks.some(function(t,i){return /^\d+$/.test(t)&&/^(last|latest|recent|top|first|pichle|पिछले)$/.test(toks[i-1]||'');});
 if(countN)hasLast=false;
 var r,name,nameToks=[];
 if(pick!=null){
  if(typeof pick==='string'&&own(ledger.customers,pick)){
   var M=Object.keys(ledger.customers).filter(matchable),hits=fullHits(toks,M),pt=words(pick);
   var maximal=hits.filter(function(h){var ht=words(h.n);return !hits.some(function(g){return g!==h&&words(g.n).length>ht.length&&subset(ht,words(g.n));});});
   if(maximal.length&&!maximal.some(function(h){return subset(words(h.n),pt);}))return clar([pick].concat(maximal.map(function(h){return h.n;})).filter(function(n,i,a){return a.indexOf(n)===i;}),'one',hi);
   r={t:'ok',name:pick};
  }else{var pq=String(pick),nfc=pq.normalize('NFC');var nf=notFound(pq,ledger,hi);if(Object.keys(ledger.customers).some(function(k){return k!==pq&&k.normalize('NFC')===nfc;}))nf.answer+=hi?' (एक जैसे दिखने वाले अलग-अलग कोड वाले अक्षर हो सकते हैं; सूची से नाम चुनें।)':' (A saved name may use differently encoded but identical-looking characters; pick the name from the list.)';return nf;}
 }else r=resolve(toks,ledger);
 if(r.t==='ok'){name=r.name;nameToks=words(name);}
 var amounts=toks.filter(function(t,i){return /^\d+$/.test(t)&&nameToks.indexOf(t)<0&&!COUNTPREV.test(toks[i-1]||'')&&!idNumAt(toks,i,0,0);});
 var Q=flags.q||toks.some(function(t){return QW.test(t);});
 var karDo=toks.some(function(t,i){return (t==='kar'||t==='कर'||t==='de')&&(toks[i+1]==='do'||toks[i+1]==='दो');});
 if(!Q&&!periodHit(flags.raw,name)&&(karDo||toks.some(function(t){return CMD.test(t);})||(amounts.length&&(hasPay||hasDeb))))return unsup(hi?'यह सवाल नहीं, एंट्री या आदेश जैसा लगता है। यह सहायक सिर्फ सेव रिकॉर्ड के बारे में सवालों के जवाब देता है; कुछ दर्ज या बदला नहीं गया।':'That sounds like an entry or a command, not a question. This assistant only answers questions about saved records. Nothing was recorded or changed.',{explained:true,statement:true});
 if(r.t==='multi'||r.t==='one'||r.t==='dym')return clar(r.c,r.t,hi);
 if(r.t==='none'){
  var rest=toks.filter(function(t){return STOP.indexOf(t)<0&&!isIntentTok(t)&&!/^\d+$/.test(t);});
  var N=rest.filter(function(t){return !SHOPW.test(t)&&!isPeriodAt(toks,toks.indexOf(t));});
  var sym=(flags.raw||'').match(/[\p{So}\p{Sk}\p{Sm}]+/u);
  if(!N.length){
   if(sym&&!rest.length)return notFound(sym[0],ledger,hi);
   if(balNonPending&&!hasDeb&&toks.some(function(t,i){return (t==='kya'||t==='क्या')&&toks[i+1]===t;}))return unsup(hi?'बाकी की सूची में सिर्फ ग्राहक और रकम होती है; सामान दर्ज नहीं है।':'Dues list shows customers and amounts only; items are not recorded. Nothing was guessed.',{explained:true});
   if(!rest.length||rest.some(function(t){return SHOPW.test(t);}))return null;
  }
  return notFound(toks.filter(function(t,i){return rest.indexOf(t)>=0||idNumAt(toks,i,0,0);}).join(' '),ledger,hi);}
 var bal=ledger.customers[name];
 if(!balOK(bal))return unreadable(hi);
 var st=bal>0?'owes':bal<0?'shop_owes':'settled',ef=entriesFor(ledger,name),all=ef.entries;
 if(ef.bad)return unreadable(hi);
 var histBal=all.reduce(function(a,e){return a+(e.type==='credit'?e.paise:-e.paise);},0);
 var base={ok:true,customer:name,balancePaise:bal,state:st,needsClarification:false,candidates:[],undoneExcluded:ef.undone,consistent:all.length===0||histBal===bal};
 function done(kind,answer,used){base.kind=kind;base.answer=answer+(base.consistent?'':(hi?' चेतावनी: सेव की हुई एंट्री और बैलेंस मेल नहीं खाते।':' Warning: saved entries and stored balance do not match.'));base.entries=used;return base;}
 function balanceText(){return balanceLine(name,bal,lang);}
 var cr=all.filter(function(e){return e.type==='credit';}).sort(function(a,b){return b.seq-a.seq;}),rp=all.filter(function(e){return e.type==='repayment';}).sort(function(a,b){return b.seq-a.seq;});
 var withBal=function(t){return (hasBal&&!hasHis)?t+' '+balanceText():t;};
 var sum=function(r){return r.reduce(function(a,e){return a+e.paise;},0);};
 if(hasPay&&hasDeb)hasHis=true;
 if(hasPay&&!hasHis){
  if(!rp.length)return done('customer_payments',withBal(hi?name+' का कोई जमा/भुगतान दर्ज नहीं है।':'No payments recorded from '+name+'.'),[]);
  if(hasLast)return done('customer_last_payment',withBal((hi?name+' का आखिरी भुगतान: ':'Last payment from '+name+': ')+describeEntry(rp[0],hi)+'.'),[rp[0]]);
  var u=rp.slice(0,5);return done('customer_payments',withBal((hi?name+' के '+rp.length+' भुगतान, कुल '+amountWords(sum(rp),true)+'। ताज़ा: ':rp.length+' payment(s) from '+name+', total '+amountWords(sum(rp),false)+'. Latest: ')+u.map(function(e){return describeEntry(e,hi);}).join('; ')+'.'),u);}
 if(hasBal&&!hasDeb&&!hasHis)return done('customer_balance',balanceText(),[]);
 if(hasDeb&&!hasHis){
  if(!cr.length)return done('customer_debits',withBal(hi?name+' को कोई उधार दर्ज नहीं है।':'No credit given to '+name+' is recorded.'),[]);
  if(hasLast)return done('customer_last_debit',withBal((hi?name+' को आखिरी उधार: ':'Last credit given to '+name+': ')+describeEntry(cr[0],hi)+'.'),[cr[0]]);
  var d=cr.slice(0,5);return done('customer_debits',withBal((hi?name+' को '+cr.length+' उधार, कुल '+amountWords(sum(cr),true)+'। ताज़ा: ':cr.length+' credit entr'+(cr.length>1?'ies':'y')+' to '+name+', total '+amountWords(sum(cr),false)+'. Latest: ')+d.map(function(e){return describeEntry(e,hi);}).join('; ')+'.'),d);}
 var h=all.slice().sort(function(a,b){return b.seq-a.seq;}).slice(0,(hasLast&&has(HIS))?1:5);
 if(!all.length)return done('customer_history',balanceText()+(hi?' कोई एंट्री दर्ज नहीं है।':' No entries are recorded.'),[]);
 return done('customer_history',balanceText()+(hi?' ताज़ा एंट्री: ':' Latest entries: ')+h.map(function(e){return (e.type==='credit'?(hi?'उधार ':'credit '):(hi?'जमा ':'payment '))+describeEntry(e,hi);}).join('; ')+'.',h);}
var HELP_EN='Ask about one customer: "how much does Ramesh owe", "what was debited to Ramesh", "last payment from Ramesh"; or ask for shop summary, pending restock, top requested brand, or who owes. Nothing was changed.';
var HELP_HI='एक ग्राहक के बारे में पूछें: "रमेश का कितना बाकी है", "रमेश को क्या क्या उधार दिया", "रमेश का आखिरी भुगतान"; या दुकान का सारांश, स्टॉक, ब्रांड या सबका बाकी पूछें। कुछ बदला नहीं गया।';
// ask(): structured answer. query(): string (or null when unsupported), same text as ask().answer.
function ask(text,ledger,stock,lang,opts){
 var r;try{r=ask0(text,ledger,stock,lang,opts);}catch(e){return unsup(isHi(lang)?'सेव किया हुआ डेटा पढ़ा नहीं जा सका, इसलिए जवाब नहीं दिया गया। कुछ बदला नहीं गया।':'Saved data could not be read, so nothing was answered. Nothing was changed.',{explained:true,unreadable:true});}
 if(r.ok&&r.kind!=='unsupported'){var p=periodHit(text,r.customer);if(p)return periodAnswer(p,lang);}
 if(r.kind==='clarification'&&r.candidates.length){var p3=periodHit(text,r.candidates[0]);if(p3)return periodAnswer(p3,lang);}
 if(r.kind==='customer_not_found'){var p2=periodHit(r.queryName);if(p2)return periodAnswer(p2,lang);}
 return r;}
function ask0(text,ledger,stock,lang,opts){
 ledger=cleanLedger(ledger);stock=cleanStock(stock);
 var s=String(text==null?'':text).toLowerCase();
 var pick=(opts&&typeof opts==='object'&&opts.customer!=null)?opts.customer:null;
 var flags={raw:String(text==null?'':text),q:/[?？]/.test(s)};
 if(pick!=null)return customerAnswer(words(text),ledger,lang,pick,flags);
 if(!RE_SUM.test(s)){var c=customerAnswer(words(text),ledger,lang,null,flags);if(c)return c;}
 var a=legacyQuery(text,ledger,stock,lang);
 if(a==null&&words(text).some(function(t){return UNS.test(t);}))return unsup(isHi(lang)?'बिक्री, खरीद या मुनाफ़ा दर्ज नहीं है, इसलिए जवाब नहीं दिया जा सकता।':'Sales, purchases and profit are not recorded, so I cannot answer that.',{});
 if(a==null)return {ok:false,kind:'unsupported',needsClarification:false,candidates:[],entries:[],answer:isHi(lang)?HELP_HI:HELP_EN};
 var kind=shopKind(text);
 var out={ok:true,kind:kind,needsClarification:false,candidates:[],entries:[],answer:a};
 if(kind==='summary'||kind==='all_dues'){
  if(badBalances(ledger).length)return unreadable(isHi(lang));
  var so=shopOwes(ledger),hi=isHi(lang),sotot=so.reduce(function(x,y){return x+y.paise;},0);
  out.duesOnly=true;out.shopOwes=so;
  out.balanceRows=Object.keys(ledger.customers).filter(function(n){return ledger.customers[n]>0;}).map(function(n){return {customer:n,paise:ledger.customers[n]};});
  var tot=out.balanceRows.reduce(function(x,y){return x+y.paise;},0);
  // Every sentence names who collects and who returns money; the screen rows and the speech reuse these exact lines.
  out.lines=out.balanceRows.map(function(r){return {customer:r.customer,paise:r.paise,text:balanceLine(r.customer,r.paise,lang)};}).concat(so.map(function(r){return {customer:r.customer,paise:-r.paise,text:balanceLine(r.customer,-r.paise,lang)};}));
  if(kind==='summary'){
   var pending=stock.items.filter(function(r){return !r.done;}).length,collect=out.balanceRows.length?(hi?'आपको '+out.balanceRows.length+(out.balanceRows.length>1?' ग्राहकों से':' ग्राहक से')+' कुल '+amountWords(tot,true)+' लेने हैं।':'You need to collect '+amountWords(tot,false)+' in total from '+out.balanceRows.length+' customer'+(out.balanceRows.length>1?'s':'')+'.'):(hi?'किसी ग्राहक से कुछ लेना नहीं है।':'No customer owes you money.'),
    ret=so.length?(hi?'आपको '+so.length+(so.length>1?' ग्राहकों को':' ग्राहक को')+' कुल '+amountWords(sotot,true)+' वापस देने हैं।':'You need to return '+amountWords(sotot,false)+' in total to '+so.length+' customer'+(so.length>1?'s':'')+'.'):'';
   out.answer=hi?'दुकान का सारांश। '+collect+(ret?' '+ret:'')+' '+pending+' सामान फिर से मंगाने हैं। '+stock.requests.length+' ब्रांड अनुरोध दर्ज हैं।':'Shop summary. '+collect+(ret?' '+ret:'')+' '+pending+' items need restocking. '+stock.requests.length+' brand request groups recorded.';
  }else{
   out.totalLine=(/\btotal\b|\bkul\b|कुल/.test(s)&&out.balanceRows.length)?(hi?'कुल मिलाकर आपको ग्राहकों से '+amountWords(tot,true)+' लेने हैं।':'In total you need to collect '+amountWords(tot,false)+' from customers.'):'';
   out.answer=out.lines.length?out.lines.map(function(l){return l.text;}).join(' ')+(out.totalLine?' '+out.totalLine:''):(hi?'कोई बकाया नहीं है।':'No outstanding dues.');
  }
 }
 return out;}
function query(text,ledger,stock,lang,opts){var r=ask(text,ledger,stock,lang,opts);return (r.kind==='unsupported'&&!r.explained)?null:r.answer;}
// ---- One answer model for screen AND voice: ordered parts, each a full sentence, so narration can never differ from what is shown ----
// A plain answer is split into its own sentences so the screen shows bullets and the narration is exactly those bullets in order.
function sentences(t){var out=String(t).split(/(?<=[.।?!])\s+/).map(function(x){return x.trim();}).filter(Boolean);return out.length?out:[String(t)];}
function answerParts(result,lang){
 var hi=isHi(lang);if(!result||result.ok===false||result.kind!=='all_dues'||!Array.isArray(result.lines)||!result.lines.length)return sentences(String(result&&result.answer||'')).map(function(t){return {kind:'line',text:t};});
 var parts=[],pos=result.lines.filter(function(l){return l.paise>0;}),neg=result.lines.filter(function(l){return l.paise<0;});
 if(pos.length){parts.push({kind:'heading',text:hi?'आपको इन ग्राहकों से पैसे लेने हैं।':'You need to collect money from these customers.'});pos.forEach(function(l){parts.push({kind:'line',text:l.text});});}
 if(neg.length){parts.push({kind:'heading',text:hi?'आपको इन ग्राहकों को पैसे वापस देने हैं।':'You need to return money to these customers.'});neg.forEach(function(l){parts.push({kind:'line',text:l.text});});}
 if(result.totalLine)parts.push({kind:'total',text:result.totalLine});return parts;}
// A short pause between the rupee and paise parts so "100 rupees 50 paise" is not heard as "150" (measured: ~320-340 ms gap with the comma, none without).
function speechText(text){return String(text).replace(/(rupees?|रुपये|रुपया) (\d+ (?:paisa|paise|पैसा|पैसे))/g,'$1, $2');}
function narration(result,lang){return speechText(answerParts(result,lang).map(function(p){return p.text;}).join(' '));}
var demoSuppliers=[{id:'demo-north-grocery',name:'Demo North Grocery',areas:['Demo Market North'],items:['rice','biscuits','बिस्कुट','चावल'],brands:['ABC','एबीसी']},{id:'demo-south-grocery',name:'Demo South Grocery',areas:['Demo Market South'],items:['rice','biscuits','बिस्कुट','चावल'],brands:['XYZ']},{id:'demo-both-brand',name:'Demo Brand Distributor',areas:['Demo Market North','Demo Market South'],items:['biscuits','बिस्कुट'],brands:['ABC','एबीसी','XYZ']}];
function supplierMatches(area,items,requests){if(!area)return [];return demoSuppliers.filter(function(s){return s.areas.indexOf(area)>=0;}).map(function(s){var matches=[];items.filter(function(r){return !r.done;}).forEach(function(r){if(s.items.some(function(x){return x.toLowerCase()===r.item.toLowerCase();}))matches.push('item: '+r.item);});requests.forEach(function(r){if(s.brands.some(function(x){return x.toLowerCase()===r.brand.toLowerCase();}))matches.push('requested brand: '+r.brand);});return {id:s.id,name:s.name,area:area,matches:matches};}).filter(function(s){return s.matches.length;});}
function orderDraft(supplier,rows){if(!supplier||!supplier.trim())return {ok:false,error:'Enter the supplier name you intend to contact.'};if(!rows.length)return {ok:false,error:'No pending restock items.'};if(rows.some(function(r){return !r.item||!r.quantity}))return {ok:false,error:'Every pending item needs an explicit order quantity. Review stock entries first.'};return {ok:true,text:'Hello '+supplier.trim()+', please confirm availability and price for:\n'+rows.map(function(r){return '- '+[r.item,r.brand,r.pack].filter(Boolean).join(' / ')+': '+r.quantity;}).join('\n')+'\nPlease confirm total and delivery before I place the order.'};}
// "शिवांगी को कितना दिन है वापस": a day word plus a return word, with NO explicit duration/date/period wording, can mean the current money to return OR a number of days.
// It is never silently refused as a date question and never answered with a guessed balance: the screen asks which one is meant. Explicit wording keeps the refusal.
var DAYW=/^(?:दिन|din|day)$/,RETW=/^(?:वापस|wapas|vapas|लौटाना|lautana|return)$/,EXPLICIT=/^(?:कितने|kitne|में|mein|me|tak|तक|कब|kab|पिछले|pichhle|pichle|last|next|agle|अगले|कल|kal|परसों|parso|आज|aaj|today|yesterday|tomorrow|हफ्ते|हफ़्ते|hafte|hafta|week|महीने|mahine|mahina|month|तारीख|tareekh|date|साल|saal|year|\d+)$/;
function returnDay(text){var toks=words(text);if(!toks.some(function(t){return DAYW.test(t);})||!toks.some(function(t){return RETW.test(t);}))return null;if(toks.some(function(t){return EXPLICIT.test(t);}))return null;
 var rest=toks.filter(function(t){return !(STOP.indexOf(t)>=0||DAYW.test(t)||RETW.test(t));});return rest.length?{customerText:rest.join(' ')}:null;}
return {answerParts:answerParts,narration:narration,speechText:speechText,balanceLine:balanceLine,amountWords:amountWords,displayName:displayName,supplierMatches:supplierMatches,validDate:validDate,reminderLabel:reminderLabel,addReminder:addReminder,query:query,ask:ask,periodHit:periodHit,periodAnswer:periodAnswer,returnDay:returnDay,orderDraft:orderDraft};
});
