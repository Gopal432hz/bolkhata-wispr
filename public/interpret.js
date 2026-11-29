// BolKhata first-Save interpretation (browser side). OFF by default: nothing leaves the device unless the owner switches it on
// (localStorage 'bolkhata-interpret' = '1') AND the server has its own switch on. The only thing ever sent is the one current sentence ({text}):
// never the customer list, balances or history. The reply is only a PROPOSAL; this module re-checks it locally and decides:
//   fill  - the review screen is filled with the proposal (the owner still edits and presses the final Save/Confirm);
//   ask   - the app and the proposal disagree or are unsure: the owner is asked explicitly (direction chooser), nothing is guessed;
//   local - the normal local flow runs unchanged (service off, slow, failed, or the local parser refuses for a reason the model must not settle).
// Nothing here writes to the ledger and nothing falls back to an automatic save.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.BolKhataInterpret = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ASSIST = ['no_type', 'no_customer', 'no_amount'];
  var MAX_PAISE = 100000000; // Rs 10 lakh, the same ceiling as the local parser
  // 'unknown' until a request is made; then 'active' (the service answered) or 'unavailable' (no answer, disabled, over budget, not signed in...). Shown in the compact status only.
  var lastState = 'unknown';
  var DOWN = ['disabled', 'provider_error', 'provider_unavailable', 'budget', 'budget_total', 'auth_unavailable', 'sign_in', 'not_allowed', 'origin', 'method', 'content_type', 'expired', 'session_expired', 'no_session', 'revoked', 'session_cap', 'rate_limited', 'unavailable'];
  var lastReason = '';
  // PUBLIC JUDGE DEMO mode (window.BOLKHATA_JUDGE.enabled === true, set only by that deployment's judge-config.js): the guest-session route is used instead of the owner route.
  // Normal local/Docker and owner use never sees this: judge is null there.
  function judge() { return typeof window !== 'undefined' && !!window.BOLKHATA_JUDGE && window.BOLKHATA_JUDGE.enabled === true; }
  function note(v) {
    var reason = v && typeof v === 'object' && v.ok === false && typeof v.reason === 'string' ? v.reason : '';
    var next = v && typeof v === 'object' ? (v.ok === false && DOWN.indexOf(v.reason) >= 0 ? 'unavailable' : 'active') : 'unavailable';
    if (reason !== lastReason) { lastReason = reason; lastState = next === 'active' ? lastState : ''; }
    if (next !== lastState) { lastState = next; try { document.dispatchEvent(new Event('bolkhata-interpret-state')); } catch (e) { /* ignore */ } }
  }
  function enabled(storage) {
    if(judge())return true; // Direct judge demo. Session is created lazily on an explicit Save/Get answer.
    var on = false; try { on = (storage || localStorage).getItem('bolkhata-interpret') === '1'; } catch (e) { on = false; }
    // judge mode additionally needs a started guest session: nothing is requested from the judge route before the visitor presses Start demo
    if (on && judge()) return !!(window.BolKhataJudge && window.BolKhataJudge.started());
    return on;
  }
  function nfc(s) { return String(s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); }

  function uuid() { try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* ignore */ } return null; }
  function sessionOf(cloud) { return Promise.resolve().then(function () { return cloud.auth.getSession(); }).then(function (r) { var s = r && r.data && r.data.session; return s && s.access_token && s.user && s.user.id ? s : null; }).catch(function () { return null; }); }

  // Only the one sentence (plus a request id used for idempotency) goes out; kind is 'transaction' unless a caller names another. Failure, timeout, non-200
  // or malformed JSON all mean "use the local flow". With the hosted cloud sign-in present, the current access token is sent as a bearer and the
  // answer is dropped if the signed-in user is missing or changed by the time it arrives; without it (Docker/manual) the server's own session cookie is used.
  // Judge mode request: the guest cookie (HttpOnly, sent automatically) is the only identity; no bearer, no cloud client, body is exactly {text, kind?, requestId}.
  // The answer's refusal reason (ended / allowance used / too fast / session lost) is kept so the screen can say the truth; any refusal means "use the local flow".
  function judgeRequest(text, deps, f) {
    if (!(window.BolKhataJudge && window.BolKhataJudge.started())) { if(window.BolKhataJudge&&window.BolKhataJudge.start)return window.BolKhataJudge.start(false).then(function(ok){if(deps.signal&&deps.signal.aborted)return null;if(ok)return judgeRequest(text,deps,f);note({ok:false,reason:'no_session'});return null;});note({ok:false,reason:'no_session'});return Promise.resolve(null); }
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = null;
    var body = { text: text }; if (deps.kind && deps.kind !== 'transaction') body.kind = deps.kind; var id = uuid(); if (id) body.requestId = id;
    var p = f(deps.url || '/api/judge-understand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin', signal: deps.signal || (ctl ? ctl.signal : undefined), cache: 'no-store' });
    var limit = new Promise(function (resolve) { timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, deps.timeoutMs || 10000); });
    var reply = p.then(function (r) { return r.json().then(function (j) { return { status: r.status, json: j }; }, function () { return { status: r.status, json: null }; }); }).catch(function () { return null; });
    return Promise.race([reply, limit]).then(function (x) {
      clearTimeout(timer);
      if (!x || !x.json || typeof x.json !== 'object') { note(null); return null; }
      if (x.status === 200) { note(x.json); return x.json; }
      note({ ok: false, reason: typeof x.json.reason === 'string' ? x.json.reason : 'unavailable' });
      if (['no_session', 'revoked', 'session_expired'].indexOf(x.json.reason) >= 0 && window.BolKhataJudge && window.BolKhataJudge.sessionLost) window.BolKhataJudge.sessionLost(x.json.reason);
      return null;
    });
  }
  function request(text, deps) {
    deps = deps || {};
    var f = deps.fetch || (typeof fetch === 'function' ? fetch : null);
    if (!f || typeof text !== 'string') return Promise.resolve(null);
    if (judge()) return judgeRequest(text, deps, f);
    var cloud = deps.cloud !== undefined ? deps.cloud : (typeof window !== 'undefined' ? window.BolKhataCloudClient : null);
    var start = cloud ? sessionOf(cloud) : Promise.resolve(undefined);
    return start.then(function (session) {
      if (cloud && !session) { note(null); return null; } // auth lost or signed out: no request at all
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = null;
      var body = { text: text }; if (deps.kind && deps.kind !== 'transaction') body.kind = deps.kind; var id = uuid(); if (id) body.requestId = id;
      var headers = { 'Content-Type': 'application/json' }; if (session) headers.Authorization = 'Bearer ' + session.access_token;
      var p = f(deps.url || '/api/understand', { method: 'POST', headers: headers, body: JSON.stringify(body), signal: deps.signal || (ctl ? ctl.signal : undefined), cache: 'no-store' });
      var limit = new Promise(function (resolve) { timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, deps.timeoutMs || 8000); });
      var reply = p.then(function (r) { return r && r.ok ? r.json() : null; }).catch(function () { return null; });
      return Promise.race([reply, limit]).then(function (v) {
        clearTimeout(timer);
        if (!v || typeof v !== 'object') { note(null); return null; }
        if (!cloud) { note(v); return v; }
        return sessionOf(cloud).then(function (after) { var okSame = after && after.user.id === session.user.id; if (okSame) note(v); return okSame ? v : null; }); // owner changed or signed out meanwhile
      });
    });
  }

  // ctx: { parse(text, known, opts) -> local parser result, known: customer keys (stay on the device) }
  function decide(text, server, ctx) {
    var local = ctx.parse(text, ctx.known);
    // Ambiguous direction / amount / name (any refusal outside the three assist reasons) stays a local question, whatever the model said or how sure it was.
    if (!local.ok && ASSIST.indexOf(local.reason) < 0) return { kind: 'local' };
    if (!server || server.ok !== true) return { kind: 'local' };
    if (server.decision === 'ask') return local.ok ? { kind: 'ask', reason: server.reason || 'model_unsure' } : { kind: 'local' };
    if (server.decision !== 'propose' || !server.proposal || typeof server.proposal !== 'object') return { kind: 'local' };
    var p = server.proposal;
    if (ctx.completion && ctx.completion(text) === 'deferred_credit' && p.type !== 'credit') return { kind: 'local' }; // goods given now, payment later: only a credit
    if ((p.type !== 'credit' && p.type !== 'repayment') || !Number.isSafeInteger(p.paise) || p.paise <= 0 || p.paise > MAX_PAISE || typeof p.customerText !== 'string') return { kind: 'local' };
    var name = p.customerText.trim();
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'\-]*$/u.test(name) || name.length > 60 || nfc(text).indexOf(nfc(name)) < 0) return { kind: 'local' };
    if (local.ok) {
      // Local parser and model both read it: they must agree on money and direction, otherwise ask. The local reading is what fills the screen.
      if (local.intent.paise !== p.paise || local.intent.type !== p.type) return { kind: 'ask', reason: 'model_local_conflict' };
      return { kind: 'fill', intent: { customer: local.intent.customer, paise: local.intent.paise, type: local.intent.type, note: text } };
    }
    // Identity is matched locally against the owner's own customers. Anything but one clear match goes through the normal local flow.
    var who = ctx.parse(name + ' ko 1 udhaar', ctx.known);
    if (!who.ok || !who.intent || !who.intent.customer) return { kind: 'local' };
    return { kind: 'fill', intent: { customer: who.intent.customer, paise: p.paise, type: p.type, note: text } };
  }
  return { enabled: enabled, judge: judge, state: function () { return lastState; }, reason: function () { return lastReason; }, request: request, decide: decide, ASSIST: ASSIST };
});
