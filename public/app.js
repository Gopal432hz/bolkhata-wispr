var BT=window.BolKhataText||function(s){return s;};
// BolKhata browser app: wiring, voice input, preview-confirm, storage.
// Voice layer: browser SpeechRecognition (no keys, Chrome/Edge) as default.
// is offered as an alternative. Manual typing always works.

(function () {
  'use strict';

  var STORAGE_KEY = 'bolkhata-ledger-v1';
  var ledger = BolKhataLedger.createLedger();
  var pendingSave = false, corruptLedger=false;

  var els = {
    lang: document.getElementById('lang'),
    micBtn: document.getElementById('mic-btn'),
    micStatus: document.getElementById('mic-status'),
    sentence: document.getElementById('sentence'),
    reviewBtn: document.getElementById('review-btn'),
    clarify: document.getElementById('clarify'),
    preview: document.getElementById('preview-section'),
    pvOriginal: document.getElementById('pv-original'),
    readback: document.getElementById('pv-readback'),
    pvCustomer: document.getElementById('pv-customer'),
    dupHint: document.getElementById('dup-hint'),
    pvAmount: document.getElementById('pv-amount'),
    pvType: document.getElementById('pv-type'),
    confirmBtn: document.getElementById('confirm-btn'),
    cancelBtn: document.getElementById('cancel-btn'),
    undoBtn: document.getElementById('undo-btn'),
    storageError: document.getElementById('storage-error'),
    customerList: document.getElementById('customer-list'),
    historyList: document.getElementById('history-list')
  };

  // ---------- storage ----------
  function save() {
    if(corruptLedger){els.storageError.textContent=BT("Saved ledger is unreadable. Export or recover it before making changes. Existing data was not overwritten.");els.storageError.hidden=false;return false;}
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
      els.storageError.hidden = true;
      return true;
    } catch (e) {
      els.storageError.textContent = BT('Save failed: ') + e.message + BT('. The entry was NOT stored.');
      els.storageError.hidden = false;
      return false;
    }
  }

  function load() {
    corruptLedger=false;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if(!parsed||typeof parsed.customers!=='object'||Array.isArray(parsed.customers)||!parsed.customers||!Object.values(parsed.customers).every(Number.isSafeInteger)||!Array.isArray(parsed.history)||!Number.isSafeInteger(parsed.seq)||parsed.history.some(function(e){return !e||typeof e.customer!=='string'||!Number.isSafeInteger(e.paise)||e.paise<=0||!Number.isSafeInteger(e.seq)||['credit','repayment'].indexOf(e.type)<0;}))throw Error('Invalid ledger structure');ledger=parsed;
      }
    } catch (e) {
      corruptLedger=true;els.storageError.textContent = BT('Saved data could not be read. Existing data will not be overwritten: ') + e.message;
      els.storageError.hidden = false;
    }
  }


  // Presentation aliases only. Stored keys and arbitrary user names/notes are never changed.
  function displayName(name) {if(els.lang.value!=='hi-IN')return name;return ({ramesh:'रमेश','ramesh kumar':'रमेश कुमार',sunita:'सुनीता'})[String(name).toLowerCase()]||name;}
  function displayNote(note) {if(els.lang.value!=='hi-IN')return note;return ({'demo: rice 5kg':'डेमो: चावल 5 किलो','demo: oil + sugar':'डेमो: तेल और चीनी','demo: part payment':'डेमो: आंशिक भुगतान','demo: atta + dal':'डेमो: आटा और दाल'})[note]||note;}
  function recordedDate(value) {var d=new Date(value);if(!value||!Number.isFinite(d.getTime()))return els.lang.value==='hi-IN'?'तारीख दर्ज नहीं है':'Date not recorded';return new Intl.DateTimeFormat(els.lang.value==='hi-IN'?'hi-IN':'en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZoneName:'short'}).format(d);}
  function renderBalanceReport(names) {
    var report=document.getElementById('balance-report');if(!report)return;
    report.replaceChildren();if(corruptLedger||window.BolKhataAccountLocked)return;
    var hi=els.lang.value==='hi-IN';document.getElementById('all-customer-balances-label').textContent=hi?'सभी ग्राहक खाते, बराबर खाते भी':'All customer balances, including cleared';var incoming=0n,outgoing=0n,collect=[],pay=[];
    names.forEach(function(n){var v=BigInt(BolKhataLedger.balanceOf(ledger,n));if(v>0n){incoming+=v;collect.push([n,v]);}else if(v<0n){outgoing-=v;pay.push([n,-v]);}});
    function money(v){return '₹'+(v/100n).toString()+'.'+(v%100n).toString().padStart(2,'0');}
    function node(tag,text,cls){var e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
    var title=node('h3',hi?'किसका कितना बाकी':'Who owes whom'),layout=node('div',undefined,'balance-overview'),chart=node('div',undefined,'balance-donut'),table=node('table'),body=node('tbody');
    var total=incoming+outgoing,share=total?Number(incoming*1000000n/total)/10000:0;
    var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 120 120');svg.setAttribute('role','img');svg.setAttribute('aria-label',(hi?'लेना है ':'To collect ')+money(incoming)+(hi?', देना है ':', to pay ')+money(outgoing));
    function ring(color,dash){var c=document.createElementNS(svg.namespaceURI,'circle');c.setAttribute('cx','60');c.setAttribute('cy','60');c.setAttribute('r','44');c.setAttribute('fill','none');c.setAttribute('stroke',color);c.setAttribute('stroke-width','20');c.setAttribute('pathLength','100');if(dash!==undefined){c.setAttribute('stroke-dasharray',dash+' '+(100-dash));c.setAttribute('transform','rotate(-90 60 60)');}svg.appendChild(c);}
    var netV=incoming-outgoing;ring(total?'#b45309':'#d5dce1');if(incoming)ring('#087c56',share);
    if(incoming&&outgoing)[0,share].forEach(function(p){var l=document.createElementNS(svg.namespaceURI,'line');l.setAttribute('x1','60');l.setAttribute('y1','6');l.setAttribute('x2','60');l.setAttribute('y2','34');l.setAttribute('stroke','#fff');l.setAttribute('stroke-width','1.2');l.setAttribute('transform','rotate('+(p*3.6)+' 60 60)');svg.appendChild(l);});
    chart.appendChild(svg);var cap=node('div',undefined,'balance-donut-caption'),dir=netV>0n?(hi?'लेना है':'to collect'):netV<0n?(hi?'देना है':'to pay'):(hi?'बराबर':'clear');
    cap.append(node('span',hi?'नेट':'Net','balance-net-label'),node('strong',money(netV<0n?-netV:netV),'balance-net-amount'),node('span',dir,'balance-net-dir '+(netV>0n?'collect':netV<0n?'pay':'clear')));chart.appendChild(cap);
    function row(label,value,id,kind){var tr=node('tr'),th=node('th'),td=node('td');th.scope='row';if(id){var b=node('button',label,'balance-jump '+kind);b.type='button';b.addEventListener('click',function(){var target=document.getElementById(id);target.scrollIntoView({behavior:'smooth',block:'start'});target.focus({preventScroll:true});});th.appendChild(b);}else th.textContent=label;td.textContent=value;tr.append(th,td);body.appendChild(tr);}
    row(hi?'लेना है':'To collect',money(incoming),'balance-collect-group','collect');row(hi?'देना है':'To pay',money(outgoing),'balance-pay-group','pay');var net=incoming-outgoing;row(hi?'नेट':'Net',money(net<0n?-net:net)+' '+(net>0n?(hi?'लेना है':'to collect'):net<0n?(hi?'देना है':'to pay'):(hi?'बराबर':'clear')));
    table.appendChild(body);layout.append(chart,table);var note=node('p',hi?'केवल सेव किए ग्राहक खाते। सप्लायर के बिल, नकद और मुनाफा इसमें नहीं हैं। नीचे नाम और रकम देखें।':'Only your saved customer accounts are counted, not supplier bills, cash or profit. Tap a total to see the names and amounts.','balance-note');report.append(title,layout,note);
    var groups=node('div',undefined,'balance-groups');
    [[collect,incoming,'balance-collect-group',hi?'ग्राहकों से लेना है':'Customers who owe the shop'],[pay,outgoing,'balance-pay-group',hi?'ग्राहकों को देना है':'Customers the shop owes']].forEach(function(g){var section=node('section');section.id=g[2];section.tabIndex=-1;section.className='balance-group';section.appendChild(node('h4',g[3]+' · '+money(g[1])));if(g[0].length){var list=node('ul');g[0].forEach(function(p){var li=node('li'),name=node('span',displayName(p[0])),amount=node('strong',money(p[1]));li.append(name,amount);list.appendChild(li);});section.appendChild(list);}else section.appendChild(node('p',hi?'कोई बकाया नहीं।':'No balance in this group.'));groups.appendChild(section);});report.appendChild(groups);
  }

  // ---------- render ----------
  function render() {
    var names = BolKhataLedger.listCustomers(ledger);
    renderBalanceReport(names);
    els.customerList.innerHTML = '';
    names.forEach(function (n) {
      var li = document.createElement('li');
      var bal=BolKhataLedger.balanceOf(ledger,n),hi=els.lang.value==='hi-IN';li.textContent=displayName(n)+' : '+BolKhataParser.formatRupees(Math.abs(bal))+(bal<0?(hi?' आपको देने हैं, इस ग्राहक को':' you owe them'):bal===0?(hi?' हिसाब बराबर':' cleared'):(hi?' ग्राहक से लेने हैं, आपको':' they owe you'));
      els.customerList.appendChild(li);
    });
    els.historyList.innerHTML = '';
    ledger.history.slice().reverse().forEach(function (e) {
      var li = document.createElement('li');
      li.textContent = recordedDate(e.at) + ' | ' + displayName(e.customer) + ' ' +
        (e.type === 'credit' ? (els.lang.value==='hi-IN'?'उधार':'credit given') : (els.lang.value==='hi-IN'?'जमा':'money received')) + ' ' +
        BolKhataParser.formatRupees(e.paise) + (e.undone ? (els.lang.value==='hi-IN'?' (वापस ली गई)':' (undone)') : '') +
        (e.note ? ' - ' + displayNote(e.note) : '') + (e.dueDate ? BT(' | promised ') + e.dueDate : '');
      els.historyList.appendChild(li);
    });
  }

  // ---------- same-name accounts: stable keys 'base [label]', balances always separate ----------
  function money(p){var t=String(Math.abs(p));while(t.length<3)t='0'+t;return t.slice(0,-2)+'.'+t.slice(-2);}
  function normName(n){return String(n).trim().toLowerCase().replace(/\s+/g,' ');}
  function baseOf(key){var m=/^(.*?) \[[^\]]*\]$/.exec(key);if(m)return m[1];
    // Legacy labels that contain ']' (no longer creatable): the first ' [' starts the label, so the account stays a recognised sibling and selectable.
    var i=key.indexOf(' [');return(key.charAt(key.length-1)===']'&&i>0)?key.slice(0,i):key;}
  function ownKey(k){return Object.prototype.hasOwnProperty.call(ledger.customers,k);}
  function labelledSiblings(base){return Object.keys(ledger.customers).filter(function(k){return k!==base&&baseOf(k)===base;});}
  function identityNeeded(name){var n=normName(name);return ownKey(n)||labelledSiblings(n).length>0;}
  var identityKey=null; // exact saved key explicitly picked from the chooser; cleared by any name edit
  function balanceOfName(name){if(identityKey&&name===identityKey&&ownKey(identityKey))return ledger.customers[identityKey];var n=normName(name);return ownKey(n)?ledger.customers[n]:0;}
  // ---------- duplicate-customer hint (user-reviewed, never auto-merged) ----------
  function renderDupHint() {
    if (!window.BolKhataLedger.findSimilarCustomers) return;
    var name = els.pvCustomer.value;
    document.getElementById('identity-choice').hidden = !identityNeeded(name);
    var similar = window.BolKhataLedger.findSimilarCustomers(ledger, name);
    els.dupHint.innerHTML = '';
    if (!similar.length) { els.dupHint.hidden = false;els.dupHint.textContent=els.lang.value==='hi-IN'?'यह नाम अलग ग्राहक के रूप में दर्ज होगा। अगर पुराना ग्राहक है, उसका खाते वाला नाम चुनें या वही नाम लिखें।':BT('New customer name. If this is an existing customer, select or enter their exact ledger name. Hindi and English spellings stay separate.');var select=document.createElement('select');select.setAttribute('aria-label',els.lang.value==='hi-IN'?'पुराना ग्राहक चुनें':BT('Choose existing customer'));var opt=document.createElement('option');opt.textContent=els.lang.value==='hi-IN'?'पुराना ग्राहक है? नाम चुनें':BT('Existing customer? Choose name');opt.value='';select.appendChild(opt);BolKhataLedger.listCustomers(ledger).forEach(function(n){var o=document.createElement('option');o.value=n;o.textContent=n;select.appendChild(o);});select.addEventListener('change',function(){if(!select.value)return;els.pvCustomer.value=select.value;refreshNameCheck(true);document.getElementById('identity-action').value='existing';updateReadback();renderDupHint();});els.dupHint.appendChild(select);return; }
    var span = document.createElement('span');
    span.textContent = BT('Possible existing customer - balances stay separate unless you pick one: ');
    els.dupHint.appendChild(span);
    similar.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = BT('Use "') + c + '"';
      b.addEventListener('click', function () {
        els.pvCustomer.value = c;refreshNameCheck(true);
        updateReadback();
        renderDupHint();
        els.pvCustomer.focus();
      });
      els.dupHint.appendChild(b);
    });
    els.dupHint.hidden = false;
  }

  // ---------- type: shown as a short summary; the explicit correction select stays collapsed until asked ----------
  var typeEditor=document.getElementById('pv-type-editor'),typeChange=document.getElementById('pv-type-change'),typeDisplay=document.getElementById('pv-type-display');
  function closeTypeEditor(){typeEditor.hidden=true;typeChange.setAttribute('aria-expanded','false');}
  function updateTypeDisplay(){var hi=els.lang.value==='hi-IN',amt=els.pvAmount.value,ok=/^\d+(?:\.\d{1,2})?$/.test(amt)&&Number(amt)>0&&isFinite(Number(amt)),credit=els.pvType.value==='credit';
    typeDisplay.textContent=(hi?(credit?'उधार':'जमा'):(credit?'Credit':'Money received'))+': '+(ok?'₹'+(Math.round(Number(amt)*100)/100).toFixed(2):'—');
    typeChange.textContent=hi?'बदलें':'Change';}
  typeChange.addEventListener('click',function(){var open=typeEditor.hidden;typeEditor.hidden=!open;typeChange.setAttribute('aria-expanded',String(open));if(open){try{els.pvType.focus();}catch(e){}}});
  // ---------- readback: always reflects the CURRENT edited fields ----------
  function updateIdentityEcho(){var sel=document.getElementById('identity-action'),out=document.getElementById('identity-selected');if(!sel||!out)return;var o=sel.options[sel.selectedIndex];out.textContent=o&&o.value?o.text:'';}
  document.getElementById('identity-action').addEventListener('change',updateIdentityEcho);
  els.lang.addEventListener('change',function(){setTimeout(updateIdentityEcho,0);});
  function updateReadback() {updateIdentityEcho();
    updateTypeDisplay();
    document.getElementById('pv-recorded-date').textContent=(els.lang.value==='hi-IN'?'दर्ज करने का समय: ':'Recording time: ')+recordedDate(new Date().toISOString())+(els.lang.value==='hi-IN'?'। आखिरी सेव पर सही समय दर्ज होगा।':' (exact time recorded at final Save).');
    var name = els.pvCustomer.value.trim() || '(naam khali)';
    if (document.getElementById('identity-action').value === 'separate') name += ' [' + (document.getElementById('identity-label').value.trim() || (els.lang.value==='hi-IN'?'लेबल जरूरी':'label required')) + ']';
    var amt = els.pvAmount.value;
    if(!/^\d+(?:\.\d{1,2})?$/.test(amt)||!(Number(amt)>0)||!isFinite(Number(amt))||Math.round(Number(amt)*100)>BolKhataParser.MAX_RUPEES*100){els.readback.textContent=els.lang.value==='hi-IN'?'रकम साफ नहीं है। सही रकम लिखें: शून्य से अधिक, अधिकतम दो दशमलव अंक और सीमा के भीतर। कुछ सेव नहीं हुआ।':BT('Amount is unclear. Enter a valid amount: above zero, at most two decimal places and within the limit. Nothing saved.');return;}
    var typeWord = els.pvType.value === 'credit' ? 'udhaar' : 'jama';
    var paise=Math.round(Number(amt)*100),isSeparate=document.getElementById('identity-action').value==='separate',before=isSeparate?0:balanceOfName(els.pvCustomer.value),after=before+(els.pvType.value==='credit'?paise:-paise),balance=(Math.abs(after)/100).toFixed(2),due=document.getElementById('pv-due-date').value;
    var hi=els.lang.value==='hi-IN',st=function(b){var x=money(b);return b>0?(hi?x+' रुपये ग्राहक से लेने हैं':'Rs'+x+' due from this customer'):b<0?(hi?'दुकान को '+x+' रुपये देने हैं':'shop owes Rs'+x):(hi?'हिसाब बराबर':'settled');};
    els.readback.textContent = hi ? name+': अभी '+st(before)+'। सेव के बाद: '+st(after)+'।' : name+': now '+st(before)+'. After saving: '+st(after)+'.';
  }

  function applyLanguage(){var tip=document.querySelector('#entry-section .voice-tip');if(tip)tip.textContent=els.lang.value==='hi-IN'?'यहां पैसे का लेन-देन लिखें: ग्राहक को उधार या ग्राहक से मिले पैसे। सामान खरीदने और मंगाने के लिए स्टॉक खोलें। हर एंट्री जांचें, फिर सेव करें।':'Record money here: credit given to a customer or money received. For products to buy or restock, open Stock. Check each transaction, then save.';var hi=els.lang.value==='hi-IN';document.documentElement.lang=hi?'hi':'en';var note=document.getElementById('save-note');if(note)note.textContent=hi?'सेव करें दबाने पर जांच स्क्रीन खुलेगी। अभी कुछ सेव नहीं हुआ। आखिर में "सही है, सेव करें" दबाने पर ही सेव होगा।':'Save opens a check screen. Nothing is saved yet. Only "Confirm and save" on the next step stores it.';var labels={'mic-btn':['लेन-देन बोलें','Speak a transaction'],'review-btn':['सेव करें','Save'],'confirm-btn':['सही है, सेव करें',BT('Confirm and save')],'cancel-btn':['रद्द करें','Cancel'],'back-btn':['वापस / बदलें','Back / Edit']};Object.keys(labels).forEach(function(id){document.getElementById(id).textContent=labels[id][hi?0:1];});document.querySelectorAll('[data-screen]').forEach(function(b){if(b.id==='ai-chip-link'||b.dataset.keepLabel)return;var _m=({home:['लेन-देन','Transactions'],ledger:['खाता','Ledger'],restock:['स्टॉक','Stock'],questions:['सवाल','Questions'],reminders:['रिमाइंडर','Reminders'],tools:['फोटो / बैकअप',BT('Photos / backup')],settings:['सेटिंग्स','Settings']})[b.dataset.screen];if(_m)b.textContent=_m[hi?0:1];});document.querySelector('#preview-section h2').textContent=hi?'सेव करने से पहले जांचें':BT('Check before saving');document.querySelector('.voice-tip').textContent=hi?'यहां पैसे का लेन-देन लिखें: ग्राहक को उधार या ग्राहक से मिले पैसे। सामान खरीदने और मंगाने के लिए स्टॉक खोलें। जांचें और बदलें, फिर आखिरी सेव करें।':'Record money here: credit given or money received. For products to buy or restock, open Stock. Check and edit the draft, then final Save. Nothing is recorded before Save.';var fields={'pv-customer':['ग्राहक ','Customer '],'pv-amount':['रकम (रुपये) ','Amount (Rs) '],'pv-due-date':['वापसी की सही तारीख (चाहें तो) ',BT('Promised payment date (optional) ')],'pv-type':['उधार या जमा ','Type ']};Object.keys(fields).forEach(function(id){var e=document.getElementById(id),t=e.parentNode.firstChild;if(t.nodeType===3)t.textContent=fields[id][hi?0:1];});els.pvType.options[0].textContent=hi?'उधार देना':BT('Udhaar (credit)');els.pvType.options[1].textContent=hi?'जमा, पैसे वापस मिले':BT('Jama (repayment)');document.querySelector('#account-section summary').textContent=hi?'अकाउंट और बैकअप खोलें':BT('Open account and backup');}
  applyLanguage();els.lang.addEventListener('change',applyLanguage);els.lang.addEventListener('change',function(){if(typePending)renderTypeChoice();if(namePending)renderNameChoice();if(dirPending)renderDirChoice();});
  els.lang.addEventListener('change',function(){updateReadback();render();});
  document.getElementById('pv-due-date').addEventListener('input', updateReadback);
  document.getElementById('identity-action').addEventListener('change', function(){clearBlock();updateReadback();});
  document.getElementById('identity-label').addEventListener('input', function(){clearBlock();updateReadback();});
  document.getElementById('entry-name-confirmed').addEventListener('change', clearBlock);

  // ---------- review / confirm ----------
  function showClarify(msg, actions, noSuffix) {
    els.clarify.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = msg + (actions && actions.length && !noSuffix ? (els.lang.value==='hi-IN'?' चुनें: ':' Pick one: ') : '');
    els.clarify.appendChild(span);
    (actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'clarify-pick';
      b.textContent = a.label;
      b.addEventListener('click', a.onPick);
      els.clarify.appendChild(b);
    });
    els.clarify.hidden = false;
    setStage('entry');clearBlock();
  }

  // Re-rendered from the stored sentence, so a language switch translates it without touching the text.
  function renderTypeChoice(){
    if(!typePending)return;var hi=els.lang.value==='hi-IN',pending=typePending;
    function pick(word){return function(){if(typePending!==pending)return;if(els.sentence.value!==pending.sentence){clearTypePending();els.clarify.hidden=true;els.clarify.replaceChildren();return;}typePending=null;els.sentence.value=pending.sentence+' '+word;review();};}
    showClarify(hi?'यह उधार देना है या ग्राहक से पैसे वापस मिले? एक चुनें, आगे जांच स्क्रीन खुलेगी। अभी कुछ सेव नहीं हुआ।':'Is this credit given or money received? Choose one to continue to the check screen. Nothing is saved yet.',[
      { label: hi?'उधार देना':BT('Udhaar (credit)'), onPick: pick('udhaar') },
      { label: hi?'जमा, पैसे वापस मिले':BT('Jama (repayment)'), onPick: pick('jama') }
    ],true);
  }
  // Direction chooser: the sentence does not say who gives money to whom (for example "X ko 500 dena hai"). The owner states what really
  // happened; "none of these" saves nothing. A payable ("I owe X") is never turned into a credit or a received payment on its own.
  function renderDirChoice(){
    if(!dirPending)return;var hi=els.lang.value==='hi-IN',pending=dirPending,n=displayName(pending.name),amt='₹'+money(pending.paise);
    function pick(direction){return function(){if(dirPending!==pending)return;if(els.sentence.value!==pending.sentence){clearTypePending();els.clarify.hidden=true;els.clarify.replaceChildren();return;}dirPending=null;handleResult(pending.sentence,BolKhataParser.parse(parseText(pending.sentence),BolKhataLedger.listCustomers(ledger),{direction:direction}),direction);};}
    function none(){if(dirPending!==pending)return;clearTypePending();els.clarify.hidden=true;els.clarify.replaceChildren();try{els.sentence.focus();}catch(e){}}
    showClarify(hi?'इस वाक्य से साफ नहीं कि पैसा किसने किसे दिया। आपके शब्दों से: ग्राहक '+n+', रकम '+amt+'। चुनें कि असल में क्या हुआ। अगर आपको '+n+' को पैसे देने हैं, तो BolKhata उसे यहां अलग से दर्ज नहीं करता; उधार या पैसे मिलने का विकल्प तभी चुनें जब वह सच में हुआ हो। अभी कुछ सेव नहीं हुआ।':'This sentence does not say who gives money to whom. From your words: customer '+n+', amount '+amt+'. Choose what actually happened. If you owe '+n+' money, BolKhata does not record that as a separate item here; choose a credit or received-money option only if it really happened. Nothing is saved yet.',[
      {label:hi?'उधार दिया: मैंने '+n+' को दिया; '+n+' से '+amt+' लेना बाकी':'Credit given (udhaar): I gave '+n+' '+amt+'; '+n+' owes me',onPick:pick('credit')},
      {label:hi?'पैसे मिले (जमा): '+n+' ने सच में मुझे '+amt+' दिए':'Money received (jama): '+n+' actually paid me '+amt,onPick:pick('repayment')},
      {label:hi?'इनमें से कोई नहीं (जैसे मुझे '+n+' को देना है): कुछ सेव न करें':'None of these (for example I owe '+n+'): save nothing',onPick:none}
    ],true);
  }
  var uncertainNameReview = false;
  function refreshNameCheck(reset) {
    if(reset)document.getElementById('entry-name-confirmed').checked=false;
    var hi=els.lang.value==='hi-IN';
    document.getElementById('entry-name-check').hidden=!uncertainNameReview;
    document.getElementById('entry-name-warning').textContent=hi?'पहचाने गए शब्द में Omi है। यह नाम का हिस्सा हो सकता है या “owes me” गलत सुना गया हो सकता है। ग्राहक का सही नाम नीचे लिखें या खाते से चुनें। अपने आप नाम नहीं बदला गया।':'The transcript includes Omi. It may be part of the name, or a misheard “owes me”. Check the customer field or choose their exact ledger name. No name was changed automatically.';
    document.getElementById('entry-name-confirm-label').textContent=hi?'मैंने नीचे ग्राहक का सही नाम जांच लिया है।':'I checked that this customer name is correct.';
  }
  function review() {
    typePending=null;namePending=null;dirPending=null;syncActions();
    clearBlock();
    uncertainNameReview=/(?:^|\s)omi(?:\s|$)/i.test(els.sentence.value);
    refreshNameCheck(true);
    els.clarify.hidden = true;
    if(draft&&draft.sentence===els.sentence.value){var keep=draft;draft=null;restoreDraft(keep);return;}
    draft=null;aiFilled=false;interpretSeq++;els.reviewBtn.disabled=false;(function(n){if(n){n.hidden=true;n.textContent='';}})(document.getElementById('interpret-status'));
    var text = els.sentence.value;
    var stockIntent=BolKhataParser.parseRestock(text,{requireRestockCue:true});
    var hasStockCue=stockIntent.intent&&stockIntent.intent.cues&&stockIntent.intent.cues.length;
    var moneyCue=/(?:^|\s)(?:udhaar|udhar|jama|credit|repayment|paid|received|owes?|उधार|जमा|दिए|दिये|दिया|चुकाया)(?:\s|$)/i.test(text);
    if(hasStockCue&&!moneyCue){var hi=els.lang.value==='hi-IN';showClarify(hi?'यह सामान की जरूरत लगती है। इसे स्टॉक में जांचें, लेन-देन में नहीं। कुछ सेव नहीं हुआ।':'This sounds like a product needed for stock, not a money transaction. Review it in Stock. Nothing saved.',[{label:hi?'स्टॉक में जांचें':'Review in Stock',onPick:function(){document.querySelector('[data-screen="restock"]').click();document.getElementById('stock-sentence').value=text;document.getElementById('stock-sentence').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('stock-review').click();}}]);return;}

    var localFlow=function(){handleResult(text, BolKhataParser.parse(parseText(text), BolKhataLedger.listCustomers(ledger)), null);};
    if(window.BolKhataInterpret&&BolKhataInterpret.enabled()){interpretFirst(text,localFlow);return;}
    localFlow();
  }
  // First Save with the optional AI reading switched on by the owner: one proposal request for THIS sentence only, then local checks decide. Never saves.
  var interpretSeq=0,aiFilled=false,accountEpoch=0,interpretCtl=null;
  // Drops any reading in flight (its answer is ignored even if the text later matches again) and aborts its request. Called on account load/lock,
  // language switch, screen change, cancel/back/edit and every input edit.
  function cancelInterpret(){interpretSeq++;if(interpretCtl){try{interpretCtl.abort();}catch(e){}interpretCtl=null;}aiFilled=false;els.reviewBtn.disabled=false;var st=document.getElementById('interpret-status');if(st){st.hidden=true;st.textContent='';}}
  function interpretFirst(text,localFlow){
    if(window.BolKhataAccountLocked){localFlow();return;}
    var seq=++interpretSeq,epoch=accountEpoch,hi=els.lang.value==='hi-IN',st=document.getElementById('interpret-status'),known=BolKhataLedger.listCustomers(ledger);
    var ctx={parse:function(t,k,o){return BolKhataParser.parse(parseText(t),k,o);},completion:function(t){return BolKhataParser.completionState(parseText(t));},known:known};
    // Refusals the model must not settle never leave the device: ask locally straight away.
    var pre=ctx.parse(text,known);if(!pre.ok&&BolKhataInterpret.ASSIST.indexOf(pre.reason)<0){localFlow();return;}
    els.reviewBtn.disabled=true;st.hidden=false;st.textContent=hi?'आपके शब्द पढ़े जा रहे हैं… कुछ सेव नहीं हुआ।':'Reading your words… nothing is saved.';
    interpretCtl=typeof AbortController==='function'?new AbortController():null;
    BolKhataInterpret.request(text,{signal:interpretCtl&&interpretCtl.signal}).then(function(server){
      if(seq!==interpretSeq)return;interpretCtl=null;els.reviewBtn.disabled=false;st.hidden=true;st.textContent='';
      if(epoch!==accountEpoch||window.BolKhataAccountLocked)return; // another account, or locked/signed out: this answer is not trusted
      if(els.sentence.value!==text||typePending||namePending||dirPending||!els.preview.hidden)return; // the owner moved on while it was thinking: drop the answer
      var d=BolKhataInterpret.decide(text,server,ctx);
      if(d.kind==='fill'){aiFilled=true;handleResult(text,{ok:true,intent:d.intent},null);return;}
      if(d.kind==='ask'){handleResult(text,{ok:false,reason:'ambiguous_direction'},null);return;}
      localFlow();
    });
  }
  function parseText(text){return text.replace(/(?:promised(?: on)?|due(?: on)?)?\s*\b\d{4}-\d{2}-\d{2}\b/gi, '');}
  // `direction` is set only when the owner explicitly picked credit/money-received after an ambiguous_direction refusal.
  function handleResult(text, result, direction) {
    if (!result.ok) {
      if (result.reason === 'no_type') {
        // Never guess udhaar vs jama: explicit pending state with only the two choices as next action.
        typePending = { sentence: text };
        renderTypeChoice();
        return;
      }
      if (result.reason === 'ambiguous_name' && result.candidates && result.candidates.length>1 && result.candidates.every(function(k){return ownKey(k);})) {
        var bases={};result.candidates.forEach(function(k){bases[baseOf(k)]=1;});
        var plain=BolKhataParser.parse(parseText(text),[],direction?{direction:direction}:undefined);
        if (Object.keys(bases).length===1 && !plain.ok && plain.reason==='ambiguous_direction' && !direction) {
          var dprobe=BolKhataParser.parse(parseText(text),[],{direction:'credit'});
          if(dprobe.ok){dirPending={sentence:text,name:Object.keys(bases)[0],paise:dprobe.intent.paise};renderDirChoice();return;}
        }
        if (Object.keys(bases).length===1 && plain.ok) {
          var gb=sameNameGroup(Object.keys(bases)[0]);namePending={sentence:text,paise:plain.intent.paise,type:plain.intent.type,base:Object.keys(bases)[0],candidates:gb?gb.keys:result.candidates.slice()};
          renderNameChoice();
          return;
        }
      }
      if (result.reason === 'ambiguous_direction') {
        // Read the customer and amount with a throw-away direction ONLY to show them; nothing is chosen or saved here.
        var probe = BolKhataParser.parse(parseText(text), BolKhataLedger.listCustomers(ledger), { direction: 'credit' });
        if (!probe.ok && probe.reason === 'ambiguous_name') probe = BolKhataParser.parse(parseText(text), [], { direction: 'credit' }); // same-name accounts are chosen after the direction
        if (probe.ok) { dirPending = { sentence: text, name: probe.intent.customer, paise: probe.intent.paise }; renderDirChoice(); return; }
      }
      var errors={no_amount:'रकम साफ नहीं है। सही रकम लिखें, शून्य से अधिक और 10 लाख रुपये तक।',no_customer:'ग्राहक का नाम लिखें।',not_completed:'यह ऐसा लगता है जो हुआ नहीं, बाद में होगा, या किसी शर्त पर है। कुछ दर्ज नहीं हुआ। उधार दिया या पैसे मिले, यानी हो चुका लेन-देन साफ लिखें।'};showClarify(els.lang.value==='hi-IN'?(errors[result.reason]||'बात साफ नहीं है। नाम, रकम और उधार या जमा साफ लिखें।')+' कुछ सेव नहीं हुआ।':result.detail+BT(' Nothing was saved.'));
      return;
    }
    var group=sameNameGroup(result.intent.customer);
    if(group){namePending={sentence:text,paise:result.intent.paise,type:result.intent.type,base:group.base,candidates:group.keys};renderNameChoice();return;}
    openConfirmation(text,result.intent,null);
  }

  // Shared by the normal path and the same-name chooser: same spoken text, date, amount and type; identity chosen explicitly or left blank.
  function showAiNote(on){var n=document.getElementById('pv-ai-note');if(!n)return;n.hidden=!on;n.textContent=on?(els.lang.value==='hi-IN'?'यह भरावट एक AI सुझाव से है। ग्राहक, रकम और लेन-देन का प्रकार जांचें और ज़रूरत हो तो बदलें। "सही है, सेव करें" दबाने तक कुछ सेव नहीं होगा।':'Filled from an AI suggestion. Check the customer, amount and direction and change anything wrong. Nothing is saved until you press "Confirm and save".'):'';}
  function openConfirmation(text,intent,pick){
    els.pvOriginal.textContent = text;
    showAiNote(aiFilled);aiFilled=false;
    var dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    document.getElementById('pv-due-date').value = dateMatch ? dateMatch[1] : '';
    document.getElementById('identity-action').value = '';
    document.getElementById('identity-label').value = '';
    identityKey = pick && pick.key ? pick.key : null;
    els.pvCustomer.value = intent.customer;
    els.pvAmount.value = (intent.paise / 100).toFixed(2);
    els.pvType.value = intent.type;closeTypeEditor();
    setStage('confirm');
    els.confirmBtn.disabled = false;
    renderDupHint();
    if(pick&&pick.identity)document.getElementById('identity-action').value=pick.identity;
    updateReadback();
    pendingSave = false;
    if(pick&&pick.identity==='separate'){try{document.getElementById('identity-label').focus();}catch(e){}}
  }
  // A typed base name that has labelled siblings (with or without a plain account) must be chosen explicitly, never auto-selected.
  function sameNameGroup(name){var n=normName(name);if(ownKey(n)&&baseOf(n)!==n)return null;var sib=labelledSiblings(n).sort(function(p,q){return p.localeCompare(q);});if(!sib.length)return null;return {base:n,keys:(ownKey(n)?[n]:[]).concat(sib)};}
  function balanceText(b,hi){var x=money(b);return b>0?(hi?x+' रुपये ग्राहक से लेने हैं':'Rs'+x+' due from this customer'):b<0?(hi?'दुकान को '+x+' रुपये देने हैं':'shop owes Rs'+x):(hi?'हिसाब बराबर':'settled');}
  function renderNameChoice(){
    if(!namePending)return;var hi=els.lang.value==='hi-IN',pending=namePending;
    function pick(key){return function(){if(namePending!==pending)return;if(els.sentence.value!==pending.sentence||!ownKey(key)){clearTypePending();els.clarify.hidden=true;els.clarify.replaceChildren();return;}namePending=null;openConfirmation(pending.sentence,{customer:key,paise:pending.paise,type:pending.type},{key:key,identity:'existing'});};}
    function fresh(){if(namePending!==pending)return;if(els.sentence.value!==pending.sentence){clearTypePending();els.clarify.hidden=true;els.clarify.replaceChildren();return;}namePending=null;openConfirmation(pending.sentence,{customer:pending.base,paise:pending.paise,type:pending.type},{identity:'separate'});}
    var acts=pending.candidates.map(function(k){return {label:k+' — '+balanceText(ledger.customers[k],hi),onPick:pick(k)};});
    acts.push({label:hi?'नया खाता: अलग लेबल के साथ':'New account: separate entry with its own label',onPick:fresh});
    showClarify(hi?'इस नाम के एक से ज़्यादा खाते हैं। इस एंट्री के लिए खाता चुनें, या नया खाता बनाएं। अभी कुछ सेव नहीं हुआ।':'This name matches more than one saved account. Choose the account for this entry, or start a New account. Nothing is saved yet.',acts,true);
  }

  // Progressive entry: exactly one of the entry panel and the confirmation panel is visible.
  var entrySection=document.getElementById('entry-section'),draft=null;
  var typePending=null,namePending=null,dirPending=null,saveNote=document.getElementById('save-note');
  // While a credit-or-receipt choice is pending the initial Save and its note are hidden, so the only next action is the choice.
  function syncActions(){var p=!!(typePending||namePending||dirPending);els.reviewBtn.hidden=p;if(saveNote)saveNote.hidden=p;}
  function setStage(stage){if(stage==='confirm'){typePending=null;namePending=null;dirPending=null;abortEntryVoice();}entrySection.hidden=stage==='confirm';els.preview.hidden=stage!=='confirm';syncActions();}
  function clearTypePending(){typePending=null;namePending=null;dirPending=null;syncActions();}
  // Entering confirmation invalidates any running transaction recognition so a late result cannot touch the draft; the mic is re-enabled for the next entry.
  function abortEntryVoice(){entryVoiceGeneration++;if(activeEntryRecognition){try{activeEntryRecognition.abort();}catch(e){}activeEntryRecognition=null;}els.micBtn.disabled=false;els.micStatus.textContent='';}
  function captureDraft(){return {ai:!document.getElementById('pv-ai-note').hidden,sentence:els.pvOriginal.textContent,customer:els.pvCustomer.value,amount:els.pvAmount.value,type:els.pvType.value,due:document.getElementById('pv-due-date').value,identityAction:document.getElementById('identity-action').value,identityLabel:document.getElementById('identity-label').value,identityKey:identityKey,nameChecked:document.getElementById('entry-name-confirmed').checked,uncertain:uncertainNameReview};}
  function restoreDraft(d){showAiNote(!!d.ai);clearBlock();els.clarify.hidden=true;uncertainNameReview=d.uncertain;els.pvOriginal.textContent=d.sentence;els.pvCustomer.value=d.customer;identityKey=d.identityKey||null;els.pvAmount.value=d.amount;els.pvType.value=d.type;closeTypeEditor();document.getElementById('pv-due-date').value=d.due;document.getElementById('identity-label').value=d.identityLabel;refreshNameCheck(false);document.getElementById('entry-name-confirmed').checked=d.nameChecked;renderDupHint();document.getElementById('identity-action').value=d.identityAction;setStage('confirm');els.confirmBtn.disabled=false;pendingSave=false;updateReadback();}
  function clearBlock(){var a=document.getElementById('confirm-error'),b=document.getElementById('identity-error');[a,b].forEach(function(n){if(n){n.hidden=true;n.textContent='';}});}
  // Visible, focused explanation when final Confirm is refused. Nothing is written on this path.
  function blockSave(en,hi,focusId,where){
    var msg=BT(en)+' '+BT('Nothing was saved.');
    clearBlock();
    var c=document.getElementById('confirm-error');if(c){c.textContent=msg;c.hidden=false;}
    var i=document.getElementById('identity-error');if(i&&where==='identity'){i.textContent=msg;i.hidden=false;}
    els.storageError.hidden=true;
    var f=document.getElementById(focusId);
    try{if(f){if(f.scrollIntoView)f.scrollIntoView({block:'center'});f.focus();}else if(c){c.focus();}}catch(e){}
    pendingSave=false;els.confirmBtn.disabled=false;
  }
  function confirmSave() {
    if(window.BolKhataAccountLocked){if(els.preview.hidden){showClarify(BT('Account is loading or signed out. Sign in before saving.'));}else{blockSave('Account is loading or signed out. Sign in before saving.',null,'confirm-btn','confirm');}return;}
    if (els.preview.hidden) return;
    if (pendingSave) return;           // double-click protection
    if(uncertainNameReview&&!document.getElementById('entry-name-confirmed').checked){blockSave('Check the customer name and tick the box to confirm it.',null,'entry-name-confirmed','name');return;}
    pendingSave = true;
    els.confirmBtn.disabled = true;

    if(!/^\d+(?:\.\d{1,2})?$/.test(els.pvAmount.value.trim())){blockSave('Enter rupees with at most two decimal places.',null,'pv-amount','confirm');return;}
    var rupees = Number(els.pvAmount.value);
    var paise = Math.round(rupees * 100);
    var intent = {
      customer: (identityKey&&els.pvCustomer.value===identityKey&&ownKey(identityKey))?identityKey:normName(els.pvCustomer.value),
      paise: paise,
      type: els.pvType.value,
      note: els.pvOriginal.textContent,
      dueDate: document.getElementById('pv-due-date').value
    };
    if (['__proto__','constructor','prototype'].includes(intent.customer) || !intent.customer || !Number.isInteger(paise) || paise <= 0 ||
        paise > BolKhataParser.MAX_RUPEES * 100) {
      blockSave('Edited values are not valid. Check customer and amount.',null,'pv-amount','confirm');
      return;
    }
    if (ownKey(intent.customer) || labelledSiblings(intent.customer).length) {
      var identityAction = document.getElementById('identity-action').value;
      if (!identityAction) { blockSave('Choose whether this is the existing customer or a separate person before saving (see the choice above).',null,'identity-action','identity'); return; }
      if (identityAction === 'existing' && !ownKey(intent.customer)) { blockSave('This name matches several saved accounts. Go back and pick one, or choose New account with a label.',null,'identity-action','identity'); return; }
      if (identityAction === 'separate') {
        var label = document.getElementById('identity-label').value.trim().toLowerCase().replace(/\s+/g,' ');
        if (!label) { blockSave('Type a label for the separate person (for example street 2).',null,'identity-label','identity'); return; }
        if (/[\[\]]/.test(label)) { blockSave('A label cannot contain [ or ]. Use letters, numbers or spaces.',null,'identity-label','identity'); return; }
        intent.customer += ' [' + label + ']';
        if (Object.prototype.hasOwnProperty.call(ledger.customers,intent.customer)) { blockSave('That labelled customer already exists. Choose Existing account with that full name, or use a different label.',null,'identity-label','identity'); return; }
      }
    }
    var beforeLedger = JSON.parse(JSON.stringify(ledger));
    var before = BolKhataLedger.balanceOf(ledger, intent.customer);
    var res = BolKhataLedger.applyEntry(ledger, intent);
    if (!res.ok) {
      showClarify(BT('Save failed: ') + res.error);
      pendingSave = false;els.confirmBtn.disabled=false;
      return;
    }
    if (!save()) {
      // Roll back the in-memory change so state never pretends to be saved.
      ledger = beforeLedger;
      render();
      pendingSave = false;els.confirmBtn.disabled=false;
      return;
    }
    draft=null;setStage('entry');clearBlock();
    els.sentence.value = '';
    document.dispatchEvent(new Event('bolkhata-updated'));
    render();
  }

  // ---------- voice: browser SpeechRecognition ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition,activeEntryRecognition=null,entryVoiceGeneration=0;
  els.lang.addEventListener('change',function(){entryVoiceGeneration++;if(activeEntryRecognition){try{activeEntryRecognition.abort();}catch(e){}activeEntryRecognition=null;}els.micBtn.disabled=false;els.micStatus.textContent='';});

  function dictateBrowser() {
    if (!SR) {
      els.micStatus.textContent = els.lang.value==='hi-IN'?'इस ब्राउज़र में माइक से लिखने की सुविधा नहीं है। टाइप करें या Flow इस्तेमाल करें।':'This browser has no built-in speech recognition. Type instead, or use Chrome/Edge.';
      return;
    }
    if(activeEntryRecognition)return;var rec = new SR(),voiceTurn=entryVoiceGeneration;activeEntryRecognition=rec;
    rec.lang = els.lang.value;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    els.micStatus.textContent = els.lang.value==='hi-IN'?'सुन रहे हैं…':'Listening (' + rec.lang + ')...';
    els.micBtn.disabled = true;
    rec.onresult = function (ev) {
      if(voiceTurn!==entryVoiceGeneration||window.BolKhataAccountLocked||!els.preview.hidden)return;
      var said = ev.results[0][0].transcript;
      abortEntryVoice();
      invalidateLedgerReview();
      els.sentence.value = said;
      els.micStatus.textContent = els.lang.value==='hi-IN'?'बात लिख ली। जांचें या बदलें, फिर "सेव करें" दबाएं। अभी कुछ सेव नहीं हुआ।':'Words written. Check or edit them, then press Save. Nothing is saved yet.';
    };
    rec.onerror = function (ev) {
      if(voiceTurn!==entryVoiceGeneration)return;
      els.micStatus.textContent = els.lang.value==='hi-IN'?'माइक में दिक्कत: '+ev.error+'। टाइप करें।':'Mic error: ' + ev.error + '. Type instead.';
    };
    rec.onend = function () { if(activeEntryRecognition===rec)activeEntryRecognition=null;els.micBtn.disabled = false; };
    try { rec.start(); } catch (e) {
      activeEntryRecognition=null;
      els.micStatus.textContent = els.lang.value==='hi-IN'?'माइक चालू नहीं हुआ। टाइप करें या Flow इस्तेमाल करें।':'Mic failed to start: ' + e.message;
      els.micBtn.disabled = false;
    }
  }

  function onMic() {
    dictateBrowser();
  }

  // ---------- wire up ----------
  els.reviewBtn.addEventListener('click', review);
  els.pvCustomer.addEventListener('input', function () { clearBlock();identityKey=null;document.getElementById('identity-action').value = ''; refreshNameCheck(true); updateReadback(); renderDupHint(); });
  els.lang.addEventListener('change',function(){refreshNameCheck(false);});
  els.pvAmount.addEventListener('input', updateReadback);
  els.pvType.addEventListener('change', function(){updateReadback();closeTypeEditor();try{typeChange.focus();}catch(e){}});
  function invalidateLedgerReview(){cancelInterpret();typePending=null;namePending=null;dirPending=null;setStage('entry');els.clarify.hidden=true;els.clarify.replaceChildren();pendingSave=false;els.confirmBtn.disabled=false;}els.sentence.addEventListener('input',invalidateLedgerReview);
  els.confirmBtn.addEventListener('click', confirmSave);
  els.lang.addEventListener('change',function(){cancelInterpret();var n=document.getElementById('pv-ai-note');if(n&&!n.hidden)showAiNote(true);});
  document.querySelectorAll('[data-screen]').forEach(function(b){b.addEventListener('click',cancelInterpret);});window.addEventListener('popstate',cancelInterpret);window.addEventListener('hashchange',cancelInterpret);
  els.cancelBtn.addEventListener('click', function () { cancelInterpret();draft=null;setStage('entry');clearBlock(); });
  document.getElementById('back-btn').addEventListener('click', function () { cancelInterpret();if(els.preview.hidden)return;draft=captureDraft();setStage('entry');clearBlock();els.clarify.hidden=true;try{els.sentence.focus();}catch(e){} });
  els.micBtn.addEventListener('click', onMic);
  els.undoBtn.addEventListener('click', function () {if(window.BolKhataAccountLocked)return;
    var beforeUndo = JSON.parse(JSON.stringify(ledger));
    var res = BolKhataLedger.undoLast(ledger);
    if (!res.ok) { showClarify(BT('Nothing to undo.')); return; }
    if (!save()) ledger = beforeUndo;
    render();
    document.dispatchEvent(new Event('bolkhata-updated'));
  });

  document.addEventListener('bolkhata-account-loaded',function(){accountEpoch++;cancelInterpret();entryVoiceGeneration++;if(activeEntryRecognition){try{activeEntryRecognition.abort();}catch(e){}activeEntryRecognition=null;}els.micBtn.disabled=false;ledger=BolKhataLedger.createLedger();load();draft=null;setStage('entry');els.clarify.hidden=true;els.sentence.value='';render();});
  document.addEventListener('bolkhata-language-render',function(){render();if(!els.preview.hidden){updateReadback();renderDupHint();}});
  document.addEventListener('bolkhata-discard-drafts',function(){abortEntryVoice();invalidateLedgerReview();draft=null;els.sentence.value='';['pv-customer','pv-amount','pv-due-date'].forEach(function(id){document.getElementById(id).value='';});});
  load();
  render(); // a new install starts EMPTY: no sample ledger is ever injected
})();
