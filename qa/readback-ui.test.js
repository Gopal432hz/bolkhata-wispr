'use strict';
// UI regression: the preview readback line always mirrors the CURRENT edited
// fields (name/amount/type), so a wrong amount is stated plainly before save.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('./jsdom-seeded.js');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');

function makeApp() {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window;
  w.eval(fs.readFileSync(path.join(root, 'public', 'parser.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'public', 'ledger.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  w.document.getElementById('lang').value='en-IN';w.document.getElementById('lang').dispatchEvent(new w.Event('change'));
  return w;
}

function reviewSentence(w, text) {
  const d = w.document;
  d.getElementById('sentence').value = text;
  d.getElementById('review-btn').click();
  return d;
}

test('balance line states current customer and balance before and after saving, without narrating the whole transaction', () => {
  const w = makeApp();
  const d = reviewSentence(w, 'Ramesh ne 500 rupaye ka saaman udhaar liya');
  assert.equal(d.getElementById('preview-section').hidden, false);
  const rb = d.getElementById('pv-readback').textContent;
  assert.ok(/^ramesh: now Rs100\.50 due from this customer\. After saving: Rs600\.50 due from this customer\.$/.test(rb), 'concise customer balance only: ' + rb);
});

test('editing the amount field updates the readback (no stale parser values)', () => {
  const w = makeApp();
  const d = reviewSentence(w, 'Ramesh ne 500 rupaye ka saaman udhaar liya');
  const amt = d.getElementById('pv-amount');
  amt.value = '5.00';
  amt.dispatchEvent(new w.Event('input', { bubbles: true }));
  const rb = d.getElementById('pv-readback').textContent;
  assert.ok(/After saving: Rs105\.50 due/.test(rb) && !/Rs600/.test(rb), 'balance follows edit: ' + rb);
});

test('switching type select updates the readback wording', () => {
  const w = makeApp();
  const d = reviewSentence(w, 'Ramesh ne 200 rupaye jama kiye');
  assert.ok(/After saving: /.test(d.getElementById('pv-readback').textContent));
  const first = d.getElementById('pv-readback').textContent;
  const t = d.getElementById('pv-type');
  t.value = 'credit';
  t.dispatchEvent(new w.Event('change', { bubbles: true }));
  const rb = d.getElementById('pv-readback').textContent;
  assert.notEqual(rb, first, 'balance follows type edit: ' + rb);
  assert.ok(/After saving: Rs300\.50 due/.test(rb), rb);
});

test('editing the customer field updates the readback', () => {
  const w = makeApp();
  const d = reviewSentence(w, 'Ramesh ne 500 rupaye ka saaman udhaar liya');
  const c = d.getElementById('pv-customer');
  c.value = 'suresh';
  c.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.ok(/suresh/.test(d.getElementById('pv-readback').textContent));
});
