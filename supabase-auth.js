// Server-side identity check against the EXISTING Supabase Auth project (no second account system, no local sessions).
// The browser sends its current access token; this module asks Supabase Auth who it belongs to (GET {project}/auth/v1/user, the REST call behind
// supabase.auth.getUser(jwt)). The token is never decoded or trusted locally, and nothing in the request body is ever treated as an identity.
// Server config only: project URL + public (anon) key. No service-role key is used here.
'use strict';

var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var BEARER = /^Bearer ([A-Za-z0-9._~+\/-]{20,4096}=*)$/;

function bearerToken(header) { var m = typeof header === 'string' ? header.match(BEARER) : null; return m ? m[1] : null; }

// -> { ok:true, user:{id,email} } | { ok:false, reason:'invalid' } (Supabase says the token is not valid)
//    | { ok:false, reason:'unavailable' } (timeout, network, 5xx, odd response: the caller must fail closed and make no paid call)
function createSupabaseVerifier(cfg, deps) {
  deps = deps || {};
  var f = deps.fetch || (typeof fetch === 'function' ? fetch : null), timeoutMs = (cfg && cfg.timeoutMs) || 3000;
  var base = null;
  try { var u = new URL(cfg && cfg.url); if (u.protocol === 'https:' || (deps.allowInsecure && u.protocol === 'http:')) base = u.origin; } catch (e) { base = null; }
  function configured() { return !!(base && cfg.anonKey && f); }
  function verify(token) {
    if (!configured()) return Promise.resolve({ ok: false, reason: 'unavailable' });
    if (typeof token !== 'string' || !token) return Promise.resolve({ ok: false, reason: 'invalid' });
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = null;
    var call = f(base + '/auth/v1/user', { method: 'GET', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + token }, signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (r.status === 401 || r.status === 403) return { ok: false, reason: 'invalid' };
      if (!r.ok) return { ok: false, reason: 'unavailable' };
      return r.json().then(function (u) {
        // a real, non-anonymous, authenticated user with a UUID id; anything else is not an owner session
        if (!u || typeof u !== 'object' || typeof u.id !== 'string' || !UUID.test(u.id) || u.aud !== 'authenticated' || u.is_anonymous === true) return { ok: false, reason: 'invalid' };
        return { ok: true, user: { id: u.id.toLowerCase(), email: typeof u.email === 'string' ? u.email : null } };
      });
    }).catch(function () { return { ok: false, reason: 'unavailable' }; });
    var limit = new Promise(function (resolve) { timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) { /* ignore */ } } resolve({ ok: false, reason: 'unavailable' }); }, timeoutMs); });
    return Promise.race([call, limit]).then(function (v) { clearTimeout(timer); return v; });
  }
  return { verify: verify, configured: configured };
}

// Private-pilot allowlist: Supabase user ids (UUIDs, immutable), comma separated. An empty or malformed list allows nobody.
function parseOwnerIds(text) {
  var ids = String(text || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  return ids.every(function (x) { return UUID.test(x); }) ? ids : [];
}

module.exports = { createSupabaseVerifier: createSupabaseVerifier, parseOwnerIds: parseOwnerIds, bearerToken: bearerToken, UUID: UUID };
