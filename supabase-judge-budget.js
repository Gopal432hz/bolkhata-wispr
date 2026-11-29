// Durable, transactional budget + guest-session store for the PUBLIC JUDGE DEMO (see supabase/judge-budget.sql, a draft that has not been run anywhere).
// Server only. It calls SECURITY DEFINER functions with the service-role key (kept in server configuration, never sent to a browser). It stores no user text or
// ledger data: only token HASHES, salted IP hashes, counts and money in micro-dollars. Every unavailable/odd answer fails CLOSED (no reservation, no paid call).
// The extractor's budget interface is reserve({requestId, owner, worstMicro}) / settle(...); here `owner` carries the guest session's token hash.
'use strict';

var REASONS = ['duplicate_request', 'budget_total', 'expired', 'session_expired', 'revoked', 'no_session', 'session_cap', 'rate_limited', 'unavailable', 'bad_request'];

function createJudgeStore(cfg, deps) {
  deps = deps || {};
  var f = deps.fetch || (typeof fetch === 'function' ? fetch : null), timeoutMs = (cfg && cfg.timeoutMs) || 3000, base = null;
  try { var u = new URL(cfg && cfg.url); if (u.protocol === 'https:' || (deps.allowInsecure && u.protocol === 'http:')) base = u.origin; } catch (e) { base = null; }
  function configured() { return !!(base && cfg.serviceKey && f); }
  function rpc(name, body) {
    if (!configured()) return Promise.reject(new Error('judge-unconfigured'));
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = null;
    var call = f(base + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.serviceKey, Authorization: 'Bearer ' + cfg.serviceKey }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error('judge-status');
      return r.json();
    });
    var limit = new Promise(function (_, reject) { timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) { /* ignore */ } } reject(new Error('judge-timeout')); }, timeoutMs); });
    return Promise.race([call, limit]).then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
  }
  function reason(j) { return j && typeof j.reason === 'string' && REASONS.indexOf(j.reason) >= 0 ? j.reason : 'unavailable'; }
  return {
    configured: configured,
    // -> {ok:true, expiresAt, evaluationEndsAt} | {ok:false, reason}; a throw (network, 5xx, odd shape) is reported by the caller as unavailable
    createSession: function (tokenHash, ipHash, ttlSeconds) { return rpc('judge_create_session', { p_token_hash: tokenHash, p_ip_hash: ipHash, p_ttl_seconds: ttlSeconds }).then(function (j) { return j && j.ok === true ? { ok: true, expiresAt: j.expires_at, evaluationEndsAt: j.evaluation_ends_at } : { ok: false, reason: reason(j) }; }); },
    checkSession: function (tokenHash) { return rpc('judge_session_check', { p_token_hash: tokenHash }).then(function (j) { return j && j.ok === true ? { ok: true, expiresAt: j.expires_at, evaluationEndsAt: j.evaluation_ends_at, calls: j.calls, callCap: j.call_cap } : { ok: false, reason: reason(j) }; }); },
    revokeSession: function (tokenHash) { return rpc('judge_revoke_session', { p_token_hash: tokenHash }).then(function (j) { return { ok: !!(j && j.ok === true) }; }); },
    // extractor budget interface
    reserve: function (r) {
      if (!r.owner) return Promise.resolve({ ok: false, reason: 'no_session' });
      return rpc('judge_reserve', { p_token_hash: r.owner, p_request_id: r.requestId, p_worst: r.worstMicro }).then(function (j) { return j && j.ok === true ? { ok: true } : { ok: false, reason: reason(j) }; }, function () { return { ok: false, reason: 'unavailable' }; }); // database trouble is 'unavailable', never mistaken for an exhausted allowance
    },
    // the reservation is the charge unless this succeeds, so any failure here just leaves the worst case recorded
    settle: function (u) { return rpc('judge_settle', { p_token_hash: u.owner, p_request_id: u.requestId, p_actual: u.actualMicro, p_overage: !!u.overage }); }
  };
}

module.exports = { createJudgeStore: createJudgeStore, REASONS: REASONS };
