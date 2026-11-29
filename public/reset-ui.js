// Settings: clear ONLY the ledger and stock on this device, behind a visible confirmation. Nothing happens on load; a new install is simply empty.
// Never touched: login/account, reminders (owner and payment), voice/AI/language settings, and any budget. Payment reminders refer to ledger customers, so while any exist
// the reset is blocked with a way forward (remove them first on the Reminders screen) instead of leaving them pointing at nothing or deleting them silently.
// The two-key write is transactional as far as browser storage allows: both originals are captured first and restored if either write fails; the cloud-save event is only
// sent after BOTH writes succeed; if even the rollback fails the error says exactly that. Unreadable or oddly shaped stored data is never erased.
// Account mode: the real sync engine (window.BolKhataAutoAccount.engine, the same one that uploads edits) is read for a truthful state: pending / uploaded / conflict.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KEYS = { ledger: 'bolkhata-ledger-v1', stock: 'bolkhata-stock-v1', pay: 'bolkhata-payment-reminders-v1' };
  var EMPTY_LEDGER = JSON.stringify({ customers: {}, history: [], seq: 0 }), EMPTY_STOCK = JSON.stringify({ nextId: 1, items: [], requests: [] });
  var T = {
    'en-IN': {
      title: 'Clear ledger and stock', help: 'Starts again with an empty ledger and an empty stock list on this device: all customers, balances, entries, stock items and brand requests are removed. Your login account, reminders and settings are not touched. This cannot be undone.',
      open: 'Clear ledger and stock…', confirm: 'Yes, clear ledger and stock', cancel: 'Cancel', openReminders: 'Open Reminders', openAccount: 'Open account and backup', retry: 'Retry upload',
      summary: function (c, e, s, r) { return 'This will remove ' + c + ' customer(s), ' + e + ' ledger entr' + (e === 1 ? 'y' : 'ies') + ', ' + s + ' stock item(s) and ' + r + ' brand request(s) from this device.'; },
      account: 'This shop is saved in your online account. The cleared ledger and stock will be uploaded. Until that upload finishes, the old online copy still exists and could come back if this page is closed or the upload fails. Watch the status below.',
      blockedPay: function (n) { return n + ' payment reminder(s) refer to customers in this ledger. Nothing was cleared. Remove those payment reminders on the Reminders screen first, then come back; or keep your ledger.'; },
      blockedConflict: 'Your account has an unresolved sync conflict, so nothing was cleared. Resolve it first under Photos / backup, then come back.',
      locked: 'Sign in first. Nothing was changed.', opening: 'Your account is still opening. Try again in a moment. Nothing was changed.',
      unreadable: 'Saved records cannot be read or have an unexpected shape, so nothing was cleared and nothing was changed.', empty: 'The ledger and stock are already empty. Nothing was changed.',
      changed: 'Your records changed while this question was open. Nothing was cleared; review and try again.',
      failedSafe: 'Could not clear: the browser would not save the change. Your ledger and stock were put back exactly as they were. Nothing was changed and nothing was sent to your account.',
      failedPartial: 'Clearing failed part-way and the browser would not let the app put everything back, so the ledger or stock may now be partly cleared. Reload this page and check the Ledger and Stock screens before doing anything else. If records are missing, restore them from your account backup under Photos / backup. Nothing was sent to your account.',
      done: 'Cleared the ledger and stock on this device. Everything else was left as it was.',
      deviceOnly: 'This device only: no online account copy is involved.',
      pending: 'Uploading the cleared copy to your account… The old online copy still exists until this finishes.',
      slow: 'Still uploading. The old online copy still exists. Keep this page open and check your connection, or press Retry upload.',
      offline: 'You seem to be offline. The cleared copy will upload when you are back online; until then the old online copy still exists.',
      synced: function (r) { return 'Done: your online account copy is cleared too' + (r ? ' (revision ' + r + ')' : '') + '.'; },
      conflict: 'Not uploaded: another device changed this account. Nothing was overwritten and the old online copy still exists. Open Photos / backup to review before anything else.'
    },
    'hi-IN': {
      title: 'खाता-बही और स्टॉक खाली करें', help: 'इस डिवाइस पर खाली खाता-बही और खाली स्टॉक सूची से नई शुरुआत होगी: सभी ग्राहक, बैलेंस, एंट्रियां, स्टॉक के सामान और ब्रांड अनुरोध हट जाएंगे। आपका लॉगिन खाता, रिमाइंडर और सेटिंग्स नहीं छुए जाएंगे। इसे वापस नहीं किया जा सकता।',
      open: 'खाता-बही और स्टॉक खाली करें…', confirm: 'हां, खाली करें', cancel: 'रद्द करें', openReminders: 'रिमाइंडर खोलें', openAccount: 'ऑनलाइन खाता और बैकअप खोलें', retry: 'अपलोड फिर कोशिश करें',
      summary: function (c, e, s, r) { return 'इस डिवाइस से ' + c + ' ग्राहक, ' + e + ' एंट्री, ' + s + ' स्टॉक सामान और ' + r + ' ब्रांड अनुरोध हट जाएंगे।'; },
      account: 'यह दुकान आपके ऑनलाइन खाते में सेव है। खाली किया हुआ खाता-बही और स्टॉक अपलोड होगा। जब तक अपलोड पूरा नहीं होता, पुरानी ऑनलाइन कॉपी बनी रहती है और पेज बंद होने या अपलोड फेल होने पर लौट सकती है। नीचे की स्थिति देखते रहें।',
      blockedPay: function (n) { return n + ' भुगतान रिमाइंडर इस खाता-बही के ग्राहकों से जुड़े हैं। कुछ खाली नहीं हुआ। पहले रिमाइंडर स्क्रीन पर वे भुगतान रिमाइंडर हटाएं, फिर वापस आएं; या अपना खाता-बही रहने दें।'; },
      blockedConflict: 'आपके खाते में सिंक का झगड़ा (कॉन्फ्लिक्ट) सुलझाया नहीं गया है, इसलिए कुछ खाली नहीं हुआ। पहले फोटो / बैकअप में उसे सुलझाएं, फिर वापस आएं।',
      locked: 'पहले साइन इन करें। कुछ नहीं बदला।', opening: 'आपका खाता अभी खुल रहा है। थोड़ी देर बाद फिर कोशिश करें। कुछ नहीं बदला।',
      unreadable: 'सेव किए रिकॉर्ड पढ़े नहीं जा सके या उनका ढांचा अजीब है, इसलिए कुछ खाली नहीं हुआ और कुछ नहीं बदला।', empty: 'खाता-बही और स्टॉक पहले से खाली हैं। कुछ नहीं बदला।',
      changed: 'यह सवाल खुला था तब आपके रिकॉर्ड बदल गए। कुछ खाली नहीं हुआ; दोबारा जांचकर कोशिश करें।',
      failedSafe: 'खाली नहीं हो सका: ब्राउज़र ने बदलाव सेव नहीं किया। आपका खाता-बही और स्टॉक ठीक वैसे ही वापस रख दिए गए जैसे थे। कुछ नहीं बदला और आपके खाते को कुछ नहीं भेजा गया।',
      failedPartial: 'खाली करना बीच में फेल हो गया और ब्राउज़र ने सब कुछ वापस रखने नहीं दिया, इसलिए खाता-बही या स्टॉक अब आधा खाली हो सकता है। यह पेज दोबारा खोलें और कुछ और करने से पहले खाता और स्टॉक स्क्रीन देखें। रिकॉर्ड गायब हों तो फोटो / बैकअप में अपने खाते के बैकअप से वापस लाएं। आपके खाते को कुछ नहीं भेजा गया।',
      done: 'इस डिवाइस पर खाता-बही और स्टॉक खाली कर दिए गए। बाकी सब वैसा ही है।',
      deviceOnly: 'सिर्फ इस डिवाइस पर: कोई ऑनलाइन खाते की कॉपी शामिल नहीं है।',
      pending: 'खाली की हुई कॉपी आपके खाते में अपलोड हो रही है… जब तक यह पूरा नहीं होता, पुरानी ऑनलाइन कॉपी बनी रहती है।',
      slow: 'अपलोड अभी चल रहा है। पुरानी ऑनलाइन कॉपी बनी हुई है। यह पेज खुला रखें, इंटरनेट देखें, या "अपलोड फिर कोशिश करें" दबाएं।',
      offline: 'आप ऑफलाइन लगते हैं। इंटरनेट लौटने पर खाली की हुई कॉपी अपलोड होगी; तब तक पुरानी ऑनलाइन कॉपी बनी रहती है।',
      synced: function (r) { return 'हो गया: आपके ऑनलाइन खाते की कॉपी भी खाली हो गई' + (r ? ' (संस्करण ' + r + ')' : '') + '।'; },
      conflict: 'अपलोड नहीं हुआ: किसी और डिवाइस ने इस खाते में बदलाव किया। कुछ ओवरराइट नहीं हुआ और पुरानी ऑनलाइन कॉपी बनी हुई है। और कुछ करने से पहले फोटो / बैकअप खोलकर जांचें।'
    }
  };
  var opened = null, poll = null, mirror = null, startedAt = 0, MAX_WATCH_MS = 120000;
  function lang() { return $('lang') && $('lang').value === 'en-IN' ? 'en-IN' : 'hi-IN'; }
  function raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  // Strict shape checks. Anything unexpected (null customers, non-array history, non-integer balance...) means "unreadable": never erased.
  function okLedger(v) { return isObj(v) && isObj(v.customers) && Object.keys(v.customers).every(function (k) { return Number.isSafeInteger(v.customers[k]); }) && Array.isArray(v.history) && v.history.every(isObj) && (v.seq === undefined || Number.isSafeInteger(v.seq)); }
  function okStock(v) { return isObj(v) && Array.isArray(v.items) && v.items.every(isObj) && Array.isArray(v.requests) && v.requests.every(isObj) && (v.nextId === undefined || Number.isSafeInteger(v.nextId)); }
  function okPay(v) { return isObj(v) && Array.isArray(v.reminders) && v.reminders.every(isObj); }
  function parse(text, ok, empty) { if (text === null) return empty; var v = JSON.parse(text); return ok(v) ? v : undefined; }
  // -> {counts, pay, sig, empty, ledger, stock} or {error:'unreadable'}
  function inspect() {
    var l = raw(KEYS.ledger), s = raw(KEYS.stock), p = raw(KEYS.pay), led, stk, pay;
    try { led = parse(l, okLedger, { customers: {}, history: [] }); stk = parse(s, okStock, { items: [], requests: [] }); pay = parse(p, okPay, { reminders: [] }); } catch (e) { return { error: 'unreadable' }; }
    if (led === undefined || stk === undefined || pay === undefined) return { error: 'unreadable' };
    var c = Object.keys(led.customers).length, e2 = led.history.length, i = stk.items.length, r = stk.requests.length;
    return { counts: { customers: c, entries: e2, items: i, requests: r }, pay: pay.reminders.length, sig: [l, s, p].join('\u0001'), empty: !c && !e2 && !i && !r, original: { ledger: l, stock: s } };
  }
  function engine() { var A = window.BolKhataAutoAccount; return A && A.engine && typeof A.engine.state === 'function' && typeof A.engine.owner === 'function' ? A : null; }
  function show(id, on) { $(id).hidden = !on; }
  function say(msg) { $('reset-result').textContent = msg || ''; show('reset-result', !!msg); }
  function stopWatching() { if (poll) { clearInterval(poll); poll = null; } if (mirror) { mirror.disconnect(); mirror = null; } }
  function closePanels() { opened = null; show('reset-confirm-panel', false); show('reset-blocked-panel', false); show('reset-open', true); }
  function render() {
    var t = T[lang()];
    $('reset-title').textContent = t.title; $('reset-help').textContent = t.help; $('reset-open').textContent = t.open;
    $('reset-confirm').textContent = t.confirm; $('reset-cancel').textContent = t.cancel; $('reset-open-reminders').textContent = t.openReminders; $('reset-blocked-cancel').textContent = t.cancel; $('reset-retry').textContent = t.retry;
    if (opened) { $('reset-summary').textContent = t.summary(opened.counts.customers, opened.counts.entries, opened.counts.items, opened.counts.requests); $('reset-account-note').textContent = opened.account ? t.account : ''; show('reset-account-note', !!opened.account); $('reset-blocked-text').textContent = opened.blocked === 'conflict' ? t.blockedConflict : t.blockedPay(opened.pay); $('reset-open-reminders').textContent = opened.blocked === 'conflict' ? t.openAccount : t.openReminders; }
    if (tracking) track();
  }
  function open() {
    var t = T[lang()]; say(''); stopWatching(); tracking = false; show('reset-account-status', false); show('reset-retry', false);
    if (window.BolKhataAccountLocked) { say(t.locked); return; }
    var A = window.BolKhataAccountMode ? engine() : null;
    if (window.BolKhataAccountMode && (!A || !A.engine.owner())) { say(t.opening); return; }
    var i = inspect();
    if (i.error) { say(t.unreadable); return; }
    if (i.empty) { say(t.empty); return; }
    var st = A ? A.engine.state() : null;
    i.account = !!A;
    opened = i; show('reset-open', false);
    if (st && st.conflict) i.blocked = 'conflict'; else if (i.pay > 0) i.blocked = 'pay';
    render();
    show('reset-blocked-panel', !!i.blocked); show('reset-confirm-panel', !i.blocked);
  }
  function restore(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* verified below */ } }
  function confirm() {
    var t = T[lang()];
    if (!opened) return;
    if (window.BolKhataAccountLocked) { closePanels(); say(t.locked); return; }
    var now = inspect();
    if (now.error) { closePanels(); say(t.unreadable); return; }
    if (now.sig !== opened.sig) { closePanels(); say(t.changed); return; } // anything changed since the question was shown: ask again
    if (now.pay > 0 || opened.blocked) { open(); return; }
    var wasAccount = opened.account, orig = now.original;
    try { localStorage.setItem(KEYS.ledger, EMPTY_LEDGER); localStorage.setItem(KEYS.stock, EMPTY_STOCK); }
    catch (e) {
      // put BOTH keys back exactly as they were, then check they really are; no save event and no screen reload is sent for a failed reset
      restore(KEYS.ledger, orig.ledger); restore(KEYS.stock, orig.stock);
      var bad = raw(KEYS.ledger) !== orig.ledger || raw(KEYS.stock) !== orig.stock;
      closePanels(); say(bad ? t.failedPartial : t.failedSafe); return;
    }
    closePanels();
    if (window.BolKhataStopVoice) window.BolKhataStopVoice();
    // reload every screen from storage (also drops any pending AI reading, voice, draft and answer), then tell the account sync the records changed
    document.dispatchEvent(new Event('bolkhata-account-loaded'));
    document.dispatchEvent(new Event('bolkhata-updated'));
    say(t.done);
    tracking = wasAccount; startedAt = Date.now(); track();
    if (wasAccount) watchAccount(); else stopWatching();
  }
  var tracking = false;
  // Truthful state from the real sync engine: uploaded only when the engine's last uploaded copy (base) IS the cleared copy and nothing is pending or in conflict.
  function track() {
    var box = $('reset-account-status'), t = T[lang()], A = engine();
    if (!tracking) { show('reset-account-status', false); show('reset-retry', false); return; }
    if (!A) { box.textContent = t.deviceOnly; show('reset-account-status', true); show('reset-retry', false); return; }
    var st = A.engine.state(), msg, retry = false;
    if (Date.now() - startedAt > MAX_WATCH_MS && poll) { clearInterval(poll); poll = null; } // stop polling after two minutes; the last state stays shown and Retry still works
    if (!st) { msg = t.pending; retry = true; }
    else if (st.conflict) { msg = t.conflict; }
    else if (!st.dirty && st.base && st.base[KEYS.ledger] === EMPTY_LEDGER && st.base[KEYS.stock] === EMPTY_STOCK) { msg = t.synced(st.revision); stopWatching(); }
    else if (typeof navigator !== 'undefined' && navigator.onLine === false) { msg = t.offline; retry = true; }
    else if (Date.now() - startedAt > 8000) { msg = t.slow; retry = true; }
    else { msg = t.pending; retry = true; }
    if (st && st.conflict) stopWatching();
    box.textContent = msg; show('reset-account-status', true); show('reset-retry', retry);
  }
  function watchAccount() {
    stopWatching();
    poll = setInterval(track, 500);
    var src = $('auto-status'); if (src && typeof MutationObserver !== 'undefined') { mirror = new MutationObserver(track); mirror.observe(src, { childList: true, characterData: true, subtree: true }); }
  }
  $('reset-open').addEventListener('click', open);
  $('reset-confirm').addEventListener('click', confirm);
  $('reset-cancel').addEventListener('click', closePanels);
  $('reset-blocked-cancel').addEventListener('click', closePanels);
  $('reset-retry').addEventListener('click', function () { var A = engine(); if (A && A.flush) { try { var p = A.flush(); if (p && p.then) p.then(track, track); } catch (e) { /* the sync module reports its own errors */ } } track(); });
  $('reset-open-reminders').addEventListener('click', function () { var conflict = opened && opened.blocked === 'conflict'; closePanels(); var b = document.querySelector('nav [data-screen="' + (conflict ? 'tools' : 'reminders') + '"]'); if (b) b.click(); });
  $('lang').addEventListener('change', render);
  document.addEventListener('bolkhata-language-render', render);
  document.querySelectorAll('[data-screen]').forEach(function (b) { b.addEventListener('click', function () { if (opened) closePanels(); }); });
  document.addEventListener('bolkhata-account-loaded', function () { if (opened) closePanels(); });
  render();
})();
