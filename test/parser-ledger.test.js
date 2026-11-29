'use strict';

var test = require('node:test');
var assert = require('node:assert');
var Parser = require('../public/parser.js');
var Ledger = require('../public/ledger.js');

// --- parser ---

test('parses Hinglish credit with digits', function () {
  var r = Parser.parse('Ramesh ko 120.50 rupaye udhaar');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.customer, 'ramesh');
  assert.strictEqual(r.intent.paise, 12050);
  assert.strictEqual(r.intent.type, 'credit');
});

test('parses Hinglish repayment', function () {
  var r = Parser.parse('Sunita ne 50 rs jama kiye');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.customer, 'sunita');
  assert.strictEqual(r.intent.paise, 5000);
  assert.strictEqual(r.intent.type, 'repayment');
});

test('parses English credit word order', function () {
  var r = Parser.parse('credit 200 rupees to Mohan');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.customer, 'mohan');
  assert.strictEqual(r.intent.paise, 20000);
});

test('parses word numbers (do sau)', function () {
  var r = Parser.parse('Ramesh ko do sau rupaye udhaar');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.paise, 20000);
});

test('parses word numbers (paanch hazaar)', function () {
  var r = Parser.parse('Sunita ko paanch hazaar udhaar');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.paise, 500000);
});

test('rejects missing amount without saving', function () {
  var r = Parser.parse('Ramesh ko udhaar');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'no_amount');
});

test('rejects missing type without saving', function () {
  var r = Parser.parse('Ramesh 120 rupaye');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'no_type');
});

test('rejects missing customer without saving', function () {
  var r = Parser.parse('120 rupaye udhaar');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'no_customer');
});

test('rejects zero amount', function () {
  var r = Parser.parse('Ramesh ko 0 rupaye udhaar');
  assert.strictEqual(r.ok, false);
});

test('rejects absurdly large amount', function () {
  var r = Parser.parse('Ramesh ko 99999999 rupaye udhaar');
  assert.strictEqual(r.ok, false);
});

test('rejects conflicting type words', function () {
  var r = Parser.parse('Ramesh ko 100 udhaar jama');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'conflicting_type');
});

test('rupee sign is understood', function () {
  var r = Parser.parse('Ramesh ko \u20B9120 udhaar');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.paise, 12000);
});

test('known customer casing is matched exactly', function () {
  var r = Parser.parse('RAMESH ko 10 udhaar', ['Ramesh']);
  assert.ok(r.ok);
  assert.strictEqual(r.intent.customer, 'Ramesh');
});

// --- ledger ---

test('credit then repayment math in paise', function () {
  var l = Ledger.createLedger();
  Ledger.applyEntry(l, { customer: 'a', paise: 12050, type: 'credit' });
  assert.strictEqual(Ledger.balanceOf(l, 'a'), 12050);
  Ledger.applyEntry(l, { customer: 'a', paise: 2000, type: 'repayment' });
  assert.strictEqual(Ledger.balanceOf(l, 'a'), 10050);
});

test('similar names stay separate', function () {
  var l = Ledger.createLedger();
  Ledger.applyEntry(l, { customer: 'ramesh', paise: 1000, type: 'credit' });
  Ledger.applyEntry(l, { customer: 'ramesh kumar', paise: 5000, type: 'credit' });
  assert.strictEqual(Ledger.balanceOf(l, 'ramesh'), 1000);
  assert.strictEqual(Ledger.balanceOf(l, 'ramesh kumar'), 5000);
});

test('undo restores exact previous balance and marks entry', function () {
  var l = Ledger.createLedger();
  Ledger.applyEntry(l, { customer: 'a', paise: 1000, type: 'credit' });
  var second = Ledger.applyEntry(l, { customer: 'a', paise: 3000, type: 'credit' });
  assert.strictEqual(Ledger.balanceOf(l, 'a'), 4000);
  var u = Ledger.undoLast(l, 'a');
  assert.ok(u.ok);
  assert.strictEqual(Ledger.balanceOf(l, 'a'), 1000);
  assert.strictEqual(second.entry.undone, true);
});

test('undo with nothing to undo fails cleanly', function () {
  var l = Ledger.createLedger();
  var u = Ledger.undoLast(l);
  assert.strictEqual(u.ok, false);
});

test('rejects invalid intents', function () {
  var l = Ledger.createLedger();
  assert.strictEqual(Ledger.applyEntry(l, { customer: 'a', paise: -5, type: 'credit' }).ok, false);
  assert.strictEqual(Ledger.applyEntry(l, { customer: 'a', paise: 100, type: 'gift' }).ok, false);
  assert.strictEqual(Ledger.applyEntry(l, { customer: '', paise: 100, type: 'credit' }).ok, false);
});

// --- formatting ---

test('Indian digit grouping', function () {
  assert.strictEqual(Parser.formatRupees(12050), '\u20B9120.50');
  assert.strictEqual(Parser.formatRupees(12345600), '\u20B91,23,456');
  assert.strictEqual(Parser.formatRupees(100000000), '\u20B910,00,000');
});

// --- Devanagari input (what hi-IN speech recognition typically returns) ---

test('parses Devanagari credit with ASCII digits', function () {
  var r = Parser.parse('रामेश को 120 रुपये उधार');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.customer, 'रामेश');
  assert.strictEqual(r.intent.paise, 12000);
  assert.strictEqual(r.intent.type, 'credit');
});

test('parses Devanagari repayment with Devanagari digits', function () {
  var r = Parser.parse('सुनीता ने ५० रुपये जमा किए');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.customer, 'सुनीता');
  assert.strictEqual(r.intent.paise, 5000);
  assert.strictEqual(r.intent.type, 'repayment');
});

test('parses Devanagari word numbers', function () {
  var r = Parser.parse('रामेश को दो सौ उधार');
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.intent.paise, 20000);
  var r2 = Parser.parse('सुनीता ने पचास रुपये वापस दिए');
  assert.ok(r2.ok, JSON.stringify(r2));
  assert.strictEqual(r2.intent.type, 'repayment');
  assert.strictEqual(r2.intent.paise, 5000);
});

test('Devanagari sentence missing amount asks back, no save', function () {
  var r = Parser.parse('रामेश को उधार');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'no_amount');
});

// ---------- duplicate-customer hint (user-reviewed, no auto-merge) ----------
test('findSimilarCustomers flags near-names without merging', () => {
  const L = Ledger.createLedger();
  Ledger.applyEntry(L, { customer: 'ramesh', paise: 10000, type: 'credit', note: '' });
  Ledger.applyEntry(L, { customer: 'sunita', paise: 5000, type: 'credit', note: '' });
  // case/space variants of the SAME normalized name are not duplicates
  assert.deepStrictEqual(Ledger.findSimilarCustomers(L, 'Ramesh'), []);
  assert.deepStrictEqual(Ledger.findSimilarCustomers(L, '  ramesh '), []);
  // typo within edit distance 2 is flagged
  assert.deepStrictEqual(Ledger.findSimilarCustomers(L, 'rames'), ['ramesh']);
  // substring containment is flagged (ramesh vs ramesh kumar)
  Ledger.applyEntry(L, { customer: 'ramesh kumar', paise: 4500, type: 'credit', note: '' });
  const sim = Ledger.findSimilarCustomers(L, 'ramesh kum');
  assert.ok(sim.includes('ramesh kumar'));
  // unrelated names are not flagged
  assert.deepStrictEqual(Ledger.findSimilarCustomers(L, 'suresh'), []);
  // empty input is safe
  assert.deepStrictEqual(Ledger.findSimilarCustomers(L, ''), []);
  // hint never changes the ledger: balances stay separate
  assert.strictEqual(Ledger.balanceOf(L, 'ramesh'), 10000);
  assert.strictEqual(Ledger.balanceOf(L, 'ramesh kumar'), 4500);
});

test('parses canonical kirana sentence with item words', () => {
  const r = Parser.parse('rames ne 200 ka saaman liya udhaar', []);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.intent.customer, 'rames');
  assert.strictEqual(r.intent.paise, 20000);
  assert.strictEqual(r.intent.type, 'credit');
});

// Regression: natural kirana phrasings found during demo-readiness review.
// Ambiguity must ask, never guess (no silent type inference).
test('taking goods without an explicit type asks for clarification', function () {
  var r = Parser.parse('Ramesh ne 500 rupaye ka saaman liya', []);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_type');
});

test('customer gave money is received; recipient-only wording still asks', function () {
  var r1 = Parser.parse('Ramesh ne 200 rupaye de diye', []);
  assert.equal(r1.ok, true);
  assert.equal(r1.intent.type, 'repayment');
  var r2 = Parser.parse('Ramesh ko 200 rupaye de diye', []);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'no_type');
});

test('explicit-type phrasings still parse: saaman udhaar liya, jama kiye', function () {
  var r1 = Parser.parse('Ramesh ne 500 rupaye ka saaman udhaar liya', []);
  assert.equal(r1.ok, true);
  assert.equal(r1.intent.customer, 'ramesh');
  assert.equal(r1.intent.paise, 50000);
  assert.equal(r1.intent.type, 'credit');
  var r2 = Parser.parse('Ramesh ne 200 rupaye jama kiye', []);
  assert.equal(r2.ok, true);
  assert.equal(r2.intent.type, 'repayment');
  assert.equal(r2.intent.paise, 20000);
});

test('common transliteration variants: pachaas and chalees', () => {
  const r1 = Parser.parse('Ramesh ne do sau pachaas udhaar liye', []);
  assert.equal(r1.ok, true);
  assert.equal(r1.intent.paise, 25000);
  assert.equal(r1.intent.customer, 'ramesh');
  const r2 = Parser.parse('Suresh ne chalees rupaye jama kiye', []);
  assert.equal(r2.ok, true);
  assert.equal(r2.intent.paise, 4000);
});

test('fractional words are contextual, not fixed amounts', function () {
  // dedh = 1.5 of the unit that follows; dedh rupaye = Rs 1.50
  var r1 = Parser.parse('Ramesh ne dedh rupaye udhaar liya', []);
  assert.equal(r1.ok, true);
  assert.equal(r1.intent.paise, 150);
  var r2 = Parser.parse('Ramesh ne dedh sau udhaar liya', []);
  assert.equal(r2.intent.paise, 15000);
  var r3 = Parser.parse('Ramesh ne dedh hazaar udhaar liya', []);
  assert.equal(r3.intent.paise, 150000);
  // sawa = following number + 0.25 of the unit: sawa sau = 125, sawa do sau = 225, sawa do hazaar = 2250
  var r4 = Parser.parse('Ramesh ne sawa sau udhaar liya', []);
  assert.equal(r4.intent.paise, 12500);
  var r5 = Parser.parse('Ramesh ne sawa do sau udhaar liya', []);
  assert.equal(r5.intent.paise, 22500);
  var r6 = Parser.parse('Ramesh ne sawa do hazaar udhaar liya', []);
  assert.equal(r6.intent.paise, 225000);
  // sawa/dhai with explicit rupaye resolve: Rs 1.25 / Rs 2.50
  var r7 = Parser.parse('Ramesh ne sawa rupaye jama kiye', []);
  assert.equal(r7.intent.paise, 125);
  var r8 = Parser.parse('Ramesh ne dhai rupaye jama kiye', []);
  assert.equal(r8.intent.paise, 250);
  var r9 = Parser.parse('Ramesh ne dhai hazaar jama kiye', []);
  assert.equal(r9.intent.paise, 250000);
  // but a BARE fractional with no unit is scale-ambiguous: clarify, never guess
  var r10 = Parser.parse('Ramesh ne sawa jama kiye', []);
  assert.equal(r10.ok, false);
  assert.equal(r10.reason, 'no_amount');
  var r11 = Parser.parse('Ramesh ne dedh udhaar liya', []);
  assert.equal(r11.ok, false);
  assert.equal(r11.reason, 'no_amount');
  var r12 = Parser.parse('Ramesh ne sawa do udhaar liya', []);
  assert.equal(r12.ok, false);
  assert.equal(r12.reason, 'no_amount');
  // sawa must not leak into the customer name
  assert.equal(r4.intent.customer, 'ramesh');
});

test('explicit credit conflicts with customer-gave direction, requires review', () => {
  const r = Parser.parse('Ramesh ne 200 rupaye udhaar diye', []);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'conflicting_type');
});

test('reordered words without an adjacent saaman-liya still ask for clarification', () => {
  const r = Parser.parse('do sau pachaas ka saman Ramesh ne liya', []);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_type');
});

test('multiplier chunks close correctly: do hazaar paanch sau = 2500, not 200500', function () {
  var r = Parser.parse('Suresh ne do hazaar paanch sau ka saaman udhaar liya', []);
  assert.equal(r.ok, true);
  assert.equal(r.intent.paise, 250000);
  assert.equal(r.intent.customer, 'suresh');
});

// ---------- receipts vs credits: direction must never flip ----------
test('money received reduces balance in every language; credit increases it', function () {
  var cases = [['Ramesh ne 100 rupaye jama kiye', 'repayment'], ['रमेश ने 100 रुपये जमा किए', 'repayment'], ['Ramesh gave me 100 rupees', 'repayment'],
    ['Ramesh ko 100 rupaye udhaar', 'credit'], ['रामेश को 100 रुपये उधार', 'credit']];
  cases.forEach(function (c) {
    var r = Parser.parse(c[0]);
    assert.ok(r.ok, c[0]);
    assert.equal(r.intent.type, c[1], c[0]);
    var l = Ledger.createLedger(); l.customers[r.intent.customer] = 30000;
    var after = Ledger.applyEntry(l, r.intent).balance;
    assert.equal(after, c[1] === 'repayment' ? 20000 : 40000, c[0]);
  });
});

test('goods words and customer name never flip a receipt', function () {
  assert.equal(Parser.parse('Udhaar Ramesh ne 100 rupaye jama kiye').ok, false); // both words: ask
  assert.equal(Parser.parse('Becha Suresh ne 100 rupaye de diye').ok, false);
});

// ---------- ambiguous amounts / names / dates ask, never guess ----------
test('two different amounts ask; quantity numbers are not money', function () {
  var r = Parser.parse('Ramesh ko 100 200 udhaar');
  assert.equal(r.ok, false); assert.equal(r.reason, 'ambiguous_amount'); assert.deepEqual(r.candidates, [10000, 20000]);
  var r2 = Parser.parse('Ramesh ne 2 kilo chini 100 rupaye udhaar liya');
  assert.equal(r2.ok, true); assert.equal(r2.intent.paise, 10000);
  var r3 = Parser.parse('Ramesh ko 2 kilo udhaar');
  assert.equal(r3.ok, false); assert.equal(r3.reason, 'no_amount');
  assert.equal(Parser.parse('Ramesh ko 100 100 udhaar').ok, true); // same value twice is not ambiguous
});

test('ambiguous customer name among known customers asks; exact match still wins', function () {
  var known = ['Ramesh Kumar', 'Ramesh Gupta'];
  var r = Parser.parse('ramesh ko 100 udhaar', known);
  assert.equal(r.ok, false); assert.equal(r.reason, 'ambiguous_name'); assert.deepEqual(r.candidates, known);
  assert.equal(Parser.parse('ramesh kumar ko 100 udhaar', known).intent.customer, 'Ramesh Kumar');
  assert.equal(Parser.parse('ramesh ko 100 udhaar', ['Ramesh', 'Ramesh Gupta']).intent.customer, 'Ramesh');
});

test('ambiguous or impossible dates ask', function () {
  assert.equal(Parser.parse('Ramesh ko kal 100 udhaar').reason, 'ambiguous_date');
  assert.equal(Parser.parse('रामेश को 100 उधार कल').reason, 'ambiguous_date');
  assert.equal(Parser.parse('Ramesh ko 100 udhaar 5/6').reason, 'ambiguous_date');
  assert.equal(Parser.parse('Ramesh ko 100 udhaar 31/02/2026').reason, 'invalid_date');
  assert.equal(Parser.parse('Ramesh ko 100 udhaar 25/6').ok, true);
  var d = Parser.parseDate('kal', '2026-11-28');
  assert.deepEqual(d.candidates, ['2026-11-27', '2026-11-29']);
  assert.equal(Parser.parseDate('2026-12-05').iso, '2026-12-05');
  assert.equal(Parser.parseDate('25/6/2026').iso, '2026-06-25');
  assert.equal(Parser.parseDate('5/6/2026').reason, 'ambiguous_date');
  assert.equal(Parser.parseDate('2026-02-30').reason, 'invalid_date');
});

// ---------- owner corrections ----------
test('owner correction changes only named fields and never flips direction', function () {
  var base = Parser.parse('Ramesh ne 200 rupaye jama kiye').intent;
  var c1 = Parser.applyCorrection(base, 'nahi 150 hai');
  assert.ok(c1.ok); assert.equal(c1.intent.paise, 15000); assert.equal(c1.intent.type, 'repayment');
  assert.equal(c1.intent.customer, 'ramesh'); assert.deepEqual(c1.changed, ['paise']); assert.equal(c1.previous.paise, 20000);
  assert.equal(base.paise, 20000); // input not mutated
  var c2 = Parser.applyCorrection(base, 'naam Suresh');
  assert.equal(c2.intent.customer, 'suresh'); assert.equal(c2.intent.paise, 20000); assert.equal(c2.intent.type, 'repayment');
  var c3 = Parser.applyCorrection(base, { type: 'credit' });
  assert.equal(c3.intent.type, 'credit');
  assert.equal(Parser.applyCorrection(base, 'udhaar nahi jama').ok, false);
  assert.equal(Parser.applyCorrection(base, '100 200').reason, 'ambiguous_amount');
  assert.equal(Parser.applyCorrection(base, 'kal').reason, 'ambiguous_date');
  assert.equal(Parser.applyCorrection(base, { paise: -5 }).ok, false);
  assert.equal(Parser.applyCorrection(base, { type: 'gift' }).ok, false);
  assert.equal(Parser.applyCorrection(base, 'nahi').ok, false);
  assert.equal(Parser.applyCorrection(base, 'ramesh', ['Ramesh Kumar', 'Ramesh Gupta']).reason, 'ambiguous_name');
});

// ---------- restock: item, brand, pack size, quantity, request count ----------
test('pack size and quantity are kept separate: 2 packet 500g', function () {
  var r = Parser.parseRestock('Parle-G biscuit 2 packet 500g mangwao');
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.intent.pack, { size: 500, unit: 'g' });
  assert.deepEqual(r.intent.quantity, { count: 2, unit: 'packet' });
  assert.equal(r.intent.brand, 'Parle-G'); assert.equal(r.intent.item, 'biscuit');
  var r2 = Parser.parseRestock('Tata salt 1kg 5 packet');
  assert.equal(r2.intent.packText, '1kg'); assert.equal(r2.intent.quantityText, '5 packet');
  var r3 = Parser.parseRestock('Maggi 2x70g order');
  assert.equal(r3.intent.packText, '70g'); assert.equal(r3.intent.quantityText, '2');
});

test('500 packet is not guessed: pack size or count needs owner review', function () {
  var r = Parser.parseRestock('500 packet Maggi mangwao');
  assert.equal(r.ok, false); assert.equal(r.reason, 'needs_review');
  assert.equal(r.review[0].reason, 'implausible_quantity');
  assert.equal(r.intent.quantity, null); assert.equal(r.intent.pack, null);
  var b = Parser.parseRestock('Maggi 500g 1kg mangwao');
  assert.equal(b.review[0].reason, 'ambiguous_pack');
  assert.equal(Parser.parseRestock('Maggi 2.5 packet').review[0].reason, 'fractional_count');
  assert.equal(Parser.parseRestock('Maggi 0 packet').review[0].reason, 'zero_quantity');
  assert.equal(Parser.parseRestock('Maggi 500 mangwao').review[0].reason, 'ambiguous_number');
  assert.equal(Parser.parseRestock('Maggi 70g 2 packet 5 mangwao').review[0].reason, 'ambiguous_number');
});

test('request count (customers asked) is separate from pack and quantity', function () {
  var r = Parser.parseRestock('3 customers ne Amul 500g maanga');
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.intent.requestCount, 3); assert.equal(r.intent.packText, '500g'); assert.equal(r.intent.quantityText === '', true);
  var h = Parser.parseRestock('तीन लोगों ने अमूल 500 ग्राम मांगा');
  assert.equal(h.intent.requestCount, 3); assert.equal(h.intent.brand, 'Amul'); assert.equal(h.intent.packText, '500g');
});

test('Hindi, Devanagari digits and Hinglish restock', function () {
  var r = Parser.parseRestock('पारले जी बिस्कुट ५ पैकेट मंगवाओ');
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.intent.brand, 'Parle-G'); assert.equal(r.intent.item, 'बिस्कुट'); assert.equal(r.intent.quantityText, '5 packet');
  var d = Parser.parseRestock('chini dedh kilo mangwao');
  assert.equal(d.intent.quantityText, '1.5 kg'); assert.deepEqual(d.intent.inferred, ['quantity']);
  var e = Parser.parseRestock('Amul butter 500 gm 2 packet order');
  assert.equal(e.intent.packText, '500g'); assert.equal(e.intent.quantityText, '2 packet');
  var f = Parser.parseRestock('do packet Maggi mangwa do');
  assert.equal(f.intent.quantityText, '2 packet');
});

test('brand markers and boundary ambiguity', function () {
  var r = Parser.parseRestock('Daawat brand ka basmati 5 kg mangwao');
  assert.equal(r.intent.brand, 'Daawat'); assert.equal(r.intent.item, 'basmati');
  var amb = Parser.parseRestock('basmati chawal Daawat brand 5 packet mangwao');
  assert.equal(amb.ok, false); assert.equal(amb.review[0].reason, 'brand_item_boundary');
  assert.equal(amb.review[0].options[0].brand, 'Daawat');
  assert.equal(Parser.parseRestock('Amul Tata brand mangwao 2 packet').ok, false);
  var k = Parser.parseRestock('Ujala 2 bottle mangwao', { knownBrands: ['Ujala'] });
  assert.equal(k.intent.brand, 'Ujala');
});

test('explicit fields are preserved and clear reviews; conflicts only warn', function () {
  var text = '500 packet Maggi mangwao';
  var r = Parser.parseRestock(text, { explicit: { quantity: '5 packet', pack: '500g' } });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.intent.quantityText, '5 packet'); assert.equal(r.intent.packText, '500g');
  var w = Parser.parseRestock('Amul butter 2 packet mangwao', { explicit: { brand: 'Mother Dairy', item: 'ghee' } });
  assert.equal(w.intent.brand, 'Mother Dairy'); assert.equal(w.intent.item, 'ghee');
  assert.deepEqual(w.warnings.map(function (x) { return x.field; }).sort(), ['brand', 'item']);
  assert.equal(Parser.parseRestock('mangwao 2 packet').review[0].reason, 'item_missing');
  assert.equal(Parser.parseRestock('mangwao 2 packet', { explicit: { item: 'chini' } }).ok, true);
});

test('restock non-requests and empty input fail cleanly', function () {
  assert.equal(Parser.parseRestock('').reason, 'empty');
  assert.equal(Parser.parseRestock('hello there how are you').reason, 'not_restock');
});
