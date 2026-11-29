// Public judge demo: Start demo, session state, and "start a new demo session". Only active when judge-config.js enabled it (window.BOLKHATA_JUDGE.enabled === true);
// otherwise this file does nothing at all. No login and no cloud client: the guest session is a server-issued cookie the page cannot even read. Records stay in
// THIS browser (fictional, per visitor); a new session clears them and revokes the old guest session. Nothing owner-related is ever read or kept here.
(function () {
  'use strict';
  var J = window.BOLKHATA_JUDGE;
  if (!J || J.enabled !== true) return;
  var $ = function (id) { return document.getElementById(id); };
  var FLAG = 'bolkhata-judge-session';
  // Storage is namespaced per guest by judge-storage.js (loaded first): owner keys and any other origin data are never read, written or deleted here.
  var JS = window.BolKhataJudgeStorage, REAL = JS && JS.real, sharedOrigin = !(JS && JS.ok); // no isolation possible -> refuse to run (fail closed)
  var state = 'not_started', starting = null, untilMs = 0;
  function readFlag() { try { var v = JSON.parse(REAL.getItem(FLAG) || 'null'); return v && Number.isFinite(v.until) ? v.until : 0; } catch (e) { return 0; } }
  function writeFlag(until) { try { if (until) REAL.setItem(FLAG, JSON.stringify({ until: until })); else REAL.removeItem(FLAG); } catch (e) { /* ignore */ } }
  function started() { return (state === 'active' || state === 'busy' || state === 'unavailable') && untilMs > Date.now(); } // a short busy or outage keeps the session: the next sentence simply asks again (refused calls cost nothing)
  function set(next) { state = next; document.dispatchEvent(new Event('bolkhata-judge-state')); }
  function fromReason(r) {
    if (r === 'expired') return 'ended';
    if (r === 'budget_total') return 'allowance';
    if (r === 'session_cap') return 'session_cap';
    if (r === 'rate_limited') return 'busy';
    if (r === 'no_session' || r === 'revoked' || r === 'session_expired') return 'not_started';
    return 'unavailable';
  }
  untilMs = readFlag(); if (untilMs > Date.now()) state = 'active'; if (sharedOrigin) { untilMs = 0; state = 'shared_origin'; }
  function post(body) {
    return fetch('/api/judge-start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, json: j }; }, function () { return { status: r.status, json: null }; }); }, function () { return null; });
  }
  // one in-flight start at a time: a double click or a reload race shares the same request
  function start(asNew) {
    if (sharedOrigin) { state = 'shared_origin'; document.dispatchEvent(new Event('bolkhata-judge-state')); return Promise.resolve(false); }
    if (starting) return starting;
    state = 'starting'; document.dispatchEvent(new Event('bolkhata-judge-state'));
    starting = post(asNew ? { new: true } : {}).then(function (x) {
      starting = null;
      if (x && x.status === 200 && x.json && x.json.ok === true) { var until = Date.parse(x.json.sessionExpiresAt); untilMs = Number.isFinite(until) ? until : Date.now() + 600000; writeFlag(untilMs); set('active'); return true; }
      untilMs = 0; writeFlag(0); set(x && x.json && x.json.reason ? fromReason(x.json.reason) : 'unavailable'); return false;
    });
    return starting;
  }
  function sessionLost(reason) { untilMs = 0; writeFlag(0); set(fromReason(reason)); }
  // a refusal from the understand route (allowance used, too fast, evaluation ended) updates the same state the Settings text shows
  document.addEventListener('bolkhata-interpret-state', function () {
    var I = window.BolKhataInterpret, r = I && I.reason ? I.reason() : '';
    if (state === 'starting' || state === 'not_started') return;
    if (r) { var next = fromReason(r); if (next !== 'not_started') { state = next; document.dispatchEvent(new Event('bolkhata-judge-state')); } }
    else if (untilMs > Date.now() && state !== 'active' && ['busy', 'unavailable', 'session_cap'].indexOf(state) >= 0) { state = 'active'; document.dispatchEvent(new Event('bolkhata-judge-state')); }
  });
  // a successful answer after a short "busy" brings the state back to active
  window.BolKhataJudge = { state: function () { return state; }, started: started, start: start, sessionLost: sessionLost,
    // fictional records and the opt-in of THIS browser are cleared and the old guest session is revoked server-side before a fresh one is issued
    newSession: function () {
      if (sharedOrigin) return start(true);
      try { JS.rotate(); } catch (e) { /* ignore */ }
      untilMs = 0; writeFlag(0); state = 'not_started';
      document.dispatchEvent(new Event('bolkhata-account-loaded')); // every screen reloads from the now-empty records and drops pending readings/voice
      return start(true);
    } };
  var T = {
    'en-IN': { entry: 'Public demo: try the app with fictional records. Press Start demo to begin. No login is needed.', entryPoints: ['No login and no account. Records stay in this browser (fictional data only).', 'Gemini is optional and off unless you tick the box below. Only the one note or question you save or ask is sent, never your ledger, customers, history or balances.', 'You check every field and press the final Save or Confirm yourself.'], entryConsent: 'Use Gemini to help understand my note or question (optional)', entryMore: 'Full details: Settings, Public demo with Gemini.', start: 'Start demo', startingBtn: 'Starting…', newBtn: 'Start a new demo session', confirm: 'Yes, start fresh', cancel: 'Cancel',
      newText: 'This clears the demo records in this browser (ledger, stock and reminders), switches Gemini back off and ends your current guest session. A new guest session starts. Nothing here is kept for other visitors.',
      not_started: 'Not started. Press Start demo to begin a short guest session. No login is needed.', starting: 'Starting your guest session…',
      active: 'Demo started. This browser has a short guest session. Tick the box above to let Gemini help, or keep using the built-in reading.',
      ended: 'The demo evaluation has ended (13 December 2026). The app still works with its built-in reading, which is not Gemini.',
      allowance: 'The shared demo allowance is used up, so Gemini is stopped. The app still works with its built-in reading, which is not Gemini.',
      session_cap: 'You have used this guest session\'s share of questions. Start a new demo session to continue; until then the built-in reading is used, which is not Gemini.',
      busy: 'The demo is busy right now. Wait a minute and try again; meanwhile the built-in reading is used, which is not Gemini.',
      shared_origin: 'This browser cannot keep demo records separate, so the demo will not start. Nothing was changed.',
      unavailable: 'The demo service is not available right now. The app still works with its built-in reading, which is not Gemini.' },
    'hi-IN': { entry: 'पब्लिक डेमो: काल्पनिक रिकॉर्ड के साथ ऐप आज़माएं। शुरू करने के लिए "डेमो शुरू करें" दबाएं। लॉगिन की ज़रूरत नहीं है।', entryPoints: ['कोई लॉगिन या खाता नहीं। रिकॉर्ड इसी ब्राउज़र में रहते हैं (सिर्फ काल्पनिक डेटा)।', 'Gemini वैकल्पिक है और नीचे का बॉक्स टिक किए बिना बंद रहता है। सिर्फ वही एक नोट या सवाल जाता है जिसे आप सेव करते या पूछते हैं; आपकी खाता-बही, ग्राहक सूची, इतिहास और बकाया कभी नहीं जाते।', 'हर खाना आप खुद जांचते हैं और आखिर में खुद सेव या पुष्टि वाला बटन दबाते हैं।'], entryConsent: 'मेरा नोट या सवाल समझने में Gemini की मदद लें (वैकल्पिक)', entryMore: 'पूरी जानकारी: सेटिंग्स, Gemini के साथ पब्लिक डेमो।', start: 'डेमो शुरू करें', startingBtn: 'शुरू हो रहा है…', newBtn: 'नया डेमो सेशन शुरू करें', confirm: 'हां, नए सिरे से शुरू करें', cancel: 'रद्द करें',
      newText: 'इससे इस ब्राउज़र के डेमो रिकॉर्ड (खाता-बही, स्टॉक और रिमाइंडर) हट जाएंगे, Gemini फिर बंद हो जाएगा और आपका मौजूदा गेस्ट सेशन खत्म होगा। नया गेस्ट सेशन शुरू होगा। यहां का कुछ भी दूसरे विज़िटर के लिए नहीं रखा जाता।',
      not_started: 'शुरू नहीं हुआ। छोटा गेस्ट सेशन शुरू करने के लिए "डेमो शुरू करें" दबाएं। लॉगिन की ज़रूरत नहीं है।', starting: 'आपका गेस्ट सेशन शुरू हो रहा है…',
      active: 'डेमो शुरू हो गया। इस ब्राउज़र में एक छोटा गेस्ट सेशन है। Gemini की मदद के लिए ऊपर का डिब्बा चुनें, या ऐप की अपनी समझ से काम करें।',
      ended: 'डेमो का मूल्यांकन खत्म हो गया है (13 दिसंबर 2026)। ऐप अब भी अपनी अंदरूनी समझ से चलता है, जो Gemini नहीं है।',
      allowance: 'डेमो की साझा सीमा खत्म हो गई है, इसलिए Gemini बंद है। ऐप अब भी अपनी अंदरूनी समझ से चलता है, जो Gemini नहीं है।',
      session_cap: 'आप इस गेस्ट सेशन के हिस्से के सवाल इस्तेमाल कर चुके हैं। आगे के लिए नया डेमो सेशन शुरू करें; तब तक अंदरूनी समझ इस्तेमाल होगी, जो Gemini नहीं है।',
      busy: 'डेमो अभी व्यस्त है। एक मिनट रुककर फिर कोशिश करें; तब तक अंदरूनी समझ इस्तेमाल होगी, जो Gemini नहीं है।',
      shared_origin: 'यह ब्राउज़र डेमो के रिकॉर्ड अलग नहीं रख सकता, इसलिए डेमो शुरू नहीं होगा। कुछ बदला नहीं गया।',
      unavailable: 'डेमो सेवा अभी उपलब्ध नहीं है। ऐप अब भी अपनी अंदरूनी समझ से चलता है, जो Gemini नहीं है।' } };
  T['en-IN'].entry='Try the demo with fictional records.';
  T['hi-IN'].entry='काल्पनिक रिकॉर्ड से डेमो आज़माएं।';
  T['en-IN'].start='Start demo';T['hi-IN'].start='डेमो शुरू करें';
  T['en-IN'].not_started='Ready. A guest session starts with your first Save, Check stock note or Get answer.';T['hi-IN'].not_started='तैयार है। पहला सेव, स्टॉक नोट जांचें या जवाब पाएं दबाने पर गेस्ट सेशन शुरू होगा।';
  T['en-IN'].newText='This clears this browser’s fictional demo records and ends the guest session. Assistance starts lazily with your next request.';T['hi-IN'].newText='इससे इस ब्राउज़र के काल्पनिक डेमो रिकॉर्ड हटेंगे और गेस्ट सेशन खत्म होगा। अगली मांग पर मदद का नया सेशन शुरू होगा।';
  T['en-IN'].active='Demo ready.';T['hi-IN'].active='डेमो तैयार है।';
  function lang() { return $('lang') && $('lang').value === 'en-IN' ? 'en-IN' : 'hi-IN'; }
  function render() {
    var t = T[lang()], box = $('judge-box'); if (!box) return;
    box.hidden = false;
    $('judge-start').hidden=true;
    $('judge-start').textContent = state === 'starting' ? t.startingBtn : t.start;
    $('judge-start').disabled = state === 'starting' || state === 'active';
    $('judge-status').textContent = t[state] || t.unavailable;
    // primary entry on the first screen: shown until a session is running, so Start demo is found without opening Settings
    var en = $('judge-entry'); if (en) { var live = state === 'active' || state === 'busy' || (state === 'unavailable' && untilMs > Date.now()); en.hidden = true; $('judge-entry-text').textContent = state === 'not_started' ? t.entry : (t[state] || t.unavailable); $('judge-entry-start').textContent = state === 'starting' ? t.startingBtn : t.start; $('judge-entry-start').disabled = state === 'starting';
      var ul = $('judge-entry-points'); if (ul.getAttribute('data-lang') !== lang()) { ul.replaceChildren(); t.entryPoints.forEach(function (x) { var li = document.createElement('li'); li.textContent = x; ul.appendChild(li); }); ul.setAttribute('data-lang', lang()); }
      $('judge-entry-consent-l').textContent = t.entryConsent; $('judge-entry-more').textContent = t.entryMore;$('judge-entry-points').hidden=true;$('judge-entry-consent').closest('label').hidden=true;$('judge-entry-more').hidden=true; }
    $('judge-new').textContent = t.newBtn; $('judge-new-text').textContent = t.newText; $('judge-new-confirm').textContent = t.confirm; $('judge-new-cancel').textContent = t.cancel;
  }
  $('judge-start').addEventListener('click', function () { start(false); });
  // Entry Start enables demo assistance only after this explicit gesture and a successful guest session. No checkbox is presented or claimed.
  if ($('judge-entry-start')) $('judge-entry-start').addEventListener('click', function () {
    var wanted = true;
    start(false);
  });
  $('judge-new').addEventListener('click', function () { $('judge-new-panel').hidden = false; $('judge-new').hidden = true; });
  $('judge-new-cancel').addEventListener('click', function () { $('judge-new-panel').hidden = true; $('judge-new').hidden = false; });
  $('judge-new-confirm').addEventListener('click', function () { $('judge-new-panel').hidden = true; $('judge-new').hidden = false; window.BolKhataJudge.newSession(); });
  $('lang').addEventListener('change', render);
  document.addEventListener('bolkhata-language-render', render);
  document.addEventListener('bolkhata-judge-state', render);
  // after the evaluation end or the session end, "active" ends by itself
  setInterval(function () { if (state === 'active' && untilMs <= Date.now()) { untilMs = 0; writeFlag(0); set('not_started'); } }, 30000);
  document.addEventListener('DOMContentLoaded', render); render();
})();
