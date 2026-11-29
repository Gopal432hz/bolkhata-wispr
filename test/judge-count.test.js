'use strict';
// Judge-only exact input bound: provider countTokens over the full request AFTER the database reservation; fixed 825 micro-USD reservation; fake provider/count only.
const test = require('node:test'), a = require('node:assert/strict'), llm = require('../llm-extract');
const CFG = { enabled: true, apiKey: 'fake', model: 'm', endpoint: 'https://x.invalid/v1beta/models/{model}:generateContent', maxInputChars: 160, maxOutputTokens: 300, maxInputTokens: 1500, priceInPerM: 0.25, priceOutPerM: 1.50, usdCapMicro: 300000, totalCallCap: 300, timeoutMs: 200, breakerFailures: 99, breakerMs: 1, fixedReserve: true };
const SPEC = { system: 'SYS', schema: { type: 'OBJECT' }, pre: () => ({ ctx: 1 }), validate: () => ({ ok: true, decision: 'propose' }) };
function make(over, deps) {
  const log = { reserve: [], settle: [], provider: 0, counted: [] };
  const store = { reserve: async (r) => { log.reserve.push(r); return { ok: true }; }, settle: async (r) => { log.settle.push(r); return { ok: true }; }, read() { return { calls: 0, microUsd: 0, halted: false }; } };
  const ex = llm.createExtractor(Object.assign({}, CFG, over), Object.assign({ budgetStore: store,
    countTokensAsync: async (req) => { log.counted.push(JSON.parse(req.body)); return 100; },
    provider: async () => { log.provider++; return { text: '{}', usage: { input: 100, output: 20 } }; } }, deps));
  return { ex, log };
}
test('every call reserves exactly the full 825 micro-USD (1500 in + 300 out) regardless of size, and settles the actual', async () => {
  const { ex, log } = make();
  const r = await ex.run(SPEC, 'hello', { requestId: 'r1' });
  a.equal(r.ok, true); a.equal(log.reserve[0].worstMicro, 825); a.equal(log.provider, 1); a.equal(log.settle[0].actualMicro, Math.ceil(100 * 0.25 + 20 * 1.50)); a.equal(log.settle[0].overage, false);
});
test('the counted request is the FULL generateContentRequest: system instruction, response schema, contents, model', async () => {
  const { ex, log } = make(); await ex.run(SPEC, 'hello', { requestId: 'r2' });
  const c = log.counted[0]; a.equal(c.systemInstruction.parts[0].text, 'SYS'); a.deepEqual(c.generationConfig.responseSchema, { type: 'OBJECT' }); a.equal(c.contents[0].parts[0].text, 'hello'); a.equal(c.generationConfig.maxOutputTokens, 300);
});
test('count over 1500, count failure, timeout or odd value: NO provider call and the reservation is released at 0 (no charge)', async () => {
  for (const bad of [async () => 1501, async () => { throw new Error('x'); }, () => new Promise(() => {}), async () => 'abc', async () => -3, async () => 0, async () => 12.5]) {
    const { ex, log } = make({}, { countTokensAsync: bad }); const r = await ex.run(SPEC, 'hello', { requestId: 'r3' });
    a.equal(r.ok, false); a.equal(log.provider, 0); a.equal(log.settle.length, 1); a.equal(log.settle[0].actualMicro, 0); a.equal(log.settle[0].overage, false);
  }
});
test('the count only runs AFTER a successful reservation: refused reservation means no count request and no provider call', async () => {
  let counts = 0; const { ex, log } = make({}, { countTokensAsync: async () => { counts++; return 10; } });
  const store = { reserve: async () => ({ ok: false, reason: 'rate_limited' }), settle: async () => ({ ok: true }), read: () => ({ calls: 0, microUsd: 0, halted: false }) };
  const e2 = llm.createExtractor(Object.assign({}, CFG), { budgetStore: store, countTokensAsync: async () => { counts++; return 10; }, provider: async () => { log.provider++; return { text: '{}', usage: { input: 1, output: 1 } }; } });
  const r = await e2.run(SPEC, 'hello', { requestId: 'r4' }); a.equal(r.reason, 'rate_limited'); a.equal(counts, 0); a.equal(log.provider, 0);
});
test('billed input above the count (+8 slack) or above 1500, or output above 300, is recorded in full and HALTS (overage flag)', async () => {
  for (const usage of [{ input: 109, output: 20 }, { input: 100, output: 301 }]) {
    const { ex, log } = make({}, { provider: async () => ({ text: '{}', usage }) }); await ex.run(SPEC, 'hello', { requestId: 'r5' }); a.equal(log.settle[0].overage, true);
  }
  const { ex, log } = make({}, { provider: async () => ({ text: '{}', usage: { input: 108, output: 300 } }) }); await ex.run(SPEC, 'hello', { requestId: 'r6' }); a.equal(log.settle[0].overage, false); a.ok(log.settle[0].actualMicro <= 825);
});
test('owner/default path is unchanged: no fixedReserve means the old estimate-based reservation and sync cap', async () => {
  const { ex, log } = make({ fixedReserve: false }, { countTokensAsync: async () => { throw new Error('must not be used'); } }); const r = await ex.run(SPEC, 'hello', { requestId: 'r7' });
  a.equal(r.ok, true); a.ok(log.reserve[0].worstMicro < 825);
});
