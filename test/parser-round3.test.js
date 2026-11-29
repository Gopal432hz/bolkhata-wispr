// Round 3: wrong money / person / direction must be refused or parsed exactly, never guessed.
const test = require('node:test'), a = require('node:assert/strict'), P = require('../public/parser');
const K = ['Ramesh', 'Sunil Das', 'Ek Nath', 'Teen Dev', 'Char Singh'];
const ok = (t, k) => { const r = P.parse(t, k || K); a.equal(r.ok, true, t + ' -> ' + JSON.stringify(r)); return r.intent; };
const asks = (t, reason, k) => { const r = P.parse(t, k || K); a.equal(r.ok, false, t + ' should ask'); if (reason) a.equal(r.reason, reason, t); return r; };

test('H1/H2 trailing verb "do" and bare counts are never the amount', () => {
  for (const t of ['Ramesh ko udhaar do', 'Ramesh ko udhaar likh do', 'Ramesh ko udhaar de do', 'Ramesh ko do kilo chini udhaar likh do', 'Ramesh ko chai udhaar do',
    'Ramesh ko ek chai udhaar', 'Ramesh ko do samose ka udhaar', 'Ramesh ne ek baar jama']) asks(t);
  a.equal(ok('Ramesh ko ek chai 50 rs udhaar').paise, 5000);
  a.equal(ok('Ramesh ko udhaar do sau').paise, 20000);
});

test('H3 known number-word names resolve first; unknown collisions ask', () => {
  for (const [t, name, paise] of [['Sunil Das ne paanch sau jama kiye', 'Sunil Das', 50000], ['Ek Nath ko paanch sau udhaar', 'Ek Nath', 50000],
    ['Teen Dev ko sau udhaar', 'Teen Dev', 10000], ['Char Singh ne do sau jama kiye', 'Char Singh', 20000]]) { const i = ok(t); a.equal(i.customer, name, t); a.equal(i.paise, paise, t); }
  for (const t of ['Ek Nath ko paanch sau udhaar', 'Sunil Das ne paanch sau jama kiye', 'Char Singh ne do sau jama kiye']) {
    const r = asks(t, 'ambiguous_name', []); a.equal(r.candidates.length, 2, t);
  }
});

test('H4/H6/H7 spaced k, odd decimals and spaced digits ask', () => {
  for (const t of ['Ramesh ko 2 k udhaar', 'Ramesh ko 25 k udhaar', 'Ramesh ko .5 lakh udhaar', 'Ramesh ko 0.001 lakh udhaar', 'Ramesh ko 1.555 lakh udhaar', 'Ramesh ko 3.14159 hazar udhaar', 'Ramesh ko ₹ 1 2 0 0 udhaar']) asks(t, 'ambiguous_amount');
  a.equal(P.applyCorrection({ customer: 'Ramesh', paise: 100, type: 'credit' }, 'nahi ₹ 1 5 0', K).ok, false);
});

test('H5 number-word vocabulary and unknown scale modifiers', () => {
  for (const [w, rs] of [['adhai sau', 250], ['paun sau', 75], ['pauna sau', 75], ['saade teen sau', 350], ['sade teen sau', 350], ['saadhe teen sau', 350], ['साढ़े तीन सौ', 350],
    ['chhah sau', 600], ['cheh sau', 600], ['che sau', 600], ['chhey sau', 600], ['pachhtar rupaye', 75], ['पन्द्रह रुपये', 15], ['पच्चीस रुपये', 25], ['डेढ़ हजार', 1500],
    ['aadha lakh', 50000], ['paanch hazaar paanch sau', 5500], ['twenty five rupees', 25]]) a.equal(ok('Ramesh ko ' + w + ' udhaar').paise, rs * 100, w);
  asks('Ramesh ko xyz sau udhaar', 'ambiguous_amount');
  asks('Ramesh ko xyz hazar udhaar', 'ambiguous_amount');
});

test('H8/H9/H10 malformed compounds ask', () => {
  for (const w of ['5 hazar 5 sau rs', 'teen hazar 5', '100 do sau', 'sau sau', 'ek sau do sau', 'hazar sau', 'paanch paanch', 'ek ek', 'do teen']) asks('Ramesh ko ' + w + ' udhaar', 'ambiguous_amount');
});

test('H11/H12 dates and unknown quantity nouns are not money', () => {
  for (const w of ['12 november', '15 nov', 'nov 15', '15 tarikh', '2 tin', '2 set', '2 meter', '5 din', '5 percent', '5 %', '2 samose', '12 anday', '2 quintal', '2 tola']) {
    const r = P.parse('Ramesh ko ' + w + ' udhaar', K); a.equal(r.ok, false, w); a.ok(r.reason === 'no_amount' || r.reason === 'ambiguous_amount', w);
  }
  a.equal(ok('Ramesh ko 2 tin chai 100 rs udhaar').paise, 10000);
  a.equal(ok('Ramesh ko 500 udhaar 10th november ko').paise, 50000);
});

test('H13/H14 signs, PIN codes and bare years ask', () => {
  for (const w of ['- 100', 'minus 100', '-100']) asks('Ramesh ko ' + w + ' udhaar', 'ambiguous_amount');
  for (const t of ['Ramesh ko udhaar diya 400001', 'Ramesh ko pin 400001 udhaar', 'Ramesh ko 2026 udhaar']) asks(t, 'ambiguous_amount');
  a.equal(ok('Ramesh ko Rs 2026 udhaar').paise, 202600);
  a.equal(ok('Ramesh ko 1,50,000 udhaar').paise, 15000000);
  a.equal(ok('Ramesh ko 2026-12-05 tak 100 udhaar').paise, 10000);
});

test('corrections: leftovers never rename, bad inputs fail', () => {
  const base = { customer: 'Ramesh', paise: 10000, type: 'credit', note: 'x' };
  for (const c of ['nahi 2 k', 'nahi 15 tarikh', 'nahi 12 november', 'nahi -150', 'nahi 150 -', 'naam Das']) a.equal(P.applyCorrection(base, c, K).ok, false, c);
  let r = P.applyCorrection(base, 'nahi adhai sau', K); a.equal(r.intent.paise, 25000); a.equal(r.intent.customer, 'Ramesh');
  r = P.applyCorrection(base, 'nahi डेढ़ हजार', K); a.equal(r.intent.paise, 150000);
  r = P.applyCorrection(base, 'nahi Sunil Das ko do sau', K); a.equal(r.intent.customer, 'Sunil Das'); a.equal(r.intent.paise, 20000);
  for (const c of [{ customer: null }, { customer: 123 }, { customer: {} }, { customer: ['a'] }]) a.equal(P.applyCorrection(base, c, K).ok, false, JSON.stringify(c));
  a.equal(P.applyCorrection([], { paise: 100 }, K).ok, false);
  a.equal(P.applyCorrection({}, { paise: 100 }, K).ok, false);
  a.equal(P.applyCorrection(base, { paise: 5000 }, K).intent.paise, 5000);
});

test('outgoing payment wording asks; clear receipts and credits keep direction', () => {
  for (const t of ['paid 500 to Ramesh', 'Ramesh ko 500 paid', 'Ramesh ko 500 wapas diye', 'Ramesh ko 500 wapas', 'gave Ramesh 500 back']) asks(t, 'ambiguous_direction');
  for (const t of ['Ramesh ne 500 diye', 'Ramesh se 500 mile', 'received 500 from Ramesh', 'Ramesh paid 500', 'Ramesh ne 500 jama kiye', 'paid 500 by Ramesh']) { const i = ok(t); a.equal(i.type, 'repayment', t); a.equal(i.customer, 'Ramesh', t); }
  a.equal(ok('Ramesh ko 500 udhaar diya').type, 'credit');
});

test('names: phone, weekday, upi, date and function words are not candidates', () => {
  a.equal(ok('Ramesh bought 500 on credit').customer, 'Ramesh');
  a.equal(ok('Ramesh (9876543210) ko 1000 udhaar diya').customer, 'Ramesh');
  for (const t of ['Ramesh ko 500 udhaar upi se', 'Ramesh ko 500 udhaar somvar ko', 'Ramesh ko 500 udhaar monday ko', 'Ramesh ko 500 udhaar 10th november ko', 'Ramesh ko kilo ke hisab se 500 udhaar']) a.equal(ok(t).customer, 'Ramesh', t);
});

test('low: paise combos and impossible dates', () => {
  asks('Ramesh ko 100 rupaye 50 paise udhaar', 'ambiguous_amount');
  a.equal(asks('Ramesh ko 31/02 100 udhaar').reason, 'invalid_date');
  a.equal(asks('Ramesh ko 100 udhaar 31/04').reason, 'invalid_date');
});
