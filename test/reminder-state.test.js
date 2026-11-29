const test = require('node:test');
const a = require('node:assert/strict');
const R = require('../public/reminder-state.js');

// Synthetic fixtures only. Clock and ids are injected and fully controlled.
const T0 = Date.parse('2026-12-01T04:00:00.000Z');
const H = 3600000;
function rig(start = T0) {
  const c = { t: start, n: 0 };
  const api = R.create({ now: () => c.t, newId: () => 'r' + (++c.n) });
  return { c, api, at: (ms) => { c.t = ms; } };
}
const due = (h) => new Date(T0 + h * H).toISOString();
const base = { tz: 'Asia/Kolkata' };
function add(x, state, text, h) { const r = x.api.add(state, { text, dueAt: due(h), ...base }); a.equal(r.ok, true, r.error); return r; }
const NOW = () => T0;
const keys = (p, action) => p.intents.filter((i) => i.action === action).map((i) => i.dispatchKey);

test('requires injected clock and id source; no hidden Date.now', () => {
  a.throws(() => R.create({}), /injected/);
  a.throws(() => R.create({ now: NOW }), /injected/);
  const real = Date.now; Date.now = () => { throw Error('hidden clock used'); };
  try { const x = rig(); const s = add(x, R.emptyState(), 'Pay rent', 5).state; R.plan(s, { now: T0 }); } finally { Date.now = real; }
});

test('add validates text, exact time with offset, tz label and future', () => {
  const x = rig(), e = R.emptyState();
  a.equal(x.api.add(e, { text: ' ', dueAt: due(1), ...base }).ok, false);
  a.equal(x.api.add(e, { text: 'x', dueAt: '2026-12-02', ...base }).ok, false, 'date only');
  a.equal(x.api.add(e, { text: 'x', dueAt: '2026-12-02T10:00:00', ...base }).ok, false, 'no offset');
  a.equal(x.api.add(e, { text: 'x', dueAt: '2026-02-30T10:00:00Z', ...base }).ok, false, 'impossible date');
  a.equal(x.api.add(e, { text: 'x', dueAt: due(-1), ...base }).ok, false, 'past');
  a.equal(x.api.add(e, { text: 'x', dueAt: due(1) }).ok, false, 'tz label required');
  a.equal(x.api.add(e, { text: 'x'.repeat(201), dueAt: due(1), ...base }).ok, false);
  const ok = x.api.add(e, { text: 'Call  supplier', dueAt: '2026-12-01T12:00:00+05:30', tz: 'Asia/Kolkata' });
  a.equal(ok.ok, true);
  a.equal(ok.reminder.text, 'Call supplier');
  a.equal(ok.reminder.dueAt, '2026-12-01T06:30:00.000Z');
  a.equal(ok.reminder.dueMs, Date.parse('2026-12-01T06:30:00Z'));
  a.equal(ok.reminder.version, 1);
  a.equal(ok.reminder.history[0].type, 'create');
  a.equal(R.validate(ok.state), '');
});

test('states are immutable and ids come from the injected source', () => {
  const x = rig(), s0 = R.emptyState(), before = JSON.stringify(s0);
  const s1 = add(x, s0, 'A', 2).state;
  a.equal(JSON.stringify(s0), before);
  const snap = JSON.stringify(s1);
  x.api.edit(s1, 'r1', { text: 'B' }); x.api.done(s1, 'r1');
  a.equal(JSON.stringify(s1), snap);
  a.deepEqual(s1.reminders.map((r) => r.id), ['r1']);
});

test('edit bumps version, records history, no-op does not bump', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state;
  x.at(T0 + H);
  const e = x.api.edit(s, 'r1', { text: 'A2', dueAt: due(4) });
  a.equal(e.reminder.version, 2); a.equal(e.changed, true);
  const h = e.reminder.history; a.equal(h.length, 2); a.equal(h[1].type, 'edit'); a.equal(h[1].version, 2);
  a.deepEqual(h[1].changes.text, { from: 'A', to: 'A2' });
  a.deepEqual(h.slice(0, 1), s.reminders[0].history, 'history is append-only');
  const same = x.api.edit(e.state, 'r1', { text: 'A2', dueAt: due(4) });
  a.equal(same.ok, true); a.equal(same.changed, false); a.equal(same.reminder.version, 2);
  a.equal(x.api.edit(e.state, 'r1', { done: true }).ok, false, 'only text/dueAt/tz editable');
  a.equal(x.api.edit(e.state, 'nope', { text: 'x' }).ok, false);
  a.equal(x.api.edit(e.state, 'r1', { dueAt: due(0.5) }).ok, false, 'new due must be future');
});

test('done, cancel, reopen transitions and validation', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 5).state;
  const d = x.api.done(s, 'r1'); a.equal(d.reminder.status, 'done');
  a.equal(x.api.done(d.state, 'r1').changed, false, 'done is idempotent');
  a.equal(x.api.cancel(d.state, 'r1').ok, false, 'done cannot be cancelled');
  a.equal(x.api.edit(d.state, 'r1', { text: 'z' }).ok, false, 'closed cannot be edited');
  a.equal(x.api.reopen(s, 'r1').ok, false, 'open cannot be reopened');
  const ro = x.api.reopen(d.state, 'r1');
  a.equal(ro.ok, true); a.equal(ro.reminder.status, 'open'); a.equal(ro.reminder.version, 2);
  const c = x.api.cancel(ro.state, 'r1'); a.equal(c.reminder.status, 'cancelled');
  a.equal(x.api.done(c.state, 'r1').ok, false);
  a.deepEqual(x.api.reopen(c.state, 'r1').reminder.history.map((h) => h.type), ['create', 'done', 'reopen', 'cancel', 'reopen']);
});

test('reopen of a past-due reminder requires a new future due time', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state;
  s = x.api.done(s, 'r1').state;
  x.at(T0 + 3 * H);
  a.match(x.api.reopen(s, 'r1').error, /past due/);
  a.equal(x.api.reopen(s, 'r1', due(2)).ok, false, 'new time must be future');
  const ok = x.api.reopen(s, 'r1', due(6));
  a.equal(ok.ok, true); a.equal(ok.reminder.dueAt, due(6));
  a.deepEqual(ok.reminder.history.at(-1).changes.dueAt, { from: due(2), to: due(6) });
  // still-future reminder may be reopened without a new time
  const y = rig(); let t = add(y, R.emptyState(), 'B', 9).state; t = y.api.cancel(t, 'r1').state;
  a.equal(y.api.reopen(t, 'r1').ok, true);
});

test('dispatchKey is stable and changes with version or dueAt', () => {
  const x = rig(); const s = add(x, R.emptyState(), 'A', 5).state, r = s.reminders[0];
  a.equal(R.dispatchKey(r), 'rem:r1:v1:' + (T0 + 5 * H));
  a.equal(R.dispatchKey(JSON.parse(JSON.stringify(r))), R.dispatchKey(r));
  const e = x.api.edit(s, 'r1', { text: 'other words' }).reminder;
  a.notEqual(R.dispatchKey(e), R.dispatchKey(r), 'edit invalidates old key');
  const t = x.api.edit(s, 'r1', { dueAt: due(6) }).reminder;
  a.notEqual(R.dispatchKey(t), R.dispatchKey(r));
});

test('plan: schedules open future reminders, repeatable without duplicates', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state; s = add(x, s, 'B', 3).state;
  const p1 = R.plan(s, { now: T0, scheduled: [], delivered: [] });
  a.deepEqual(p1.intents.map((i) => i.action), ['schedule', 'schedule']);
  a.equal(p1.intents[0].reminderId, 'r1');
  a.equal(p1.intents[0].tz, 'Asia/Kolkata');
  a.equal('text' in p1.intents[0], false, 'no reminder text leaks into intents');
  a.deepEqual(R.plan(s, { now: T0 }), p1.intents.length ? R.plan(s, { now: T0, scheduled: [], delivered: [] }) : null, 'deterministic');
  const sched = R.applyIntents([], p1.intents);
  a.equal(R.plan(s, { now: T0, scheduled: sched }).intents.length, 0, 'second pass is a no-op');
  a.deepEqual(R.applyIntents(sched, p1.intents), sched, 'applying twice is idempotent');
  a.throws(() => R.plan(s, {}), /explicit now/);
});

test('plan: done and cancelled yield no schedule and cancel prior keys', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state; s = add(x, s, 'B', 3).state;
  const sched = R.applyIntents([], R.plan(s, { now: T0 }).intents);
  s = x.api.done(s, 'r1').state; s = x.api.cancel(s, 'r2').state;
  const p = R.plan(s, { now: T0, scheduled: sched });
  a.deepEqual(keys(p, 'schedule'), []);
  a.deepEqual(p.intents.map((i) => [i.action, i.reminderId, i.reason]), [['cancel', 'r1', 'done'], ['cancel', 'r2', 'cancelled']]);
  a.equal(R.plan(s, { now: T0, scheduled: R.applyIntents(sched, p.intents) }).intents.length, 0);
  a.equal(R.plan(s, { now: T0 }).intents.length, 0, 'nothing scheduled, nothing to do');
});

test('plan: edit cancels the old-version key and schedules the new one', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state;
  const oldKey = R.dispatchKey(s.reminders[0]);
  const sched = R.applyIntents([], R.plan(s, { now: T0 }).intents);
  s = x.api.edit(s, 'r1', { dueAt: due(8) }).state;
  const p = R.plan(s, { now: T0, scheduled: sched });
  a.deepEqual(keys(p, 'cancel'), [oldKey]); a.equal(p.intents[0].reason, 'superseded');
  a.equal(keys(p, 'schedule').length, 1);
  a.notEqual(keys(p, 'schedule')[0], oldKey);
  a.equal(p.intents[0].action, 'cancel', 'cancels are ordered before schedules');
  a.equal(R.plan(s, { now: T0, scheduled: R.applyIntents(sched, p.intents) }).intents.length, 0);
});

test('plan: delivered keys are never re-scheduled or cancelled', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state;
  const k = R.dispatchKey(s.reminders[0]);
  a.equal(R.plan(s, { now: T0, delivered: [k] }).intents.length, 0);
  a.equal(R.plan(s, { now: T0, delivered: [{ dispatchKey: k }], scheduled: [k] }).intents.length, 0);
  // delivered then time passes, then marked done: still nothing to cancel
  x.at(T0 + 3 * H); s = x.api.done(s, 'r1').state;
  a.equal(R.plan(s, { now: T0 + 3 * H, delivered: [k], scheduled: [k] }).intents.length, 0);
  // reopen with a new due is a new key and may be scheduled even though the old one was delivered
  s = x.api.reopen(s, 'r1', due(9)).state;
  const p = R.plan(s, { now: T0 + 3 * H, delivered: [k] });
  a.equal(keys(p, 'schedule').length, 1); a.notEqual(keys(p, 'schedule')[0], k);
});

test('plan: past-due open reminders are reported, never scheduled; stale pending key is cancelled', () => {
  const x = rig(); const s = add(x, R.emptyState(), 'A', 1).state, k = R.dispatchKey(s.reminders[0]);
  const late = T0 + 2 * H;
  const p = R.plan(s, { now: late, scheduled: [k] });
  a.deepEqual(keys(p, 'schedule'), []);
  a.deepEqual(p.intents.map((i) => i.reason), ['past-due']);
  a.deepEqual(p.overdue.map((o) => o.reminderId), ['r1']);
  a.deepEqual(R.plan(s, { now: late, delivered: [k] }).overdue, [], 'delivered is not overdue');
});

test('plan: unknown scheduled keys are reported and left alone', () => {
  const x = rig(); const s = add(x, R.emptyState(), 'A', 2).state;
  const p = R.plan(s, { now: T0, scheduled: ['rem:ghost:v1:5', 'garbage'] });
  a.deepEqual(p.unknown, ['garbage', 'rem:ghost:v1:5']);
  a.deepEqual(keys(p, 'cancel'), []);
});

test('two reminders stay fully independent', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state; s = add(x, s, 'B', 2).state; // same due time
  const [k1, k2] = s.reminders.map(R.dispatchKey); a.notEqual(k1, k2);
  const sched = R.applyIntents([], R.plan(s, { now: T0 }).intents);
  const before2 = JSON.stringify(s.reminders[1]);
  s = x.api.edit(s, 'r1', { dueAt: due(7) }).state; s = x.api.done(s, 'r1').state;
  a.equal(JSON.stringify(s.reminders[1]), before2, 'r2 untouched');
  const p = R.plan(s, { now: T0, scheduled: sched });
  a.deepEqual(keys(p, 'cancel'), [k1]);
  a.equal(p.intents.some((i) => i.reminderId === 'r2'), false);
  // delivering r1's key does not affect r2
  a.deepEqual(keys(R.plan(add(x, R.emptyState(), 'C', 2).state, { now: T0, delivered: [k1] }), 'schedule').length, 1);
});

test('serialization round trip is deterministic and preserves unknown fields', () => {
  const x = rig(); let s = add(x, R.emptyState(), 'A', 2).state; s = add(x, s, 'B', 3).state;
  s = x.api.edit(s, 'r2', { text: 'B2' }).state;
  s.futureTopLevel = { keep: [1, 2, { z: 1, a: 2 }] };
  s.reminders[0].futureField = 'kept'; s.reminders[0].history[0].futureNote = 'kept too';
  const text = R.serialize(s), back = R.parse(text);
  a.equal(back.ok, true);
  a.deepEqual(back.state, JSON.parse(JSON.stringify(s)));
  a.equal(back.state.futureTopLevel.keep[2].a, 2);
  a.equal(back.state.reminders[0].futureField, 'kept');
  a.equal(back.state.reminders[0].history[0].futureNote, 'kept too');
  a.equal(R.serialize(back.state), text, 'stable bytes');
  const shuffled = { ...s, reminders: s.reminders.slice().reverse() };
  a.equal(R.serialize(shuffled), text, 'order independent');
  // operations preserve unknown fields too
  const e = x.api.done(back.state, 'r1').state;
  a.equal(e.futureTopLevel.keep.length, 3); a.equal(e.reminders[0].futureField, 'kept');
});

test('parse rejects corrupt or hostile data', () => {
  const x = rig(); const s = add(x, R.emptyState(), 'A', 2).state;
  a.equal(R.parse('{nope').ok, false);
  a.equal(R.parse('{"schema":1,"reminders":[],"__proto__":{"x":1}}').ok, false);
  const bad = JSON.parse(JSON.stringify(s)); bad.reminders[0].dueAt = due(3);
  a.equal(R.parse(JSON.stringify(bad)).ok, false, 'dueAt must match dueMs');
  const gap = JSON.parse(JSON.stringify(s)); gap.reminders[0].history[0].seq = 3;
  a.equal(R.parse(JSON.stringify(gap)).ok, false);
  const dup = JSON.parse(JSON.stringify(s)); dup.reminders.push(dup.reminders[0]);
  a.equal(R.parse(JSON.stringify(dup)).ok, false);
  const id = JSON.parse(JSON.stringify(s)); id.reminders[0].id = 'a:b';
  a.equal(R.parse(JSON.stringify(id)).ok, false, 'ids cannot contain the key delimiter');
});

test('merge: one side ahead wins, disjoint adds union, commutative and idempotent', () => {
  const x = rig(); let base = add(x, R.emptyState(), 'A', 5).state;
  const local = x.api.edit(base, 'r1', { text: 'A local' }).state;
  const y = rig(); y.c.n = 1; // other device mints ids from its own sequence
  const remote = y.api.add(base, { text: 'R', dueAt: due(6), ...base0() }).state;
  function base0() { return { tz: 'Asia/Kolkata' }; }
  const m1 = R.merge(local, remote), m2 = R.merge(remote, local);
  a.equal(m1.ok, true);
  a.deepEqual(m1.state, m2.state);
  a.deepEqual(m1.state.reminders.map((r) => r.id), ['r1', 'r2']);
  a.equal(m1.state.reminders[0].text, 'A local');
  a.deepEqual(R.merge(m1.state, m1.state).state, m1.state);
});

test('merge: diverged histories and unknown-field disagreements are conflicts, never silent', () => {
  const x = rig(); const base = add(x, R.emptyState(), 'A', 5).state;
  const l = x.api.edit(base, 'r1', { text: 'L' }).state, r = x.api.edit(base, 'r1', { text: 'R' }).state;
  const m = R.merge(l, r);
  a.equal(m.ok, false); a.deepEqual(m.conflicts, ['r1']);
  const u1 = { ...base, extra: 1 }, u2 = { ...base, extra: 2 };
  a.deepEqual(R.merge(u1, u2).conflicts, ['state.extra']);
  a.equal(R.merge(u1, base).state.extra, 1, 'unknown field kept when only one side has it');
});

test('legacy rows import without exact times and never schedule until given one', () => {
  const x = rig();
  const s = R.fromLegacy([{ id: 'old-1', text: ' Restock rice ', date: '2026-12-05', done: false }, { id: 'old-2', text: 'Paid', date: '2026-11-01', done: true }, { text: '', date: '2026-12-05' }], { now: NOW, newId: () => 'gen1' });
  a.equal(R.validate(s), '');
  a.deepEqual(s.reminders.map((r) => [r.id, r.status, r.dueAt]), [['old-1', 'open', null], ['old-2', 'done', null]]);
  a.equal(s.reminders[0].legacyDate, '2026-12-05');
  a.equal(R.plan(s, { now: T0 }).intents.length, 0);
  a.match(x.api.reopen(s, 'old-2').error, /past due/);
  const e = x.api.edit(s, 'old-1', { dueAt: due(4), tz: 'Asia/Kolkata' });
  a.equal(e.ok, true);
  a.equal(R.plan(e.state, { now: T0 }).intents.length, 1);
});
