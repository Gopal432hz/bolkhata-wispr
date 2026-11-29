'use strict';
// UI regression: ambiguous sentence -> clarification with Udhaar/Jama pickers,
// one tap re-reviews with the chosen type. No guessed entries.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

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

test('ambiguous sentence shows Udhaar/Jama pickers and saves nothing', () => {
  const w = makeApp();
  const d = w.document;
  d.getElementById('sentence').value = 'Ramesh ne 300 rupaye ka saaman liya';
  const btns = [...d.querySelectorAll('button')];
  const reviewBtn = d.getElementById('review-btn');
  reviewBtn.click();
  const clarify = d.getElementById('clarify');
  assert.equal(clarify.hidden, false);
  const picks = [...clarify.querySelectorAll('.clarify-pick')].map(b => b.textContent);
  assert.deepEqual(picks, ['Udhaar (credit)', 'Jama (repayment)']);
  assert.equal(d.getElementById('preview-section').hidden, true);
});

test('tapping Udhaar re-reviews with explicit type and fills the preview', () => {
  const w = makeApp();
  const d = w.document;
  d.getElementById('sentence').value = 'Ramesh ne 300 rupaye ka saaman liya';
  const btns = [...d.querySelectorAll('button')];
  d.getElementById('review-btn').click();
  const udhaar = [...d.querySelectorAll('.clarify-pick')].find(b => /Udhaar/.test(b.textContent));
  udhaar.click();
  assert.equal(d.getElementById('preview-section').hidden, false);
  assert.equal(d.getElementById('pv-type').value, 'credit');
  const cust = d.getElementById('pv-customer');
  assert.equal(cust.value, 'ramesh');
});

test('tapping Jama resolves as repayment', () => {
  const w = makeApp();
  const d = w.document;
  d.getElementById('sentence').value = 'Ramesh ne 300 rupaye ka saaman liya';
  d.getElementById('review-btn').click();
  [...d.querySelectorAll('.clarify-pick')].find(b => /Jama/.test(b.textContent)).click();
  const typeEl = d.getElementById('pv-type');
  assert.equal(typeEl.value, 'repayment');
});
