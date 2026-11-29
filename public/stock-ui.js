var BT=window.BolKhataText||function(s){return s;};
(function () {
  'use strict';
  var M = window.BolKhataStock, KEY = 'bolkhata-stock-v1';
  var store = M.createStore(), draftOpen = false, saving = false, reviewIssues=[], reviewBase={}, reviewedEdits={},reviewModified={},reviewLast={},corruptStock=false;
  function el(id) { return document.getElementById(id); }
  function status(s) { el('stock-status').textContent = BT(s); }
  // Progressive entry like Len Den: exactly one of the input panel and the confirmation is visible.
  var stockDraft=null;
  function setStage(stage){var conf=stage==='confirm';var aiNote=document.getElementById('stock-ai-note');if(aiNote){aiNote.hidden=true;aiNote.textContent='';}el('stock-entry').hidden=conf;el('stock-preview').hidden=!conf;if(conf)document.dispatchEvent(new Event('bolkhata-stock-confirm-open'));}
  function kindNote(d){var hi=el('lang').value==='hi-IN',k=d.kind;return k==='stockout'?(hi?'इससे ज़रूरत का सामान आपकी खरीदारी की सूची में जुड़ेगा। यह खरीदा हुआ स्टॉक नहीं है और किसी सप्लायर को ऑर्डर नहीं जाएगा।':'This adds a needed item to your shopping list. It is not purchased stock and no supplier order is placed.'):k==='request'?(hi?'इससे दर्ज होगा कि ग्राहकों ने यह ब्रांड मांगा। यह खरीदा हुआ स्टॉक नहीं है और किसी सप्लायर को ऑर्डर नहीं जाएगा।':'This records that customers asked for a brand. It is not purchased stock and no supplier order is placed.'):(hi?'चुनें कि यह क्या है: ज़रूरत का सामान या ग्राहक की ब्रांड मांग।':'Choose what this entry is: a needed item or a customer brand request.');}
  function entryHelp(){el('stock-kind-help').textContent=el('lang').value==='hi-IN'?'एक नोट बोलें या लिखें। \"बिस्कुट खत्म\" से ज़रूरत का सामान खरीदारी की सूची में जुड़ता है। \"3 ग्राहकों ने ABC ब्रांड मांगा\" से ग्राहक की ब्रांड मांग दर्ज होती है। इससे खरीदा हुआ स्टॉक नहीं गिना जाता और सप्लायर को ऑर्डर नहीं जाता। अगली स्क्रीन पर पुष्टि करने तक कुछ सेव नहीं होता।':'Say or type one note. \"Biscuits khatam\" adds a needed item to your shopping list. \"3 customers asked for ABC brand\" records a customer brand request. Neither counts purchased stock or places a supplier order. Nothing is saved until you confirm on the next screen.';}
  entryHelp();el('stock-help-details').hidden=true;
  function loadStock(){corruptStock=false;store=M.createStore();try{var raw=localStorage.getItem(KEY);if(!raw)return;var old=JSON.parse(raw);if(!old||!Array.isArray(old.items)||!Array.isArray(old.requests)||!Number.isInteger(old.nextId)||old.nextId<1||old.items.concat(old.requests).some(function(r){return !r||typeof r.item!=='string'||typeof r.brand!=='string'||!Number.isInteger(r.id);}))throw Error('Invalid stock structure');store=old;}catch(e){corruptStock=true;status(BT('Saved stock cannot be read. Existing data will not be overwritten: ')+e.message);}}loadStock();
  // Optional pack-size shortcuts. The text field remains authoritative for exact/custom sizes.
  var packChoice=document.createElement('select');packChoice.id='stock-pack-choice';
  [['',''],['regular',''],['small',''],['medium',''],['large',''],['custom','']].forEach(function(row){var o=document.createElement('option');o.value=row[0];packChoice.appendChild(o);});el('stock-pack').before(packChoice);
  function packLabels(){var hi=el('lang').value==='hi-IN',labels=hi?['आकार चुनें (चाहें तो)','रेगुलर','छोटा','मध्यम','बड़ा','सही माप / अन्य']:['Choose size (optional)','Regular','Small','Medium','Large','Exact size / other'];Array.prototype.forEach.call(packChoice.options,function(o,i){o.textContent=labels[i];});packChoice.setAttribute('aria-label',hi?'पैक का आकार चुनें':'Choose pack size');el('stock-pack').setAttribute('aria-label',hi?'पैक का सही माप या अन्य आकार':'Exact pack size or other size');}
  function syncPackChoice(){var v=el('stock-pack').value.trim().toLowerCase();packChoice.value=['regular','small','medium','large'].indexOf(v)>=0?v:v?'custom':'';el('stock-pack').hidden=packChoice.value!=='custom';}
  packChoice.addEventListener('change',function(){var v=packChoice.value;el('stock-pack').value=v==='custom'?'':v;el('stock-pack').dispatchEvent(new Event('input',{bubbles:true}));if(v==='custom'){packChoice.value='custom';el('stock-pack').hidden=false;el('stock-pack').focus();}});
  el('stock-pack').addEventListener('input',syncPackChoice);el('lang').addEventListener('change',packLabels);document.addEventListener('bolkhata-language-render',packLabels);document.addEventListener('bolkhata-account-loaded',function(){packChoice.value='';el('stock-pack').hidden=true;});packLabels();syncPackChoice();
  function fields() { return { kind: el('stock-kind').value, item: el('stock-item').value, brand: el('stock-brand').value, pack: el('stock-pack').value, quantity: el('stock-quantity').value, count: el('stock-count').value, note: el('stock-sentence').value }; }
  function readback() {
    syncPackChoice();
    var d = fields();var countLabel=el('stock-count').closest('label');if(countLabel)countLabel.hidden=d.kind!=='request';var qtyLabel=el('stock-quantity').closest('label');if(qtyLabel)qtyLabel.hidden=d.kind==='request';
    el('stock-kind-note').textContent=kindNote(d);
    el('stock-readback').textContent = d.kind === 'stockout' ? BT('Restock: ') + (d.item || BT('(item required)')) + BT(' | Brand: ') + (d.brand || BT('not specified')) + BT(' | Pack: ') + (d.pack || BT('not specified')) + BT(' | Order quantity: ') + (d.quantity || BT('not specified')) : BT('Requested brand: ') + (d.brand || BT('(brand required)')) + BT(' | Item: ') + (d.item || BT('not specified')) + BT(' | Pack: ') + (d.pack || BT('not specified')) + BT(' | Requests to add: ') + d.count;
  }
  var selectedItems=new Set(),draftQuantities=new Map();
  function bulkChanged(){document.dispatchEvent(new Event('bolkhata-bulk-changed'));}
  window.BolKhataSelectedRestock=function(){return store.items.filter(function(r){return !r.done&&selectedItems.has(r.id);}).map(function(r){return Object.assign({},r,{_sourceQuantity:r.quantity,quantity:draftQuantities.has(r.id)?draftQuantities.get(r.id):r.quantity});});};
  function render() {
    var hi=el('lang').value==='hi-IN';
    el('stock-add-another').textContent=hi?'एक और सामान जोड़ें':'Add another product';
    el('restock-list-title').textContent=hi?'खरीदारी की सूची':'Shopping list';
    el('stock-select-all').textContent=hi?'सभी बाकी सामान चुनें':'Select all pending';el('stock-select-none').textContent=hi?'चयन हटाएं':'Clear selection';
    var pendingIds=new Set(store.items.filter(function(r){return !r.done;}).map(function(r){return r.id;}));selectedItems.forEach(function(id){if(!pendingIds.has(id)){selectedItems.delete(id);draftQuantities.delete(id);}});
    el('stock-selection-count').textContent=hi?selectedItems.size+' सामान चुने हैं।':selectedItems.size+' products selected.';
    el('stock-list').replaceChildren();
    store.items.forEach(function (r) {
      var li = document.createElement('li'), text = document.createElement('span'), b = document.createElement('button');
      text.textContent = [r.item, r.brand, r.pack, r.quantity].filter(Boolean).join(' | ') + (r.done ? BT(' [done] ') : BT(' [pending] '));
      b.type = 'button'; b.textContent = r.done ? BT('Reopen') : BT('Mark done');
      b.addEventListener('click', function () {
        var copy = JSON.parse(JSON.stringify(store)); M.markDone(copy, r.id, !r.done);
        if(corruptStock){status(BT('Recover unreadable stock before saving.'));return;}if(window.BolKhataAccountLocked){status(BT('Sign in before saving.'));return;}try { localStorage.setItem(KEY, JSON.stringify(copy)); store = copy; render();document.dispatchEvent(new Event('bolkhata-updated')); status(BT('Restock status saved.')); } catch (e) { status(BT('Save failed. Status unchanged: ') + e.message); }
      });
      li.appendChild(text);
      li.appendChild(b);el('stock-list').appendChild(li);
    });
    el('brand-list').replaceChildren();
    M.topRequests(store).forEach(function (r) { var li = document.createElement('li'); li.textContent = r.brand + (r.item ? ' / ' + r.item : '') + (r.pack ? ' / ' + r.pack : '') + ' : ' + r.count + BT(' requests'); el('brand-list').appendChild(li); });
    if (!store.items.length) el('stock-list').textContent = BT('No stockouts recorded.');
    if (!store.requests.length) el('brand-list').textContent = BT('No brand requests recorded.');
  }
  el('stock-select-all').addEventListener('click',function(){store.items.filter(function(r){return !r.done;}).forEach(function(r){selectedItems.add(r.id);});render();bulkChanged();});
  el('stock-select-none').addEventListener('click',function(){selectedItems.clear();draftQuantities.clear();render();bulkChanged();});
  var choiceBox=document.createElement('div');choiceBox.id='stock-review-choices';el('stock-readback').after(choiceBox);
  function showReviewChoices(){choiceBox.replaceChildren();reviewIssues.forEach(function(issue){var message=document.createElement('p');message.textContent=BT(issue.detail);choiceBox.appendChild(message);(issue.options||[]).forEach(function(value){var display=typeof value==='object'&&value?String(value.count!==undefined?value.count:value.size!==undefined?value.size:'')+(value.unit?' '+value.unit:''):String(value);var b=document.createElement('button');b.type='button';b.textContent=BT(display);b.style.margin='4px';b.addEventListener('click',function(){var k=(issue.fields||[])[0];if(k&&el('stock-'+k)){el('stock-'+k).value=display;reviewedEdits[k]=true;reviewLast[k]=display;readback();}});choiceBox.appendChild(b);});(issue.fields||[]).forEach(function(k){if(k!=='pack'&&k!=='quantity')return;var nb=document.createElement('button');nb.type='button';nb.textContent=BT('Leave ')+BT(k)+BT(' unspecified');nb.style.margin='4px';nb.addEventListener('click',function(){el('stock-'+k).value='';reviewedEdits[k]=true;reviewLast[k]='';readback();});choiceBox.appendChild(nb);});});}
  function fieldResolved(k,d){if(reviewedEdits[k])return true;var v=String(d[k]===undefined?'':d[k]).trim();if(!v)return false;if(k==='count'&&!(Number.isSafeInteger(Number(v))&&Number(v)>=1&&Number(v)<=1000000))return false;return v!==String(reviewBase[k]||'').trim()||(k==='count'&&!!reviewModified[k]);}
  function restoreStockDraft(d){Object.keys(d.fields).forEach(function(k){el('stock-'+k).value=d.fields[k];});reviewIssues=d.reviewIssues;reviewBase=d.reviewBase;reviewedEdits=d.reviewedEdits;reviewModified=d.reviewModified;reviewLast=d.reviewLast;showReviewChoices();draftOpen=true;saving=false;el('stock-save').disabled=false;setStage('confirm');showStockAiNote(!!d.ai);readback();status(el('lang').value==='hi-IN'?'आपका ड्राफ्ट वैसा ही है। जांचकर पुष्टि करें।':'Your draft is restored as you left it. Check it, then confirm.');}
  function captureStockDraft(){return {ai:!el('stock-ai-note').hidden,sentence:el('stock-sentence').value,fields:{kind:el('stock-kind').value,item:el('stock-item').value,brand:el('stock-brand').value,pack:el('stock-pack').value,quantity:el('stock-quantity').value,count:el('stock-count').value},reviewIssues:reviewIssues.slice(),reviewBase:Object.assign({},reviewBase),reviewedEdits:Object.assign({},reviewedEdits),reviewModified:Object.assign({},reviewModified),reviewLast:Object.assign({},reviewLast)};}
  el('stock-review').addEventListener('click', function () {
    if(!el('stock-sentence').value.trim()){status(el('lang').value==='hi-IN'?'पहले स्टॉक या ब्रांड का नोट बोलें या लिखें। कुछ सेव नहीं हुआ।':'Say or type a stock or brand note first. Nothing saved.');return;}
    if(stockDraft&&stockDraft.sentence===el('stock-sentence').value){var keep=stockDraft;stockDraft=null;restoreStockDraft(keep);return;}
    stockDraft=null;
    var known=store.items.concat(store.requests).map(function(r){return r.brand;}).filter(Boolean);var p = M.draft ? M.draft(el('stock-sentence').value,{knownBrands:known}) : {ok:false,detail:BT('Enter the stock details below.')};
    var SI=window.BolKhataStockIntent,I=window.BolKhataInterpret;
    // Opted in (per-device switch): the AI reading is asked on the FIRST review of every note, not only when the local parser fails, because the local parser can
    // fill a plausible-looking but wrong item. The one exception is a note with BOTH a stockout and a customer-request cue: that is a real ambiguity the owner settles locally.
    var bothCues=(p.review||[]).some(function(x){return x.reason==='kind_unclear'&&/Both stockout and customer request/.test(x.detail||'');});
    if(SI&&I&&I.enabled()&&!window.BolKhataAccountLocked&&p.reason!=='parser_unavailable'&&!bothCues){interpretStock(el('stock-sentence').value,p);return;}
    applyDraftResult(p,false);
  });
  function showStockAiNote(ai){var note=el('stock-ai-note');if(note){note.hidden=!ai;note.textContent=ai?(el('lang').value==='hi-IN'?'यह भरावट एक AI सुझाव से है। हर खाना जांचें और ज़रूरत हो तो बदलें। \"'+(el('lang').value==='hi-IN'?'सही है, जोड़ें':'Confirm and add')+'\" दबाने तक कुछ जुड़ेगा नहीं।':'Filled from an AI suggestion. Check every field and change anything wrong. Nothing is added until you press \"'+(el('lang').value==='hi-IN'?'सही है, जोड़ें':'Confirm and add')+'\".'):'';}}
  // Fills the existing editable fields from a draft result (local parser, or a locally re-validated AI proposal) and opens the review. Never saves.
  function applyDraftResult(p,ai){
    var d=p.draft;
    if (d) { ['kind','item','brand','pack','quantity','count'].forEach(function (k) { el('stock-' + k).value = d[k]===undefined?(k==='count'?'1':''):d[k]; }); status(p.ok?BT('Review every field. Missing pack or quantity stays unspecified, not inferred.'):p.detail+BT(' Review and correct the highlighted details before confirming.')); }
    else { ['item','brand','pack','quantity'].forEach(function (k) { el('stock-' + k).value = ''; }); el('stock-kind').value = ''; el('stock-count').value = '1'; status(p.detail); }
    reviewIssues=(p.review||[]).slice();if(d&&d.brand&&/^(?:shop|शॉप)$/i.test(d.item.trim()))reviewIssues.push({fields:['item'],reason:'recognition_check',detail:BT('The product was heard as shop. Correct it below, or choose the heard word to confirm it. Nothing is saved yet.'),options:[d.item]});reviewBase=fields();reviewedEdits={};reviewModified={};reviewLast=fields();showReviewChoices();draftOpen = true; saving = false; el('stock-save').disabled = false; setStage('confirm'); readback();
    showStockAiNote(ai);
  }
  // Optional AI reading of a stock note the local parser could not read at all. One note goes out; a locally re-validated proposal only fills the editable fields.
  var stockSeq=0;function cancelStockReading(){stockSeq++;var n=el('stock-ai-note');if(n&&el('stock-preview').hidden){n.hidden=true;n.textContent='';}el('stock-review').disabled=false;}
  el('lang').addEventListener('change',cancelStockReading);el('lang').addEventListener('change',function(){var n=el('stock-ai-note');if(n&&!n.hidden)showStockAiNote(true);});document.addEventListener('bolkhata-account-loaded',cancelStockReading);document.querySelectorAll('[data-screen]').forEach(function(b){b.addEventListener('click',cancelStockReading);});el('stock-back').addEventListener('click',cancelStockReading);
  function interpretStock(text,p){
    var SI=window.BolKhataStockIntent,I=window.BolKhataInterpret,hi=el('lang').value==='hi-IN',lang=el('lang').value,seq=++stockSeq;
    el('stock-review').disabled=true;status(hi?'आपका नोट पढ़ा जा रहा है… कुछ सेव नहीं हुआ।':'Reading your note… nothing is saved.');
    I.request(text,{kind:'stock'}).then(function(server){
      if(seq!==stockSeq)return;el('stock-review').disabled=false;
      if(el('stock-sentence').value!==text||el('lang').value!==lang||window.BolKhataAccountLocked||!el('stock-preview').hidden)return;
      var r=SI.decide(text,server,{validate:function(d){return M.validate(d);}});
      // the AI answered but asked, or proposed something that fails the local checks: never fall back to the local parse as if it were valid. Empty manual fields only.
      var aiAnswered=!!server&&server.ok===true&&(server.decision==='ask'||server.decision==='propose');
      function manual(){applyDraftResult({ok:false,reason:'needs_review',detail:hi?'AI इस नोट को सुरक्षित रूप से नहीं पढ़ सका (एक से ज़्यादा सामान या साफ नहीं)। नीचे खाने खुद भरें। कुछ सेव नहीं हुआ।':'The AI reading could not read this note safely (more than one product, or not clear). Fill the fields yourself below. Nothing is saved.',review:[]},false);}
      if(r.kind==='fill'){
        if(p&&p.ok&&p.draft&&!SI.agrees(p.draft,r.draft)){manual();return;} // the app\'s own clear reading and the AI disagree: ask, do not pick
        applyDraftResult({ok:true,draft:r.draft,review:[],warnings:[]},true);return;
      }
      if(aiAnswered){manual();return;}
      // service off, signed out, failed or slow: the app's own reading, as it always was, with an honest note
      applyDraftResult(p,false);
      el('stock-status').textContent+=' '+(hi?'AI पढ़ना उपलब्ध नहीं था, इसलिए सिर्फ ऐप का अपना पढ़ना दिख रहा है। हर खाना जांचें।':'The AI reading was not available, so only the app\'s own reading is shown. Check every field.');
    });
  }
  document.addEventListener('bolkhata-photo-stock-draft',function(event){if(window.BolKhataAccountLocked)return;var d=event.detail;if(!d||!d.brand||!d.item||!/^\d+$/.test(d.quantity)||Number(d.quantity)<1||Number(d.quantity)>500)return;el('stock-sentence').value=d.note;el('stock-kind').value='stockout';el('stock-item').value=d.item;el('stock-brand').value=d.brand;el('stock-pack').value='';el('stock-quantity').value=d.quantity;el('stock-count').value='1';reviewIssues=[];reviewBase=fields();reviewedEdits={};reviewModified={};reviewLast=fields();choiceBox.replaceChildren();draftOpen=true;saving=false;el('stock-save').disabled=false;stockDraft=null;setStage('confirm');readback();status(BT('Photo draft only. Check brand, product and manual quantity, then confirm to save. No price or pack size imported.'));});
  el('stock-save').addEventListener('click', function () {
    if(corruptStock){status(BT('Recover unreadable stock before saving.'));return;}if (!draftOpen || saving) return;
    var d = fields();var multi=reviewIssues.find(function(issue){return issue.reason==='multiple_items';});if(multi&&(multi.options||[]).indexOf(d.item)<0){status(BT('Choose one heard item, or cancel and dictate one item. A merged item cannot be saved.'));return;}if(reviewIssues.some(function(issue){return !(issue.fields||[]).some(function(k){return fieldResolved(k,d);});})){status(BT('Review needs correction. Pick an option or type a value for the unclear field. An untouched guess cannot be saved.'));return;}var numericQty=String(d.quantity||'').trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);if(numericQty){var qn=Number(numericQty[1]),qu=numericQty[2].toLowerCase();if(qn<=0||qn>500||(!/^(?:kg|kgs|kilo|g|gm|grams?|ml|l|litres?|liters?|dozen)$/.test(qu)&&!Number.isInteger(qn))){status(BT('Order quantity is unclear or out of range. Enter a positive whole count, or an explicit measured quantity.'));return;}}var err = M.validate(d); if (err) { status(err); return; }
    saving = true; el('stock-save').disabled = true;
    var copy = JSON.parse(JSON.stringify(store)), result = M.add(copy, d);
    if(window.BolKhataAccountLocked){saving=false;el('stock-save').disabled=false;status(BT('Sign in before saving.'));return;}try { localStorage.setItem(KEY, JSON.stringify(copy)); store = copy; draftOpen = false; stockDraft=null; reviewIssues=[];reviewedEdits={};reviewModified={};reviewBase={};reviewLast={};choiceBox.replaceChildren();el('stock-sentence').value='';['item','brand','pack','quantity'].forEach(function(k){el('stock-'+k).value='';});el('stock-kind').value='';el('stock-count').value='1';el('stock-readback').textContent='';el('stock-kind-note').textContent='';setStage('entry'); el('stock-add-another').hidden=true; render();document.dispatchEvent(new Event('bolkhata-updated')); status(BT('Confirmed and saved. No supplier was contacted.')); }
    catch (e) { saving = false; el('stock-save').disabled = false; status(BT('Save failed. Nothing added: ') + e.message); }
  });
  el('stock-add-another').addEventListener('click',function(){el('stock-add-another').hidden=true;draftOpen=false;saving=false;reviewIssues=[];reviewedEdits={};reviewModified={};reviewBase={};reviewLast={};choiceBox.replaceChildren();el('stock-preview').hidden=true;el('stock-sentence').value='';['item','brand','pack','quantity'].forEach(function(k){el('stock-'+k).value='';});el('stock-kind').value='';el('stock-count').value='1';el('stock-readback').textContent='';status(el('lang').value==='hi-IN'?'अगला सामान बोलें या लिखें। पिछला सामान नीचे सूची में है।':'Say or type the next product. Your saved products remain in the list below.');el('stock-sentence').focus();});
  el('stock-sentence').addEventListener('input',function(){cancelStockReading();el('stock-add-another').hidden=true;draftOpen=false;setStage('entry');status(BT('Stock note changed. Review it again before saving.'));});
  el('stock-cancel').addEventListener('click', function () { cancelStockReading();draftOpen=false;stockDraft=null;saving=false;reviewIssues=[];reviewedEdits={};reviewModified={};reviewBase={};reviewLast={};choiceBox.replaceChildren();el('stock-sentence').value='';['item','brand','pack','quantity'].forEach(function(k){el('stock-'+k).value='';});el('stock-kind').value='';el('stock-count').value='1';packChoice.value='';el('stock-readback').textContent='';el('stock-kind-note').textContent='';el('stock-save').disabled=false;el('stock-add-another').hidden=true;setStage('entry');status('');try{el('stock-sentence').focus();}catch(e){} });
  el('stock-back').addEventListener('click',function(){if(el('stock-preview').hidden)return;stockDraft=captureStockDraft();draftOpen=false;setStage('entry');status(el('lang').value==='hi-IN'?'वापस आए। नोट बदलें, या वही नोट रखकर फिर जांचें। कुछ सेव नहीं हुआ।':'Back to the note. Change it, or keep it and review again. Nothing saved.');try{el('stock-sentence').focus();}catch(e){}});
  ['kind','item','brand','pack','quantity','count'].forEach(function (k) { function edited(){var v=el('stock-'+k).value;if(v!==reviewLast[k]){reviewLast[k]=v;if(v!==reviewBase[k])reviewModified[k]=true;}readback();}el('stock-' + k).addEventListener('input', edited); el('stock-' + k).addEventListener('change', edited); });
  document.addEventListener('bolkhata-discard-drafts',function(){el('stock-cancel').click();});
  document.addEventListener('bolkhata-account-loaded',function(){selectedItems.clear();draftQuantities.clear();el('stock-add-another').hidden=true;loadStock();draftOpen=false;reviewIssues=[];reviewedEdits={};reviewModified={};choiceBox.replaceChildren();el('stock-sentence').value='';if(!corruptStock)el('stock-status').textContent='';el('stock-readback').textContent='';['item','brand','pack','quantity'].forEach(function(k){el('stock-'+k).value='';});stockDraft=null;setStage('entry');render();});
  document.addEventListener('bolkhata-language-render',function(){entryHelp();render();if(!el('stock-preview').hidden)readback();});
  el('lang').addEventListener('change',function(){entryHelp();if(!el('stock-preview').hidden)readback();});
  render();
})();

