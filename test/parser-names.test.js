// Regression: item words, quantities and fillers must never be absorbed into customer names.
const test = require('node:test'), a = require('node:assert/strict'), P = require('../public/parser');
const K = ['Ramesh', 'Ramesh Kumar', 'Suresh', 'Harsh', 'Sita Devi', 'Sita Rani', 'रमेश'];

test('quantity and item words are not part of the customer (credit)', () => {
  const cases = [
    ['Ramesh ne 2 kilo chini 100 rupaye udhaar liya', 'Ramesh', 10000],
    ['Ramesh ne 3 packet maggi 45 rs udhaar', 'Ramesh', 4500],
    ['Ramesh ne do kilo chini sau rupaye udhaar liya', 'Ramesh', 10000],
    ['Ramesh ne aadha kilo dal 40 rs udhaar liya', 'Ramesh', 4000],
    ['Ramesh ne 2kg atta 80 rupaye udhaar', 'Ramesh', 8000],
    ['Ramesh ne chini ka 100 udhaar liya', 'Ramesh', 10000],
    ['Sold 2 kg sugar to Ramesh for 100 rupees', 'Ramesh', 10000],
    ['रमेश ने 2 किलो चीनी 100 रुपये उधार लिया', 'रमेश', 10000]
  ];
  for (const [t, name, paise] of cases) {
    const r = P.parse(t, K); a.equal(r.ok, true, t);
    a.equal(r.intent.customer, name, t); a.equal(r.intent.paise, paise, t); a.equal(r.intent.type, 'credit', t);
  }
  a.equal(P.parse('Ramesh ne 2 kilo chini 100 rupaye udhaar liya').intent.customer, 'ramesh'); // no known list
  a.equal(P.parse('Mohan ne 2 kilo chini 100 rupaye udhaar liya').intent.customer, 'mohan');
});

test('received money keeps repayment direction with goods words around', () => {
  for (const t of ['Ramesh ne 2 kilo chini ke 100 rupaye jama kiye', 'Ramesh ne 100 rupaye jama kiye 2 kilo chini ke', 'रमेश ने 2 किलो चीनी के 100 रुपये जमा किए', 'Received 100 rupees from Ramesh', 'Ramesh ne 2 kilo chini ke 100 rupaye diye']) {
    const r = P.parse(t, K); a.equal(r.ok, true, t); a.equal(r.intent.type, 'repayment', t); a.equal(r.intent.paise, 10000, t);
    a.match(r.intent.customer, /^(Ramesh|रमेश|Ramesh Kumar)$/, t);
  }
  a.equal(P.parse('Ramesh Kumar ne 2 kilo chini ke 100 rupaye diye', K).intent.customer, 'Ramesh Kumar');
});

test('"rs" inside a name is not rewritten as money (Harsh)', () => {
  const r = P.parse('Harsh ne 100 rupaye jama kiye', K);
  a.equal(r.ok, true); a.equal(r.intent.customer, 'Harsh');
  a.equal(P.parse('harsh ne rs100 jama kiye').intent.customer, 'harsh');
});

test('ambiguous names and amounts ask, never guess', () => {
  let r = P.parse('Sita ne 2 kilo chini 100 jama kiye', K);
  a.equal(r.ok, false); a.equal(r.reason, 'ambiguous_name'); a.deepEqual(r.candidates, ['Sita Devi', 'Sita Rani']);
  r = P.parse('Ramesh aur Suresh 100 udhaar', K);
  a.equal(r.ok, false); a.equal(r.reason, 'ambiguous_name'); a.deepEqual(r.candidates, ['Ramesh', 'Suresh']);
  r = P.parse('Ramesh ne Suresh ko 100 udhaar diya'); // two names, no known list
  a.equal(r.ok, false); a.equal(r.reason, 'ambiguous_name'); a.equal(r.candidates.length, 2);
  r = P.parse('Ramesh ne 2 kilo chini 100 rupaye 50 rupaye udhaar', K);
  a.equal(r.ok, false); a.equal(r.reason, 'ambiguous_amount'); a.deepEqual(r.candidates, [5000, 10000]);
  r = P.parse('Ramesh ne 2 chini 100 udhaar', K); // "2 chini" is a counted item, 100 is the money
  a.equal(r.ok, true); a.equal(r.intent.paise, 10000);
  a.equal(P.parse('Ramesh ne 2 chini udhaar', K).ok, false);
  a.equal(P.parse('Ramesh ne 2 kilo chini udhaar liya', K).reason, 'no_amount'); // quantity is not money
  a.equal(P.parse('udhaar 100 rupaye').reason, 'no_customer');
});

test('owner corrections ignore goods words and negated names', () => {
  const base = { customer: 'Ramesh', paise: 10000, type: 'credit', note: 'x' };
  let r = P.applyCorrection(base, '2 kilo chini 150 hai', K);
  a.equal(r.ok, true); a.deepEqual(r.changed, ['paise']); a.equal(r.intent.customer, 'Ramesh'); a.equal(r.intent.type, 'credit');
  r = P.applyCorrection(base, 'Ramesh nahi Suresh', K);
  a.equal(r.ok, true); a.equal(r.intent.customer, 'Suresh'); a.equal(r.intent.paise, 10000);
  r = P.applyCorrection(base, 'naam Sita', K);
  a.equal(r.ok, false); a.equal(r.reason, 'ambiguous_name'); a.equal(r.candidates.length, 2);
  a.equal(base.customer, 'Ramesh'); // not mutated
});
