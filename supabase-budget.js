// Durable, transactional LLM budget on the existing Supabase project (see supabase/llm-budget.sql, a DRAFT that has not been run anywhere).
// Server only: it calls two SECURITY DEFINER functions with the service-role key, which stays in server configuration and is never sent to a browser.
// All caps (global and per owner) live in the database; this file only carries the request. Unavailable/odd responses fail CLOSED: no reservation, no paid call.
'use strict';

function createSupabaseBudget(cfg, deps) {
  deps = deps || {};
  var f = deps.fetch || (typeof fetch === 'function' ? fetch : null), timeoutMs = (cfg && cfg.timeoutMs) || 3000, base = null;
  try { var u = new URL(cfg && cfg.url); if (u.protocol === 'https:' || (deps.allowInsecure && u.protocol === 'http:')) base = u.origin; } catch (e) { base = null; }
  function rpc(name, body) {
    if (!base || !cfg.serviceKey || !f) return Promise.reject(new Error('budget-unconfigured'));
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = null;
    var call = f(base + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.serviceKey, Authorization: 'Bearer ' + cfg.serviceKey }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error('budget-status');
      return r.json();
    });
    var limit = new Promise(function (_, reject) { timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) { /* ignore */ } } reject(new Error('budget-timeout')); }, timeoutMs); });
    return Promise.race([call, limit]).then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
  }
  return {
    // -> { ok:true } | { ok:false, reason:'duplicate_request'|'budget_total' }. A throw (network, 5xx, bad shape) is treated by the extractor as refused.
    reserve: function (r) {
      if (!r.owner) return Promise.resolve({ ok: false, reason: 'budget_total' });
      return rpc('llm_reserve', { p_request_id: r.requestId, p_owner: r.owner, p_worst: r.worstMicro }).then(function (j) {
        if (j && j.ok === true) return { ok: true };
        return { ok: false, reason: j && j.reason === 'duplicate_request' ? 'duplicate_request' : 'budget_total' };
      });
    },
    // The reservation is the charge unless this succeeds, so any failure here just leaves the worst case recorded.
    settle: function (u) { return rpc('llm_settle', { p_request_id: u.requestId, p_owner: u.owner, p_actual: u.actualMicro, p_overage: !!u.overage }); }
  };
}

module.exports = { createSupabaseBudget: createSupabaseBudget };
