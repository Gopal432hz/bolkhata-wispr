// Payment reminders page: exact khata -> date -> amount. All numbers come from the pure allocation module and the saved
// ledger; this file only reads the ledger, and only ever writes bolkhata-payment-reminders-v1 after an explicit click.
// Local-only: the list is shown while the app is open. No notification is sent and nothing is claimed about closed-app delivery.
(function () {
  'use strict';
  var PR = window.BolKhataPaymentReminders, Shop = window.BolKhataShop;
  if (!PR || !Shop) return;
  var $ = function (id) { return document.getElementById(id); };
  var editing = null, draft = null, lastError = null; // lastError keeps the coded result so it re-renders in the current language
  function hi() { return $('lang').value === 'hi-IN'; }
  function t(en, h) { return hi() ? h : en; }
  function words(p) { return Shop.amountWords(p, hi()); }
  function who(name) { return Shop.displayName(name, hi()); }

  function readLedger() {
    var raw = null; try { raw = localStorage.getItem('bolkhata-ledger-v1'); } catch (e) { return { ok: false }; }
    if (!raw) return { ok: true, ledger: { customers: {}, history: [], seq: 0 } };
    try {
      var l = JSON.parse(raw);
      if (!l || typeof l !== 'object' || Array.isArray(l) || !l.customers || typeof l.customers !== 'object' || Array.isArray(l.customers) || !Array.isArray(l.history) || !Number.isSafeInteger(l.seq)) return { ok: false };
      return { ok: true, ledger: l };
    } catch (e) { return { ok: false }; }
  }
  function readStore() { var raw = null; try { raw = localStorage.getItem(PR.KEY); } catch (e) { return { ok: false, error: 'unreadable' }; } return PR.parse(raw); }

  var ERR = {
    bad_customer: ['Choose a khata from the list.', 'सूची में से खाता चुनें।'],
    not_owed: ['This khata has nothing to collect, so no payment reminder can be added.', 'इस खाते में लेना बाकी नहीं है, इसलिए भुगतान रिमाइंडर नहीं जुड़ सकता।'],
    bad_amount: ['Enter a positive amount in rupees with at most two decimals.', 'रकम रुपये में लिखें, शून्य से अधिक और दो दशमलव तक।'],
    bad_date: ['Choose an exact date.', 'सही तारीख चुनें।'],
    below_paid: ['The new amount cannot be below the part already paid from saved payments.', 'नई रकम सेव किए भुगतानों से पहले ही चुकाए हिस्से से कम नहीं हो सकती।'],
    settled: ['This reminder is already settled by saved payments.', 'यह रिमाइंडर सेव किए भुगतानों से पहले ही पूरा हो चुका है।'],
    bad_state: ['This action is not available for this reminder now.', 'इस रिमाइंडर पर अभी यह काम नहीं हो सकता।'],
    needs_review: ['Saved records changed in a way that needs review. No change is allowed here until they match again.', 'सेव रिकॉर्ड ऐसे बदले हैं कि जांच जरूरी है। मिलान होने तक यहां बदलाव नहीं हो सकता।'],
    no_change: ['Nothing was changed.', 'कुछ नहीं बदला।'],
    store_corrupt: ['Saved payment reminders cannot be read. They were not changed.', 'सेव भुगतान रिमाइंडर पढ़े नहीं जा सके। उन्हें बदला नहीं गया।'],
    ledger_unreadable: ['Saved khata records cannot be read. Nothing was changed.', 'सेव खाता रिकॉर्ड पढ़े नहीं जा सके। कुछ नहीं बदला।'],
    unsafe: ['This amount is outside the safe range.', 'यह रकम सुरक्षित सीमा से बाहर है।'],
    too_many: ['Too many payment reminders. Cancel old ones first.', 'भुगतान रिमाइंडर बहुत हो गए। पहले पुराने रद्द करें।'],
    locked: ['Account is loading or signed out. Sign in before changing reminders.', 'अकाउंट खुल रहा है या साइन आउट है। रिमाइंडर बदलने से पहले साइन इन करें।'],
    write_failed: ['Saving failed. Nothing was changed.', 'सेव नहीं हो सका। कुछ नहीं बदला।']
  };
  function errText(r) {
    var base = ERR[r.code] || ERR.unsafe, s = hi() ? base[1] : base[0];
    if (r.code === 'exceeds_available') return hi() ? 'यह रकम इस खाते के लेना बाकी में से अभी बिना तय की रकम से ज्यादा है। बिना तय की रकम: ' + words(r.availablePaise || 0) + '।' : 'This is more than the part of this khata that is not already scheduled. Available now: ' + words(r.availablePaise || 0) + '.';
    if (r.code === 'below_paid') return s + ' ' + (hi() ? 'चुकाया हिस्सा: ' : 'Paid so far: ') + words(r.paidPaise || 0) + (hi() ? '।' : '.');
    return s;
  }
  function showError(r, focusId) {
    lastError = r; var e = $('pr-error'); e.textContent = errText(r); e.hidden = false;
    try { var f = focusId && $(focusId); if (f) { if (f.scrollIntoView) f.scrollIntoView({ block: 'center' }); f.focus(); } else { e.focus(); } } catch (x) { /* focus is best effort */ }
  }
  function clearError() { lastError = null; var e = $('pr-error'); e.hidden = true; e.textContent = ''; }
  function parsePaise(text) {
    var m = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(String(text).trim()); if (!m) return null;
    var p = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')); return (Number.isSafeInteger(p) && p > 0) ? p : null;
  }
  function statusLabel(x) {
    return x.status === 'settled' ? t('Settled automatically from saved payments', 'सेव किए भुगतानों से अपने आप पूरा') : x.status === 'cancelled' ? t('Cancelled', 'रद्द') : x.status === 'review' ? t('Needs review', 'जांच जरूरी') : t('Open', 'खुला');
  }

  // Authoritative read at action time, never cached: both stores are re-read on every click.
  function context() {
    if (window.BolKhataAccountLocked) return { ok: false, code: 'locked' };
    var L = readLedger(); if (!L.ok) return { ok: false, code: 'ledger_unreadable' };
    var S = readStore(); if (!S.ok) return { ok: false, code: 'store_corrupt' };
    return { ok: true, ledger: L.ledger, store: S.store };
  }
  function commit(ctx, result, focusId) {
    if (!result.ok) { showError(result, focusId); return false; }
    try { localStorage.setItem(PR.KEY, PR.serialize(result.store)); } catch (e) { showError({ code: 'write_failed' }); return false; }
    clearError(); document.dispatchEvent(new Event('bolkhata-updated')); return true;
  }

  function render() {
    $('pr-title').textContent = t('Payment reminders', 'भुगतान रिमाइंडर');
    $('pr-help').textContent = t('Choose the exact khata, a due date and an amount. Together, the reminders for one khata cannot be more than what that customer owes you. When you save a payment received in Len Den, the earliest-due reminder for that khata is reduced automatically. You do not mark money reminders done, and cancelling a reminder never changes any balance. A promised date typed in Len Den stays only a note.', 'सही खाता, तारीख और रकम चुनें। एक खाते के रिमाइंडर मिलाकर ग्राहक से लेना बाकी रकम से ज्यादा नहीं हो सकते। लेन-देन में पैसे मिलने की एंट्री सेव करने पर उस खाते का सबसे पहले की तारीख वाला रिमाइंडर अपने आप घटता है। पैसे वाले रिमाइंडर को "पूरा" नहीं मानना पड़ता, और रिमाइंडर रद्द करने से कोई बैलेंस नहीं बदलता। लेन-देन में लिखी वादा तारीख सिर्फ नोट रहती है।');
    $('pr-caveat').textContent = t('Local only: reminders show here while you use the app. No notification, message or SMS is sent to you or your customer, and closed-app delivery is not available.', 'सिर्फ इसी ऐप में: ऐप खुला होने पर रिमाइंडर यहां दिखते हैं। आपको या ग्राहक को कोई नोटिफिकेशन, संदेश या SMS नहीं जाता, और ऐप बंद होने पर सूचना नहीं मिलती।');
    var lbl = $('pr-customer').parentNode, dl = $('pr-date').parentNode, al = $('pr-amount').parentNode;
    lbl.firstChild.textContent = t('Khata', 'खाता') + ' '; dl.firstChild.textContent = t('Due date', 'देय तारीख') + ' '; al.firstChild.textContent = t('Amount (Rs)', 'रकम (रुपये)') + ' ';
    $('pr-add').textContent = t('Add payment reminder', 'भुगतान रिमाइंडर जोड़ें');

    var ctx = context(), sel = $('pr-customer'), keep = sel.value, list = $('pr-list');
    if (lastError) { $('pr-error').textContent = errText(lastError); $('pr-error').hidden = false; }
    sel.replaceChildren(); list.replaceChildren(); $('pr-availability').textContent = ''; $('pr-status').textContent = '';
    var blocked = !ctx.ok;
    ['pr-customer', 'pr-date', 'pr-amount', 'pr-add'].forEach(function (id) { $(id).disabled = blocked; });
    var first = document.createElement('option'); first.value = ''; first.textContent = t('Choose khata', 'खाता चुनें'); sel.appendChild(first);
    if (blocked) { $('pr-status').textContent = errText({ code: ctx.code }); return; }
    var owed = Object.keys(ctx.ledger.customers).filter(function (k) { return Number.isSafeInteger(ctx.ledger.customers[k]) && ctx.ledger.customers[k] > 0; }).sort();
    owed.forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = who(k) + ' — ' + t('owes you ', 'आपको लेने हैं ') + words(ctx.ledger.customers[k]); sel.appendChild(o); });
    if (keep && owed.indexOf(keep) >= 0) sel.value = keep;
    if (sel.value) {
      var av = PR.availability(ctx.store, ctx.ledger, sel.value, null);
      if (av.ok) $('pr-availability').textContent = t('Owes you: ', 'ग्राहक से लेना: ') + words(av.receivablePaise) + ' · ' + t('Already scheduled: ', 'पहले से तय: ') + words(av.scheduledPaise) + ' · ' + t('Available to schedule: ', 'अभी तय की जा सकती: ') + words(av.availablePaise);
    }
    PR.list(ctx.store, ctx.ledger).forEach(function (x) {
      var li = document.createElement('li'), line = document.createElement('span');
      line.textContent = who(x.customer) + ' · ' + x.dueDate + ' · ' + t('planned ', 'तय ') + words(x.plannedPaise) + ' · ' + t('paid ', 'चुकाया ') + words(x.consumedPaise) + ' · ' + t('remaining ', 'बाकी ') + words(x.remainingPaise) + ' · ' + statusLabel(x) + (x.exceedsDebt ? ' · ' + t('More than this khata owes now: check the saved records', 'इस खाते में अभी इतना लेना बाकी नहीं है: सेव रिकॉर्ड जांचें') : '');
      li.appendChild(line);
      function btn(label, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.margin = '4px'; b.addEventListener('click', fn); li.appendChild(b); }
      if (x.status === 'active') { btn(t('Change', 'बदलें'), function () { editing = editing === x.id ? null : x.id; draft = null; render(); }); btn(t('Cancel reminder', 'रिमाइंडर रद्द करें'), function () { var c = context(); if (!c.ok) return showError(c); commit(c, PR.cancel(c.store, x.id, c.ledger)); }); }
      if (x.status === 'cancelled') btn(t('Reopen', 'फिर खोलें'), function () { var c = context(); if (!c.ok) return showError(c); commit(c, PR.reopen(c.store, x.id, c.ledger)); });
      if (editing === x.id && x.status === 'active') {
        var box = document.createElement('div'), a = document.createElement('input'), d = document.createElement('input'), save = document.createElement('button');
        a.setAttribute('inputmode', 'decimal'); a.value = draft && draft.id === x.id ? draft.amount : money(x.plannedPaise); a.setAttribute('aria-label', t('New amount (Rs)', 'नई रकम (रुपये)')); d.type = 'date'; d.value = draft && draft.id === x.id ? draft.date : x.dueDate;
        function keepDraft() { draft = { id: x.id, amount: a.value, date: d.value }; } // unsaved edits survive re-render and language switch
        a.addEventListener('input', keepDraft); d.addEventListener('input', keepDraft); d.addEventListener('change', keepDraft); d.setAttribute('aria-label', t('New due date', 'नई देय तारीख'));
        save.type = 'button'; save.textContent = t('Save change', 'बदलाव सेव करें');
        save.addEventListener('click', function () {
          var c = context(); if (!c.ok) return showError(c);
          var p = parsePaise(a.value); if (p === null) return showError({ code: 'bad_amount' });
          if (commit(c, PR.edit(c.store, x.id, { plannedPaise: p, dueDate: d.value }, c.ledger))) { editing = null; draft = null; render(); }
        });
        box.append(a, d, save); li.appendChild(box);
      }
      list.appendChild(li);
    });
    if (!list.children.length) list.textContent = t('No payment reminders yet.', 'अभी कोई भुगतान रिमाइंडर नहीं है।');
  }
  function money(p) { var s = String(p); while (s.length < 3) s = '0' + s; return s.slice(0, -2) + '.' + s.slice(-2); }

  $('pr-add').addEventListener('click', function () {
    clearError(); var c = context(); if (!c.ok) return showError(c);
    var customer = $('pr-customer').value; if (!customer) return showError({ code: 'bad_customer' }, 'pr-customer');
    var p = parsePaise($('pr-amount').value); if (p === null) return showError({ code: 'bad_amount' }, 'pr-amount');
    var res = PR.create(c.store, { customer: customer, plannedPaise: p, dueDate: $('pr-date').value }, c.ledger);
    if (commit(c, res, res.code === 'bad_date' ? 'pr-date' : 'pr-amount')) { $('pr-amount').value = ''; $('pr-date').value = ''; render(); }
  });
  $('pr-customer').addEventListener('change', function () { clearError(); render(); });
  ['pr-amount', 'pr-date'].forEach(function (id) { $(id).addEventListener('input', clearError); });
  // Re-render from the saved stores (never from cached allocations) on any relevant change.
  ['bolkhata-updated', 'bolkhata-account-loaded', 'bolkhata-language-render'].forEach(function (n) { document.addEventListener(n, function () { if (n === 'bolkhata-account-loaded') { editing = null; draft = null; lastError = null; $('pr-error').hidden = true; } render(); }); });
  document.addEventListener('bolkhata-discard-drafts',function(){editing=null;draft=null;lastError=null;$('pr-date').value='';$('pr-amount').value='';$('pr-customer').value='';clearError();render();});
  $('lang').addEventListener('change', render);
  window.addEventListener('storage', render);
  render();
})();
