// Round 4: unrecognised number tails and operators refuse; Hindi 1-99; settled-debt phrasing keeps money-received direction.
const test = require('node:test'), a = require('node:assert/strict'), P = require('../public/parser');
const K = ['Ramesh', 'Sunil Das', 'Sita Devi'];
const ok = (t, k) => { const r = P.parse(t, k || K); a.equal(r.ok, true, t + ' -> ' + JSON.stringify(r)); return r.intent; };
const asks = (t, reason) => { const r = P.parse(t, K); a.equal(r.ok, false, t + ' should ask'); if (reason) a.equal(r.reason, reason, t); return r; };

test('spoken 21-99 after sau/hazar/lakh gives the exact amount', () => {
  for (const [t, rs] of [['ek sau ikkees', 121], ['do sau ikkees', 221], ['ek hazar ikkees', 1021], ['ek sau baavan', 152], ['ek sau pachis rupaye', 125], ['ek sau aur pachis', 125],
    ['teen sau pachis', 325], ['ek hazar do sau pachis', 1225], ['ek sau इक्कीस', 121], ['nau sau ninyanve', 999], ['nau hazar nau sau ninyanve', 9999],
    ['नौ हजार नौ सौ निन्यानवे रुपये', 9999], ['ikkees rupaye', 21], ['chaar sau', 400], ['panch sau', 500], ['paach sau', 500], ['pach sau', 500], ['छ सौ', 600], ['छे सौ', 600],
    ['पचीस सौ', 2500], ['अढाई हजार', 2500], ['साढे तीन सौ', 350], ['साढ़े तीन सौ', 350], ['डेढ हजार', 1500]]) {
    const i = ok('Ramesh ne ' + t + ' jama kiye'); a.equal(i.paise, rs * 100, t); a.equal(i.type, 'repayment', t); a.equal(i.customer, 'Ramesh', t);
  }
  a.equal(ok('रमेश को साढे तीन सौ उधार दिया').paise, 35000);
});

test('an unknown token after an open scale chunk refuses instead of truncating', () => {
  for (const t of ['ek sau ikkeesss', 'ek sau xyzzy', 'ek hazar baavann', 'do sau pachisz']) asks('Ramesh ne ' + t + ' jama kiye', 'ambiguous_amount');
  a.equal(ok('Ramesh ne paanch sau ka saaman diya jama').paise, 50000);
});

test('operators, rates, double and unknown scale suffixes refuse', () => {
  for (const t of ['100 x 2', '50 x 2', '2 x 100', '2 * 100', '2 into 100', '3 x 40', '2 kilo x 50', '100 rs per kilo 5 kilo', '100 ka double', '2 mil', '10.11'])
    asks('Ramesh ne ' + t + ' jama kiye', 'ambiguous_amount');
  a.equal(ok('Ramesh ne 500 mil gaye').paise, 50000);
  a.equal(ok('Ramesh ko 10.50 udhaar diya').paise, 1050);
  a.equal(ok('Ramesh ne 1.5 lakh jama kiye').paise, 15000000);
});

test('shop-owes wording asks; customer-owes stays credit', () => {
  for (const t of ['Ramesh ko 500 dena baaki hai', 'Ramesh ko 500 dena hai', 'Ramesh ko 500 dene baaki hain']) asks(t, 'ambiguous_direction');
  a.equal(ok('Ramesh ko 500 lena baaki hai').type, 'credit');
});

test('settled-debt and receipt phrasing is a repayment (money received)', () => {
  for (const t of ['Ramesh ne 500 chuka diye', 'Ramesh ne 500 lauta diye', 'Sunita ne 500 chuka diya', 'Ramesh ne udhaar chukaya 500', 'Ramesh ne 500 udhaar wapas kiya', 'Ramesh ka udhaar 500 jama',
    'Ramesh ne 500 bhej diye', 'Ramesh se 500 mile', 'Ramesh se 500 aaye', 'Ramesh se 500 vasool kiye', 'रमेश से 500 मिले', 'रमेश ने 500 लौटाए', 'रमेश ने 500 चुकाए']) {
    const i = ok(t); a.equal(i.type, 'repayment', t); a.equal(i.paise, 50000, t);
  }
  a.equal(P.parse('Udhaar Ramesh ne 100 rupaye jama kiye').reason, 'conflicting_type');
  a.equal(P.parse('Ramesh ne 200 rupaye udhaar diye').reason, 'conflicting_type');
  a.equal(ok('Ramesh ko 500 udhaar diya').type, 'credit');
});

test('relation words ask; first-name and typed new names keep behaviour', () => {
  const r = asks('Ramesh ke bete ne 500 diye', 'ambiguous_name'); a.equal(r.candidates.length, 2);
  a.equal(ok('Ramesh Traders ko 500 udhaar').customer, 'ramesh traders');
  a.equal(ok('Suresh K ne 500 diye').customer, 'suresh k');
  a.equal(ok('Sunil ne 500 diye').customer, 'sunil');
});

test('corrections change the amount or ask, never rename to a leftover token', () => {
  const base = { customer: 'Ramesh', paise: 10000, type: 'credit', note: 'x' };
  for (const [c, rs] of [['nahi साढे तीन सौ', 350], ['nahi nau sau ninyanve', 999], ['nahi ek sau ikkees', 121]]) {
    const r = P.applyCorrection(base, c, K); a.equal(r.ok, true, c); a.equal(r.intent.customer, 'Ramesh', c); a.equal(r.intent.paise, rs * 100, c);
  }
  for (const c of ['nahi aaj', 'nahi 100 x 2', 'nahi 2 mil']) a.equal(P.applyCorrection(base, c, K).ok, false, c);
  for (const c of [{ customer: null }, { customer: 123 }, { customer: {} }, { customer: ['a'] }]) a.equal(P.applyCorrection(base, c, K).ok, false, JSON.stringify(c));
});
