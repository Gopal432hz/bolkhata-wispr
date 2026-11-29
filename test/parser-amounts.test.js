// Regression: comma/multiplier/paise amounts must never silently shrink; junk words stay out of names.
const test = require('node:test'), a = require('node:assert/strict'), P = require('../public/parser');
const money = (t, k) => { const r = P.parse(t, k); a.equal(r.ok, true, t); return r.intent; };

test('comma amounts keep full value (Indian and western grouping, symbols, Devanagari)', () => {
  for (const [t, paise] of [['ramesh ko 1,200 rupaye udhaar', 120000], ['ramesh ko Rs 12,500 udhaar', 1250000], ['ramesh ko Rs. 1,200 udhaar', 120000],
    ['ramesh ko ₹1,200 udhaar', 120000], ['ramesh ko 1,20,000 udhaar', 12000000], ['ramesh ko 1,234 udhaar', 123400], ['रमेश ने १,२०० रुपये जमा किए', 120000],
    ['ramesh ko 2 kilo chini 1,200 rupaye udhaar', 120000]]) a.equal(money(t).paise, paise, t);
});
test('malformed comma grouping asks', () => {
  for (const t of ['ramesh ko 1,2,00 udhaar', 'ramesh ko 12,34 udhaar', 'ramesh ne 1,1 jama kiye']) {
    const r = P.parse(t); a.equal(r.ok, false, t); a.equal(r.reason, 'ambiguous_amount', t); a.ok(r.candidates.length >= 1);
  }
  a.equal(P.applyCorrection({ customer: 'Ramesh', paise: 100, type: 'credit' }, 'nahi 1,500 hai').intent.paise, 150000);
});
test('digit + multiplier and paise', () => {
  for (const [t, paise] of [['ramesh ko 2 hazar udhaar', 200000], ['ramesh ko 2 hazaar rupaye udhaar', 200000], ['ramesh ko 2 thousand udhaar', 200000], ['रमेश को २ हज़ार उधार', 200000],
    ['ramesh ko 5 sau udhaar', 50000], ['ramesh ko ek lakh udhaar', 10000000], ['ramesh ko 1.5 lakh udhaar', 15000000], ['ramesh ko 2 hazar rs udhaar', 200000],
    ['ramesh ko do hazaar udhaar', 200000], ['ramesh ko paanch sau udhaar', 50000], ['ramesh ko 50 paise udhaar', 50]]) {
    const i = money(t); a.equal(i.paise, paise, t); a.equal(i.customer.toLowerCase().replace(/[^a-zऀ-ॿ]/g, ''), t.includes('रमेश') ? 'रमेश' : 'ramesh', t);
  }
  a.equal(P.parse('ramesh ko 20 lakh udhaar').reason, 'no_amount'); // above MAX_RUPEES
  a.equal(P.parse('ramesh ko 2 hazar 5 sau udhaar').reason, 'ambiguous_amount');
  a.equal(P.parse('ramesh ko 50.5 paise udhaar').reason, 'ambiguous_amount');
  a.equal(P.parse('ramesh ne 100 rupaye jama kiye').intent.type, 'repayment');
});
test('function words are not part of the name', () => {
  a.equal(money('ramesh ko 100 udhaar 2026-12-05 tak').customer, 'ramesh');
  a.equal(money('paid 200 by ramesh').customer, 'ramesh');
  a.equal(money('ramesh took 200 on credit').customer, 'ramesh');
  a.equal(money('ramesh took 200 on credit', ['Ramesh']).customer, 'Ramesh');
});
test('restock: customer word, two items, stock-out phrasing', () => {
  let r = P.parseRestock('customer ne Surf Excel maanga'); a.notEqual(r.intent.item, 'customer'); a.equal(r.intent.brand, 'Surf Excel');
  r = P.parseRestock('biscuits khatam hai aur atta khatam'); a.equal(r.ok, false); a.equal(r.review[0].reason, 'multiple_items'); a.deepEqual(r.review[0].options, ['biscuits', 'atta']);
  for (const t of ['sugar out of stock', 'sugar stock out']) { r = P.parseRestock(t); a.equal(r.ok, true, t); a.equal(r.intent.item, 'sugar'); a.ok(r.intent.cues.includes('stockout')); }
});
