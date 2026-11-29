// BolKhata stockouts and requested brands. No stock levels or orders are inferred.
//
// INTEGRATION CONTRACT (additive): draft(text, opts) is the voice entry point. It NEVER saves.
//   opts: { knownBrands:[...], explicit:{item,brand,pack,quantity,kind,count} }  (owner-typed form fields win)
//   -> { ok:true, draft:{kind,item,brand,pack,quantity,count,note}, review:[], warnings:[] }
//   -> { ok:false, reason:'needs_review'|'empty'|'not_restock'|'parser_unavailable', detail, draft?, review:[{fields,reason,detail,options}], warnings }
//   draft.pack is the pack SIZE text (e.g. "500g"); draft.quantity is how many packs/units the shop wants
//   (e.g. "2 packet"); draft.count is the REQUEST count (customers who asked), never a pack size.
//   Only when ok:true may the app call add(store, draft). A review must be shown and corrected by the owner
//   (call draft() again with explicit:{...}); summarize(draft, 'hi'|'en') gives a read-back sentence.
//   Needs public/parser.js loaded first in the browser (BolKhataParser global).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BolKhataStock = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var P = (typeof module === 'object' && module.exports) ? require('./parser.js') : (typeof self !== 'undefined' ? self.BolKhataParser : undefined);
  function clean(s) { return String(s || '').trim().replace(/\s+/g, ' '); }
  function key(s) { return clean(s).toLowerCase(); }
  function createStore() { return { nextId: 1, items: [], requests: [] }; }
  function parse(text) {
    var s = clean(text).replace(/[.!?]+$/, '');
    var dev = {'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'};
    s = s.replace(/[०-९]/g,function(c){return dev[c];});
    var hindi = s.match(/^(\d+|एक|दो|तीन)\s+लोगों?\s+ने\s+(.+?)(?:\s+ब्रांड)?\s+(?:मांगा|माँगा)$/);
    if(hindi){var hn={'एक':1,'दो':2,'तीन':3};return {ok:true,kind:'request',item:'',brand:clean(hindi[2]),pack:'',quantity:'',count:hn[hindi[1]]||Number(hindi[1])};}
    var m = s.match(/^(.+?)\s+(?:khatam(?: ho gay[ae])?|out of stock|खत्म(?: हो ग[एया]+)?)$/i);
    if (m) return { ok: true, kind: 'stockout', item: clean(m[1]), brand: '', pack: '', quantity: '', count: 1 };
    m = s.match(/^(?:(\d+|ek|do|teen|one|two|three)\s+(?:customers?\s+ne|logon?\s+ne)\s+)?(.+?)\s+(?:brand\s+)?(?:maanga|manga|mang[ae]|requested|मांगा|माँगा)$/i);
    if (m) {
      if (/लोग|customers?\s+ne|logon?\s+ne/i.test(m[2])) return {ok:false,detail:'Request count or brand is unclear. Fill the brand and count separately before confirming.'};
      var nums = { ek: 1, do: 2, teen: 3, one: 1, two: 2, three: 3 };
      return { ok: true, kind: 'request', item: '', brand: clean(m[2]).replace(/\s+brand$/i, ''), pack: '', quantity: '', count: m[1] ? (nums[key(m[1])] || Number(m[1])) : 1 };
    }
    return { ok: false, detail: 'Choose stockout or brand request and enter the details below. Nothing is saved until you confirm.' };
  }

  function draft(text, opts) {
    if (!P || typeof P.parseRestock !== 'function') return { ok: false, reason: 'parser_unavailable', detail: 'Parser not loaded. Fill the fields by hand.', review: [], warnings: [] };
    opts = opts || {};
    var ex = opts.explicit || {};
    var r = P.parseRestock(text, { knownBrands: opts.knownBrands, explicit: ex });
    if (!r.intent) return { ok: false, reason: r.reason, detail: r.detail, review: [], warnings: [] };
    var i = r.intent, review = (r.review || []).slice();
    var cues = i.cues || [];
    var kind = ex.kind === 'stockout' || ex.kind === 'request' ? ex.kind : '';
    var count = 1;
    if (!kind) {
      var hasReq = cues.indexOf('request') !== -1 || i.requestCount !== null;
      var hasOut = cues.indexOf('stockout') !== -1;
      if (hasReq && hasOut) review.push({ fields: ['kind'], reason: 'kind_unclear', detail: 'Both stockout and customer request heard. Choose one.', options: ['stockout', 'request'] });
      else if (hasReq) kind = 'request';
      else if (hasOut) kind = 'stockout';
      else review.push({ fields: ['kind'], reason: 'kind_unclear', detail: 'Is this a stockout or a customer brand request?', options: ['stockout', 'request'] });
    }
    if (kind === 'request') {
      if (ex.count !== undefined && ex.count !== '') count = Number(ex.count);
      else if (i.requestCount !== null) count = i.requestCount;
      else review.push({ fields: ['count'], reason: 'request_count_missing', detail: 'How many customers asked? Request count is not heard.', options: [] });
      if (!i.brand && !(ex.brand && clean(ex.brand))) review.push({ fields: ['brand'], reason: 'brand_missing', detail: 'Which brand was requested?', options: [] });
    }
    if (kind === 'stockout' && !i.item && !review.some(function (x) { return x.reason === 'item_missing'; })) review.push({ fields: ['item'], reason: 'item_missing', detail: 'Which item is out of stock?', options: [] });
    var d = { kind: kind, item: i.item, brand: i.brand, pack: i.packText, quantity: i.quantityText, count: kind === 'request' ? count : undefined, note: i.note };
    if (d.count === undefined) delete d.count;
    var out = { draft: d, review: review, warnings: r.warnings || [] };
    if (review.length) { out.ok = false; out.reason = 'needs_review'; out.detail = review[0].detail; return out; }
    var v = validate(d);
    if (v) { out.ok = false; out.reason = 'needs_review'; out.detail = v; out.review = [{ fields: [], reason: 'invalid', detail: v, options: [] }]; return out; }
    out.ok = true; return out;
  }
  function summarize(d, lang) {
    if (!d) return '';
    var hi = lang === 'hi';
    var bits = [clean(d.brand), clean(d.item)].filter(Boolean).join(' ');
    var pack = clean(d.pack) ? (hi ? ', पैक ' : ', pack ') + clean(d.pack) : '';
    var qty = clean(d.quantity) ? (hi ? ', मात्रा ' : ', quantity ') + clean(d.quantity) : '';
    if (d.kind === 'request') return (hi ? clean(String(d.count)) + ' ग्राहकों ने ' + bits + ' मांगा' : d.count + ' customer' + (Number(d.count) === 1 ? '' : 's') + ' asked for ' + bits) + pack + qty;
    return bits + (hi ? ' खत्म' : ' is out of stock') + pack + qty;
  }
  function validate(d) {
    if (!d || !['stockout', 'request'].includes(d.kind)) return 'Choose stockout or brand request.';
    if (d.kind === 'stockout' && !clean(d.item)) return 'Item is required.';
    if (d.kind === 'request' && !clean(d.brand)) return 'Requested brand is required.';
    if (d.kind === 'request' && (!Number.isSafeInteger(Number(d.count)) || Number(d.count) < 1 || Number(d.count) > 1000000)) return 'Request count must be a whole number from 1 to 1000000.';
    return '';
  }
  function add(store, d) {
    var error = validate(d);
    if (error) return { ok: false, error: error };
    var row = { id: store.nextId++, item: clean(d.item), brand: clean(d.brand), pack: clean(d.pack), quantity: clean(d.quantity), note: clean(d.note), done: false };
    if (d.kind === 'stockout') store.items.push(row);
    else {
      var existing = store.requests.find(function (r) { return key(r.brand) === key(row.brand) && key(r.item) === key(row.item) && key(r.pack) === key(row.pack); });
      if (existing) { existing.count += Number(d.count); return { ok: true, row: existing }; }
      row.count = Number(d.count); store.requests.push(row);
    }
    return { ok: true, row: row };
  }
  function markDone(store, id, done) {
    var row = store.items.find(function (r) { return r.id === id; });
    if (!row) return false;
    row.done = !!done; return true;
  }
  function topRequests(store) { return store.requests.slice().sort(function (a, b) { return b.count - a.count || a.id - b.id; }); }
  return { createStore: createStore, parse: parse, draft: draft, summarize: summarize, validate: validate, add: add, markDone: markDone, topRequests: topRequests };
});
