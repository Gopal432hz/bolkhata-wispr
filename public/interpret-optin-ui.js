// Visible opt-in for the optional Gemini understanding. It only reads and writes the existing per-device switch localStorage['bolkhata-interpret'] ('1' = on);
// it never sends anything itself (no fetch here), holds no key and no server setting. Off by default. Whether the server feature is switched on is an operator matter.
(function () {
  'use strict';
  var KEY = 'bolkhata-interpret';
  var box = document.getElementById('ai-optin-box');
  if (!box) return;
  var $ = function (id) { return document.getElementById(id); };
  var JT = {
    'en-IN': {
      title: 'Public demo with Gemini (trial)', label: 'Use Gemini to help understand my note or question',
      offNotStarted: 'Off. Press Start demo first; no login is needed. Nothing is sent anywhere while this is off.', offStarted: 'Off. Nothing is sent anywhere.',
      onActive: 'On. When you press Save or Get answer, only that one note or question is sent to Gemini for a suggestion.',
      onNotStarted: 'On, but paused: press Start demo first. Nothing is sent until the demo is started.',
      chipNeedStart: 'Extra understanding: press Start demo in Settings', chipEnded: 'Extra understanding: demo has ended', chipAllowance: 'Extra understanding: shared allowance used up', chipBusy: 'Extra understanding: busy, try again in a minute', chipCap: 'Extra understanding: session limit reached', chipDown: 'Extra understanding: not available, built-in reading used',
      points: [
        'No login. Start demo gives this browser a short guest session (a cookie that expires).',
        'Only the one note or question you are saving or asking is sent to Gemini, through this demo\'s server. Your ledger, customer list, history and balances are never sent.',
        'Fictional demo data only. Records stay in this browser and are not shared with other visitors or accounts.',
        'This is a small shared test that ends on 13 December 2026. It can stop earlier when its allowance is used up or when it is busy. The app then keeps working with its built-in reading, which is not Gemini.',
        'Gemini only suggests. You check every field and press the final Save or Confirm button yourself. Nothing is saved without that.',
        'Open-source licenses and the corresponding source are linked under About and open-source notices below.'
      ]
    },
    'hi-IN': {
      title: 'Gemini के साथ सार्वजनिक डेमो (ट्रायल)', label: 'मेरा नोट या सवाल समझने में Gemini की मदद लें',
      offNotStarted: 'बंद है। पहले "डेमो शुरू करें" दबाएं; लॉगिन की ज़रूरत नहीं। बंद रहते कहीं कुछ नहीं भेजा जाता।', offStarted: 'बंद है। कहीं कुछ नहीं भेजा जाता।',
      onActive: 'चालू है। सेव या जवाब दबाने पर सिर्फ वही एक नोट या सवाल सुझाव के लिए Gemini को भेजा जाएगा।',
      onNotStarted: 'चालू है, पर रुका है: पहले "डेमो शुरू करें" दबाएं। डेमो शुरू होने तक कुछ नहीं भेजा जाता।',
      chipNeedStart: 'अतिरिक्त समझ: सेटिंग्स में "डेमो शुरू करें" दबाएं', chipEnded: 'अतिरिक्त समझ: डेमो खत्म हो गया', chipAllowance: 'अतिरिक्त समझ: साझा सीमा खत्म', chipBusy: 'अतिरिक्त समझ: व्यस्त, एक मिनट बाद कोशिश करें', chipCap: 'अतिरिक्त समझ: सेशन की सीमा पूरी', chipDown: 'अतिरिक्त समझ: अभी उपलब्ध नहीं, अंदरूनी समझ इस्तेमाल हो रही है',
      points: [
        'लॉगिन नहीं। "डेमो शुरू करें" इस ब्राउज़र को एक छोटा गेस्ट सेशन (खत्म होने वाली कुकी) देता है।',
        'सिर्फ वही एक नोट या सवाल, जो आप सेव कर रहे हैं या पूछ रहे हैं, इस डेमो के सर्वर के ज़रिए Gemini को भेजा जाता है। आपका खाता-बही, ग्राहक सूची, इतिहास और बैलेंस कभी नहीं भेजे जाते।',
        'सिर्फ नकली डेमो डेटा। रिकॉर्ड इसी ब्राउज़र में रहते हैं और दूसरे विज़िटर या अकाउंट के साथ साझा नहीं होते।',
        'यह छोटा साझा टेस्ट 13 दिसंबर 2026 को खत्म होता है। सीमा खत्म होने या व्यस्त होने पर यह पहले भी रुक सकता है। तब ऐप अपनी अंदरूनी समझ से चलता रहता है, जो Gemini नहीं है।',
        'Gemini सिर्फ सुझाव देता है। हर खाना आपको खुद जांचना है और आखिर में खुद सेव या पुष्टि वाला बटन दबाना है। इसके बिना कुछ सेव नहीं होता।',
        'ओपन-सोर्स लाइसेंस और संबंधित सोर्स के लिंक नीचे "परिचय और ओपन-सोर्स सूचनाएं" में हैं।'
      ]
    }
  };
  var T = {
    'en-IN': {
      chipOff: 'Extra understanding: off', chipNeed: 'Extra understanding: needs sign-in', chipOn: 'Extra understanding: on', chipDown: 'Extra understanding: not available right now', chipLink: 'Settings',
      title: 'Optional Gemini understanding (trial)',
      label: 'Use Gemini to help understand my note or question',
      off: 'Off. Nothing is sent anywhere.',
      onSigned: 'On. When you press Save or Get answer, only that one note or question is sent to Gemini for a suggestion.',
      onLocal: 'On. It works only if you are signed in and this app\'s server has the feature switched on. If not, the app works exactly as before.',
      onPaused: 'On, but paused until you sign in. Nothing is sent while you are signed out.',
      needSignIn: 'Sign in to your demo account first. Until then this stays off and nothing is sent.',
      noStorage: 'This browser is blocking saved settings, so this option cannot be turned on.',
      more: 'What is sent, and what is not',
      points: [
        'Only the one note or question you are saving or asking is sent to Gemini, through this app\'s server.',
        'Your ledger, customer list, history and balances are never sent.',
        'Synthetic trial only: use fictional demo data, not real customers.',
        'This is a bounded test. It can stop working when its allowance is used up; then the app simply works as before.',
        'Gemini only suggests. You still check every field and press the final Save or Confirm button yourself. Nothing is saved without that.',
        'It needs you to be signed in.'
      ]
    },
    'hi-IN': {
      chipOff: 'अतिरिक्त समझ: बंद', chipNeed: 'अतिरिक्त समझ: साइन इन चाहिए', chipOn: 'अतिरिक्त समझ: चालू', chipDown: 'अतिरिक्त समझ: अभी उपलब्ध नहीं', chipLink: 'सेटिंग्स',
      title: 'वैकल्पिक Gemini समझ (ट्रायल)',
      label: 'मेरा नोट या सवाल समझने में Gemini की मदद लें',
      off: 'बंद है। कहीं कुछ नहीं भेजा जाता।',
      onSigned: 'चालू है। सेव या जवाब दबाने पर सिर्फ वही एक नोट या सवाल सुझाव के लिए Gemini को भेजा जाएगा।',
      onLocal: 'चालू है। यह तभी काम करेगा जब आप साइन इन हों और इस ऐप के सर्वर पर यह सुविधा चालू हो। नहीं तो ऐप पहले जैसा ही चलेगा।',
      onPaused: 'चालू है, पर साइन इन होने तक रुका है। साइन आउट रहते कुछ नहीं भेजा जाता।',
      needSignIn: 'पहले अपने डेमो खाते में साइन इन करें। तब तक यह बंद रहेगा और कुछ नहीं भेजा जाएगा।',
      noStorage: 'यह ब्राउज़र सेटिंग सेव करने से रोक रहा है, इसलिए इसे चालू नहीं किया जा सकता।',
      more: 'क्या भेजा जाता है और क्या नहीं',
      points: [
        'सिर्फ वही एक नोट या सवाल, जो आप सेव कर रहे हैं या पूछ रहे हैं, इस ऐप के सर्वर के ज़रिए Gemini को भेजा जाता है।',
        'आपका खाता-बही, ग्राहक सूची, इतिहास और बैलेंस कभी नहीं भेजे जाते।',
        'सिर्फ नकली डेटा वाला ट्रायल: काल्पनिक डेमो डेटा इस्तेमाल करें, असली ग्राहक नहीं।',
        'यह सीमित टेस्ट है। इसकी सीमा खत्म होने पर यह काम करना बंद कर सकता है; तब ऐप पहले जैसा ही चलेगा।',
        'Gemini सिर्फ सुझाव देता है। हर खाना आपको खुद जांचना है और आखिर में खुद सेव या पुष्टि वाला बटन दबाना है। इसके बिना कुछ सेव नहीं होता।',
        'इसके लिए आपका साइन इन होना ज़रूरी है।'
      ]
    }
  };
  var storageOk = true, signedIn = null; // signedIn: true / false when the hosted sign-in is present, null when it cannot be known here
  function lang() { var l = $('lang'); return l && l.value === 'en-IN' ? 'en-IN' : 'hi-IN'; }
  function stored() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { storageOk = false; return false; } }
  function save(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); return stored() === on; } catch (e) { storageOk = false; return false; } }
  function render() {
    var t = T[lang()], on = stored(), cb = $('ai-optin'), hosted = !!window.BolKhataCloudClient;
    if (window.BolKhataInterpret && window.BolKhataInterpret.judge && window.BolKhataInterpret.judge()) { renderJudge(t, on, cb); return; }
    $('ai-optin-title').textContent = t.title; $('ai-optin-label').textContent = t.label; $('ai-optin-more').textContent = t.more;
    var list = $('ai-optin-points'); list.replaceChildren(); t.points.forEach(function (p) { var li = document.createElement('li'); li.textContent = p; list.appendChild(li); });
    cb.checked = on;
    // turning it ON needs storage and, with hosted sign-in present, a signed-in user; turning it OFF is always possible
    cb.disabled = !on && (!storageOk || (hosted && signedIn === false));
    var msg;
    if (!storageOk && !on) msg = t.noStorage;
    else if (!on) msg = hosted && signedIn === false ? t.needSignIn : t.off;
    else if (hosted && signedIn === false) msg = t.onPaused;
    else msg = hosted && signedIn === true ? t.onSigned : t.onLocal;
    $('ai-optin-status').textContent = msg;
    // compact status for the working screens: off / needs sign-in / on / not available, with a link to Settings
    var down = on && window.BolKhataInterpret && window.BolKhataInterpret.state && window.BolKhataInterpret.state() === 'unavailable';
    var chip = !on ? t.chipOff : (hosted && signedIn === false) ? t.chipNeed : down ? t.chipDown : t.chipOn;
    if ($('ai-chip-text')) { $('ai-chip-text').textContent = chip; $('ai-chip-link').textContent = t.chipLink; $('ai-chip').setAttribute('data-state', !on ? 'off' : (hosted && signedIn === false) ? 'needs-sign-in' : down ? 'unavailable' : 'on'); }
  }
  // Public judge demo variant: no sign-in concept; the gate is the Start demo guest session. Same limits, same current-note-only disclosure, in both languages.
  function renderJudge(t, on, cb) {
    var j = JT[lang()], Jm = window.BolKhataJudge, started = !!(Jm && Jm.started()), js = Jm ? Jm.state() : 'not_started';
    $('ai-optin-title').textContent = j.title; $('ai-optin-label').textContent = j.label; $('ai-optin-more').textContent = t.more;
    var list = $('ai-optin-points'); list.replaceChildren(); j.points.forEach(function (p) { var li = document.createElement('li'); li.textContent = p; list.appendChild(li); });
    cb.checked = on; cb.disabled = !on && (!storageOk || !started);
    var msg, chip, state;
    if (!on) { msg = started ? j.offStarted : j.offNotStarted; chip = t.chipOff; state = 'off'; }
    else if (!started && js === 'not_started') { msg = j.onNotStarted; chip = j.chipNeedStart; state = 'needs-sign-in'; }
    else if (js === 'ended') { msg = j.onActive; chip = j.chipEnded; state = 'unavailable'; }
    else if (js === 'allowance') { msg = j.onActive; chip = j.chipAllowance; state = 'unavailable'; }
    else if (js === 'busy') { msg = j.onActive; chip = j.chipBusy; state = 'unavailable'; }
    else if (js === 'session_cap') { msg = j.onActive; chip = j.chipCap; state = 'unavailable'; }
    else if (js === 'shared_origin') { msg = j.onActive; chip = j.chipDown; state = 'unavailable'; }
    else if (js === 'unavailable') { msg = j.onActive; chip = j.chipDown; state = 'unavailable'; }
    else { msg = j.onActive; chip = t.chipOn; state = 'on'; }
    $('ai-optin-status').textContent = msg;
    if ($('ai-chip-text')) { $('ai-chip-text').textContent = chip; $('ai-chip-link').textContent = t.chipLink; $('ai-chip').setAttribute('data-state', state); }
  }
  function checkSession() {
    var c = window.BolKhataCloudClient;
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') { signedIn = null; render(); return; }
    Promise.resolve().then(function () { return c.auth.getSession(); }).then(function (r) { signedIn = !!(r && r.data && r.data.session); }, function () { signedIn = false; }).then(render);
  }
  $('ai-optin').addEventListener('change', function () { var want = $('ai-optin').checked; if (!save(want)) { /* could not persist: show the real state */ } render(); });
  $('lang').addEventListener('change', render);
  document.addEventListener('bolkhata-language-render', render);
  document.addEventListener('bolkhata-interpret-state', render);
  document.addEventListener('bolkhata-judge-state', render);
  document.addEventListener('bolkhata-account-loaded', checkSession);
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) render(); });
  var c0 = window.BolKhataCloudClient; if (c0 && c0.auth && typeof c0.auth.onAuthStateChange === 'function') { try { c0.auth.onAuthStateChange(function () { checkSession(); }); } catch (e) { /* ignore */ } }
  render(); checkSession();
})();
