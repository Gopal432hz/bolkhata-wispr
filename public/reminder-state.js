// BolKhata multi-reminder state model. Pure and deterministic: no storage, network,
// DOM, or hidden clock/id source. Every operation returns a new state; inputs are never mutated.
// It models intent only. Nothing here schedules or delivers a notification, and a dispatchKey
// being "delivered" is a fact supplied by the caller, never inferred here.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BolKhataReminderState = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SCHEMA = 1, MAX_TEXT = 200;
  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var TZ_RE = /^[A-Za-z0-9_+\-\/]{1,64}$/;
  var ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
  var STATUSES = ['open', 'done', 'cancelled'];
  var EDITABLE = ['text', 'dueAt', 'tz'];
  var BAD_KEYS = ['__proto__', 'constructor', 'prototype'];

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clean(s) { return String(s === undefined || s === null ? '' : s).trim().replace(/\s+/g, ' '); }
  function fail(error) { return { ok: false, error: error }; }

  // Instant: safe-integer UTC ms, or an ISO string that carries an explicit Z/offset. Date-only and
  // offset-less strings are rejected because their meaning depends on the device that parses them.
  function parseInstant(v) {
    var ms;
    if (typeof v === 'number') ms = v;
    else if (typeof v === 'string' && ISO_RE.test(v)) ms = Date.parse(v);
    else return null;
    if (!Number.isSafeInteger(ms) || Math.abs(ms) > 8.64e15) return null;
    return isNaN(new Date(ms).getTime()) ? null : ms;
  }
  function iso(ms) { return new Date(ms).toISOString(); }

  function dispatchKey(r) {
    return 'rem:' + r.id + ':v' + r.version + ':' + r.dueMs;
  }
  function keyOf(x) { return typeof x === 'string' ? x : (isObj(x) && typeof x.dispatchKey === 'string' ? x.dispatchKey : null); }
  function keySet(list) {
    var s = Object.create(null);
    (Array.isArray(list) ? list : []).forEach(function (x) { var k = keyOf(x); if (k) s[k] = true; });
    return s;
  }

  function emptyState() { return { schema: SCHEMA, reminders: [] }; }

  function validateReminder(r) {
    if (!isObj(r)) return 'Reminder must be an object.';
    if (typeof r.id !== 'string' || !ID_RE.test(r.id)) return 'Reminder id is invalid.';
    if (typeof r.text !== 'string' || !r.text.trim() || r.text.length > MAX_TEXT) return 'Reminder text is invalid.';
    if (STATUSES.indexOf(r.status) < 0) return 'Reminder status is invalid.';
    if (!Number.isSafeInteger(r.version) || r.version < 1) return 'Reminder version is invalid.';
    if (r.dueAt === null && r.dueMs === null) {
      if (typeof r.legacyDate !== 'string') return 'A reminder without an exact time must carry its legacy date.';
    } else {
      if (parseInstant(r.dueMs) === null || r.dueAt !== iso(r.dueMs)) return 'Reminder due time is inconsistent.';
    }
    if (typeof r.tz !== 'string' || !TZ_RE.test(r.tz)) return 'Reminder time zone label is invalid.';
    if (!Array.isArray(r.history) || !r.history.length) return 'Reminder history is missing.';
    for (var i = 0; i < r.history.length; i++) {
      var h = r.history[i];
      if (!isObj(h) || h.seq !== i + 1 || typeof h.type !== 'string' || !Number.isSafeInteger(h.version) || parseInstant(h.at) === null) return 'Reminder history is invalid.';
    }
    if (r.history[r.history.length - 1].version !== r.version) return 'Reminder history does not match its version.';
    return '';
  }
  function validate(state) {
    if (!isObj(state) || state.schema !== SCHEMA || !Array.isArray(state.reminders)) return 'Reminder state is invalid.';
    var seen = Object.create(null);
    for (var i = 0; i < state.reminders.length; i++) {
      var e = validateReminder(state.reminders[i]);
      if (e) return e;
      if (seen[state.reminders[i].id]) return 'Duplicate reminder id.';
      seen[state.reminders[i].id] = true;
    }
    return '';
  }

  function tree(v, d) {
    if (d > 25) return false;
    if (v && typeof v === 'object') return Object.keys(v).every(function (k) { return BAD_KEYS.indexOf(k) < 0 && tree(v[k], d + 1); });
    return typeof v !== 'number' || isFinite(v);
  }
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }
  function sorted(state) {
    var c = clone(state);
    c.reminders.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    return c;
  }
  // Deterministic text: same logical state => same bytes. Unknown fields are kept.
  function serialize(state) {
    var e = validate(state);
    if (e) throw Error(e);
    return stable(sorted(state));
  }
  function parse(text) {
    var v;
    try { v = JSON.parse(text); } catch (e) { return fail('Reminder data is not valid JSON.'); }
    if (!tree(v, 0)) return fail('Reminder data contains forbidden keys or values.');
    var err = validate(v);
    return err ? fail(err) : { ok: true, state: sorted(v) };
  }

  // Legacy single rows {id,text,date,done} carry no exact time, so they never yield schedule intents
  // until the owner gives them one (edit with dueAt).
  function fromLegacy(rows, opts) {
    var ctx = need(opts), at = nowMs(ctx), out = emptyState(), seen = Object.create(null);
    (Array.isArray(rows) ? rows : []).forEach(function (row) {
      if (!isObj(row) || !clean(row.text) || typeof row.date !== 'string') return;
      var id = typeof row.id === 'string' && ID_RE.test(row.id) && !seen[row.id] ? row.id : ctx.newId();
      if (!ID_RE.test(id) || seen[id]) return;
      seen[id] = true;
      var r = { id: id, text: clean(row.text).slice(0, MAX_TEXT), status: row.done ? 'done' : 'open', version: 1, dueAt: null, dueMs: null, tz: 'unknown', legacyDate: row.date, createdAt: iso(at), updatedAt: iso(at), history: [] };
      r.history.push({ seq: 1, type: 'import', at: iso(at), version: 1, changes: {} });
      out.reminders.push(r);
    });
    return sorted(out);
  }

  function need(opts) {
    if (!opts || typeof opts.now !== 'function' || typeof opts.newId !== 'function') throw Error('reminder-state requires injected now() and newId().');
    return opts;
  }
  function nowMs(ctx) {
    var ms = parseInstant(ctx.now());
    if (ms === null) throw Error('now() must return UTC ms or an ISO instant with offset.');
    return ms;
  }

  function create(opts) {
    var ctx = need(opts);

    function locate(state, id) {
      var e = validate(state);
      if (e) return { error: e };
      var next = clone(state), i = next.reminders.findIndex(function (r) { return r.id === id; });
      return i < 0 ? { error: 'Reminder not found.' } : { next: next, r: next.reminders[i] };
    }
    function log(r, type, at, changes, extra) {
      var h = extra || {};
      h.seq = r.history.length + 1; h.type = type; h.at = iso(at); h.version = r.version; h.changes = changes || {};
      r.history.push(h); r.updatedAt = iso(at);
    }
    function dueFrom(v, at) {
      var ms = parseInstant(v);
      if (ms === null) return { error: 'Choose an exact date and time with a time zone offset.' };
      if (ms <= at) return { error: 'Due time must be in the future.' };
      return { ms: ms };
    }
    function textFrom(v) {
      var t = clean(v);
      return !t ? { error: 'Reminder text is required.' } : t.length > MAX_TEXT ? { error: 'Reminder text is too long.' } : { text: t };
    }
    function tzFrom(v) { return typeof v === 'string' && TZ_RE.test(v) ? { tz: v } : { error: 'A device time zone label is required.' }; }

    function add(state, d) {
      var e = validate(state);
      if (e) return fail(e);
      d = d || {};
      var at = nowMs(ctx), t = textFrom(d.text), due = dueFrom(d.dueAt, at), z = tzFrom(d.tz);
      if (t.error || due.error || z.error) return fail(t.error || due.error || z.error);
      var id = ctx.newId();
      if (typeof id !== 'string' || !ID_RE.test(id)) return fail('Generated reminder id is invalid.');
      if (state.reminders.some(function (r) { return r.id === id; })) return fail('Generated reminder id already exists.');
      var next = clone(state), r = { id: id, text: t.text, status: 'open', version: 1, dueAt: iso(due.ms), dueMs: due.ms, tz: z.tz, createdAt: iso(at), updatedAt: iso(at), history: [] };
      log(r, 'create', at, { text: { to: r.text }, dueAt: { to: r.dueAt }, tz: { to: r.tz } });
      next.reminders.push(r);
      return { ok: true, state: sorted(next), reminder: clone(r), changed: true };
    }

    function edit(state, id, patch) {
      var f = locate(state, id);
      if (f.error) return fail(f.error);
      if (!isObj(patch)) return fail('Nothing to edit.');
      var bad = Object.keys(patch).filter(function (k) { return EDITABLE.indexOf(k) < 0; });
      if (bad.length) return fail('Cannot edit field: ' + bad[0] + '.');
      var r = f.r, at = nowMs(ctx);
      if (r.status !== 'open') return fail('Reopen this reminder before editing it.');
      var changes = {}, nr = { text: r.text, dueAt: r.dueAt, dueMs: r.dueMs, tz: r.tz };
      if (patch.text !== undefined) { var t = textFrom(patch.text); if (t.error) return fail(t.error); if (t.text !== r.text) { changes.text = { from: r.text, to: t.text }; nr.text = t.text; } }
      if (patch.tz !== undefined) { var z = tzFrom(patch.tz); if (z.error) return fail(z.error); if (z.tz !== r.tz) { changes.tz = { from: r.tz, to: z.tz }; nr.tz = z.tz; } }
      if (patch.dueAt !== undefined) {
        var due = dueFrom(patch.dueAt, at); if (due.error) return fail(due.error);
        if (due.ms !== r.dueMs) { changes.dueAt = { from: r.dueAt, to: iso(due.ms) }; nr.dueAt = iso(due.ms); nr.dueMs = due.ms; }
      }
      if (!Object.keys(changes).length) return { ok: true, state: sorted(f.next), reminder: clone(r), changed: false };
      r.text = nr.text; r.dueAt = nr.dueAt; r.dueMs = nr.dueMs; r.tz = nr.tz; r.version += 1;
      log(r, 'edit', at, changes);
      return { ok: true, state: sorted(f.next), reminder: clone(r), changed: true };
    }

    function close(state, id, status, type) {
      var f = locate(state, id);
      if (f.error) return fail(f.error);
      var r = f.r;
      if (r.status === status) return { ok: true, state: sorted(f.next), reminder: clone(r), changed: false };
      if (r.status !== 'open') return fail('Only an open reminder can be marked ' + status + '. Reopen it first.');
      var at = nowMs(ctx), from = r.status;
      r.status = status;
      log(r, type, at, { status: { from: from, to: status } });
      return { ok: true, state: sorted(f.next), reminder: clone(r), changed: true };
    }
    function done(state, id) { return close(state, id, 'done', 'done'); }
    function cancel(state, id) { return close(state, id, 'cancelled', 'cancel'); }

    // Reopen keeps the old due time only if it is still in the future; otherwise a new one is required.
    function reopen(state, id, newDueAt) {
      var f = locate(state, id);
      if (f.error) return fail(f.error);
      var r = f.r, at = nowMs(ctx);
      if (r.status === 'open') return fail('Reminder is already open.');
      var from = { status: r.status, dueAt: r.dueAt }, changes = { status: { from: r.status, to: 'open' } };
      if (newDueAt !== undefined && newDueAt !== null) {
        var due = dueFrom(newDueAt, at); if (due.error) return fail(due.error);
        if (due.ms !== r.dueMs) { changes.dueAt = { from: r.dueAt, to: iso(due.ms) }; r.dueAt = iso(due.ms); r.dueMs = due.ms; }
      } else if (r.dueMs === null || r.dueMs <= at) return fail('This reminder is past due. Choose a new future due time to reopen it.');
      r.status = 'open'; r.version += 1;
      log(r, 'reopen', at, changes, { previous: from });
      return { ok: true, state: sorted(f.next), reminder: clone(r), changed: true };
    }

    return { add: add, edit: edit, done: done, cancel: cancel, reopen: reopen };
  }

  // Idempotent scheduling intents. Inputs:
  //   scheduled: dispatchKeys (or {dispatchKey}) the backend currently holds as pending.
  //   delivered: dispatchKeys already delivered. Never re-scheduled, never cancelled.
  //   now: UTC ms or ISO instant (explicit; no hidden clock).
  // Output: { intents, overdue, unknown }. Repeat the call after applying intents => intents is [].
  //   schedule: open, exact time in the future, key neither scheduled nor delivered.
  //   cancel:   scheduled key that is no longer the reminder's current key (done, cancelled,
  //             edited/superseded, or past due and undelivered).
  //   overdue:  open reminders already past due with no delivered key (no past push is scheduled).
  //   unknown:  scheduled keys naming no reminder in this state; left alone (another device may own them).
  function plan(state, input) {
    var e = validate(state);
    if (e) throw Error(e);
    input = input || {};
    var at = parseInstant(input.now);
    if (at === null) throw Error('plan requires an explicit now.');
    var scheduled = keySet(input.scheduled), delivered = keySet(input.delivered);
    var want = Object.create(null), intents = [], overdue = [], byId = Object.create(null);
    sorted(state).reminders.forEach(function (r) {
      byId[r.id] = r;
      var k = r.dueMs === null ? null : dispatchKey(r);
      if (r.status !== 'open' || k === null) return;
      if (r.dueMs > at) {
        want[k] = r;
        if (!scheduled[k] && !delivered[k]) intents.push(intent('schedule', r, k, 'due-in-future'));
      } else if (!delivered[k]) overdue.push({ reminderId: r.id, version: r.version, dueAt: r.dueAt, dispatchKey: k });
    });
    var unknown = [];
    Object.keys(scheduled).sort().forEach(function (k) {
      if (want[k] || delivered[k]) return;
      var m = /^rem:([A-Za-z0-9_-]{1,64}):v(\d+):(-?\d+)$/.exec(k);
      if (!m || !byId[m[1]]) { unknown.push(k); return; }
      var r = byId[m[1]], reason = r.status === 'done' ? 'done' : r.status === 'cancelled' ? 'cancelled' : (Number(m[2]) !== r.version || Number(m[3]) !== r.dueMs) ? 'superseded' : 'past-due';
      intents.push({ action: 'cancel', dispatchKey: k, reminderId: m[1], version: Number(m[2]), dueMs: Number(m[3]), dueAt: iso(Number(m[3])), reason: reason });
    });
    intents.sort(function (a, b) { return a.action === b.action ? (a.dispatchKey < b.dispatchKey ? -1 : a.dispatchKey > b.dispatchKey ? 1 : 0) : (a.action === 'cancel' ? -1 : 1); });
    return { intents: intents, overdue: overdue, unknown: unknown };
  }
  function intent(action, r, k, reason) {
    return { action: action, dispatchKey: k, reminderId: r.id, version: r.version, dueMs: r.dueMs, dueAt: r.dueAt, tz: r.tz, reason: reason };
  }
  // Pure helper: the scheduled-key list after the backend confirmed these intents.
  function applyIntents(scheduled, intents) {
    var s = keySet(scheduled);
    (intents || []).forEach(function (i) { if (i.action === 'schedule') s[i.dispatchKey] = true; else if (i.action === 'cancel') delete s[i.dispatchKey]; });
    return Object.keys(s).sort();
  }

  // Merge two states. Per reminder, one side's history must be a prefix of the other's; the longer
  // wins. Diverged histories are reported, never silently resolved. Commutative and idempotent.
  function merge(a, b) {
    var ea = validate(a) || validate(b);
    if (ea) return fail(ea);
    var out = {}, conflicts = [], seenKey = Object.create(null);
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) {
      if (k === 'reminders' || k in out || seenKey[k]) return;
      seenKey[k] = true;
      if (k in a && k in b && stable(a[k]) !== stable(b[k])) { conflicts.push('state.' + k); return; }
      out[k] = clone(k in a ? a[k] : b[k]);
    });
    var map = Object.create(null);
    a.reminders.concat(b.reminders).forEach(function (r) {
      var cur = map[r.id];
      if (!cur) { map[r.id] = r; return; }
      var s = cur.history.length <= r.history.length ? cur : r, l = s === cur ? r : cur;
      var prefix = s.history.every(function (h, i) { return stable(h) === stable(l.history[i]); });
      if (!prefix) { conflicts.push(r.id); return; }
      if (s.history.length === l.history.length && stable(s) !== stable(l)) { conflicts.push(r.id); return; }
      map[r.id] = l;
    });
    if (conflicts.length) return { ok: false, error: 'Both devices changed the same reminder. Review both copies.', conflicts: conflicts.sort() };
    out.reminders = Object.keys(map).map(function (id) { return clone(map[id]); });
    var err = validate(out);
    return err ? fail(err) : { ok: true, state: sorted(out) };
  }

  return { SCHEMA: SCHEMA, create: create, emptyState: emptyState, validate: validate, parseInstant: parseInstant, dispatchKey: dispatchKey, plan: plan, applyIntents: applyIntents, serialize: serialize, parse: parse, fromLegacy: fromLegacy, merge: merge };
});
