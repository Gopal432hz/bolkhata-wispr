// Keeps live status lines truthful across a language switch. The shared language module can only re-translate a status that is an exact known sentence; a status that
// was built from a known sentence plus a value (a revision number, an e-mail, an error detail) used to be replaced by "Language changed. Repeat the action...", which
// hid the real message. Here the known sentences inside it are translated and every other part (numbers, e-mail addresses, names, exact error details) is kept as it was.
// Nothing is translated that is not a known sentence, and nothing user-entered is ever rewritten.
(function () {
  'use strict';
  var pairs = window.BolKhataTranslations || {}, lang = document.getElementById('lang');
  if (!lang) return;
  var IDS = ['auto-status', 'account-status', 'push-status', 'reminder-status', 'photo-status', 'stock-status', 'supplier-status', 'supplier-match-status'];
  var GENERIC = ['Language changed. Repeat the action to see a new message.', pairs['Language changed. Repeat the action to see a new message.']];
  var en2hi = Object.keys(pairs).filter(function (k) { return k.length >= 6 && /[A-Za-z]/.test(k); }).sort(function (a, b) { return b.length - a.length; });
  var hi2en = en2hi.map(function (k) { return pairs[k]; }).filter(function (v, i, arr) { return v && arr.indexOf(v) === i; }).sort(function (a, b) { return b.length - a.length; });
  var rev = {}; en2hi.forEach(function (k) { rev[pairs[k]] = k; });
  function swap(text, list, map) {
    var out = text, changed = false;
    list.forEach(function (k) { if (out.indexOf(k) >= 0) { out = out.split(k).join(map(k)); changed = true; } });
    return changed ? out : null;
  }
  // text in the OTHER language -> text in the wanted language, or null when no known sentence is inside it
  function translate(text, toHindi) { return toHindi ? swap(text, en2hi, function (k) { return pairs[k]; }) : swap(text, hi2en, function (v) { return rev[v]; }); }
  var before = {};
  // capture-phase: runs before the shared module rewrites anything, so the real message is still available
  document.addEventListener('change', function (e) { if (e.target === lang) IDS.forEach(function (id) { var el = document.getElementById(id); before[id] = el ? el.textContent : ''; }); }, true);
  document.addEventListener('bolkhata-language-render', function () {
    var toHindi = lang.value === 'hi-IN';
    IDS.forEach(function (id) {
      var el = document.getElementById(id), was = before[id];
      if (!el || !was || GENERIC.indexOf(el.textContent) < 0) return; // the shared module handled it (exact sentence) or it is empty
      var t = translate(was, toHindi);
      if (t) el.textContent = t; // known sentence(s) translated, every other part untouched
      else el.textContent = was; // not translatable: keep the exact original rather than hide it behind a generic note
    });
    before = {};
  });
})();
