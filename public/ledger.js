// BolKhata ledger: customers, balances, history, undo. Pure logic, no DOM.
// Money is integer paise. Credit increases what the customer owes;
// repayment decreases it. Shared between browser app and node tests.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BolKhataLedger = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function createLedger() {
    return {
      customers: {},   // name -> balance paise (can be negative = advance)
      history: [],     // { seq, customer, paise, type, note, at, undone }
      seq: 0
    };
  }

  // Returns { ok, entry?, balance?, error? }. Applies or explains; no partial writes.
  function applyEntry(ledger, intent) {
    if (!ledger || !intent) return { ok: false, error: 'missing ledger or intent' };
    if (!intent.customer || typeof intent.customer !== 'string') return { ok: false, error: 'customer missing' };
    if (!Number.isSafeInteger(intent.paise) || intent.paise <= 0) return { ok: false, error: 'amount must be positive paise' };
    if (intent.type !== 'credit' && intent.type !== 'repayment') return { ok: false, error: 'unknown entry type' };

    if (intent.dueDate) { var date = new Date(intent.dueDate + 'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(intent.dueDate) || isNaN(date) || date.toISOString().slice(0,10) !== intent.dueDate) return { ok: false, error: 'invalid promised date' }; }
    if (['__proto__','constructor','prototype'].includes(intent.customer)) return {ok:false,error:'Use a different customer name'};
    var name = intent.customer;
    var before = ledger.customers[name] || 0;
    var delta = intent.type === 'credit' ? intent.paise : -intent.paise;
    var after = before + delta;
    if(!Number.isSafeInteger(after))return {ok:false,error:'Amount exceeds safe money range'};

    var idBytes=new Uint8Array(16);if(typeof crypto!=='undefined'&&crypto.getRandomValues)crypto.getRandomValues(idBytes);else return {ok:false,error:'Secure transaction IDs unavailable. Nothing saved.'};
    ledger.seq += 1;
    var entry = {
      id:Array.from(idBytes).map(function(n){return n.toString(16).padStart(2,'0');}).join(''),
      seq: ledger.seq,
      customer: name,
      paise: intent.paise,
      type: intent.type,
      note: intent.note || '',
      dueDate: intent.dueDate || '',
      at: new Date().toISOString(),
      undone: false
    };
    ledger.customers[name] = after;
    ledger.history.push(entry);
    return { ok: true, entry: entry, balance: after };
  }

  // Undoes the newest non-undone entry. Returns { ok, balance?, error? }.
  function undoLast(ledger, customer) {
    if (!ledger) return { ok: false, error: 'missing ledger' };
    for (var i = ledger.history.length - 1; i >= 0; i--) {
      var e = ledger.history[i];
      if (e.undone) continue;
      if (customer && e.customer !== customer) continue;
      e.undone = true;
      var delta = e.type === 'credit' ? -e.paise : e.paise;
      ledger.customers[e.customer] = (ledger.customers[e.customer] || 0) + delta;
      return { ok: true, entry: e, balance: ledger.customers[e.customer] };
    }
    return { ok: false, error: 'nothing to undo' };
  }

  function balanceOf(ledger, name) {
    return (ledger && ledger.customers[name]) || 0;
  }

  function listCustomers(ledger) {
    return Object.keys(ledger.customers).sort(function (a, b) { return a.localeCompare(b); });
  }

  function normName(n) {
    return String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      var t = prev; prev = cur; cur = t;
    }
    return prev[n];
  }

  // User-reviewed duplicate candidates: same name after case/space
  // normalization, substring containment, or edit distance <= 2 within the
  // same script. Never merges anything; the UI only offers a pick.
  // Cross-script equivalents (ramesh vs its Devanagari form) cannot be
  // detected offline and stay a documented limitation.
  function findSimilarCustomers(ledger, name) {
    var target = normName(name);
    if (!target) return [];
    return listCustomers(ledger).filter(function (c) {
      var cn = normName(c);
      if (cn === target) return false; // exact match is not a duplicate hint
      if (cn.indexOf(target) !== -1 || target.indexOf(cn) !== -1) return true;
      if (Math.abs(cn.length - target.length) > 2) return false;
      return levenshtein(cn, target) <= 2;
    });
  }

  return {
    createLedger: createLedger,
    applyEntry: applyEntry,
    undoLast: undoLast,
    balanceOf: balanceOf,
    listCustomers: listCustomers,
    findSimilarCustomers: findSimilarCustomers
  };
});
