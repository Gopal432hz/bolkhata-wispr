// PUBLIC JUDGE DEMO backend (separate from the private owner route; understand-handler.js is untouched).
//   POST /api/judge-start       -> a server-issued, cryptographically random guest session in a Secure/HttpOnly/SameSite cookie. No login, no Supabase auth, no
//                                  anonymous-auth project change. Only the token's SHA-256 is stored.
//   POST /api/judge-understand  -> the same validated extractor/schemas as the owner route, with the cookie as the only identity. Body is exactly
//                                  {kind,text,requestId}: the ledger, customer list, history and balances are never in a request.
// Every limit lives in the database (supabase/judge-budget.sql): evaluation end, global 300 calls / 300000 micro-USD, per-session 30 calls and 3/min,
// global 10/min, session creation 6/hour per salted IP hash. Nothing is configured in this repository; with no environment both routes answer 501.
// Order of checks: method -> same-origin Origin (+ Sec-Fetch-Site) -> JSON content type -> configured -> cookie -> bounded body -> database reserve (verifies
// session, expiry, caps, rates, duplicates BEFORE any provider call) -> extractor. Anything odd fails closed, and no paid call is made on any invalid request.
'use strict';

var crypto = require('crypto');
var llm = require('./llm-extract');
var store = require('./supabase-judge-budget');
var questionIntent = require('./public/question-intent');
var stockIntent = require('./public/stock-intent');

var KINDS = ['transaction', 'question', 'stock'];
var MAX_BODY = 1000, MAX_START_BODY = 200;
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var DEFAULT_EXPIRES_AT = '2026-12-13T18:30:00Z';

function send(res, status, body, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  Object.keys(headers || {}).forEach(function (k) { res.setHeader(k, headers[k]); });
  res.end(JSON.stringify(body));
}
function isHttps(req) { return !!(req.socket && req.socket.encrypted) || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'; }
function cookieName(req) { return isHttps(req) ? '__Host-bk_judge' : 'bk_judge'; } // the __Host- prefix needs Secure, so plain http (local tests only) uses the plain name
function readCookie(req) {
  var raw = String(req.headers.cookie || ''), name = cookieName(req), out = null;
  raw.split(';').forEach(function (p) { var i = p.indexOf('='); if (i > 0 && p.slice(0, i).trim() === name) out = p.slice(i + 1).trim(); });
  return out && /^[A-Za-z0-9_-]{43}$/.test(out) ? out : null; // 32 random bytes, base64url
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function sameOrigin(req, extra) {
  var o = req.headers.origin, host = req.headers.host;
  if (!o || !host) return false;
  var site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return false;
  return o === 'https://' + host || o === 'http://' + host && !isHttps(req) && process.env.BOLKHATA_JUDGE_ALLOW_HTTP === '1' || (extra || []).indexOf(o) >= 0;
}
function readBody(req, max) {
  return new Promise(function (resolve) {
    if (req.body !== undefined && req.body !== null) {
      var b = req.body;
      if (Buffer.isBuffer(b)) b = b.toString('utf8');
      if (typeof b === 'string') { if (Buffer.byteLength(b) > max) return resolve({ tooLarge: true }); if (!b.trim()) return resolve({ value: {} }); try { return resolve({ value: JSON.parse(b) }); } catch (e) { return resolve({ invalid: true }); } }
      try { if (Buffer.byteLength(JSON.stringify(b)) > max) return resolve({ tooLarge: true }); } catch (e) { return resolve({ invalid: true }); }
      return resolve({ value: b });
    }
    var chunks = [], size = 0, tooLarge = false;
    req.on('data', function (c) { size += c.length; if (size > max) { tooLarge = true; chunks = []; } else if (!tooLarge) chunks.push(c); });
    req.on('end', function () { if (tooLarge) return resolve({ tooLarge: true }); var t = Buffer.concat(chunks).toString('utf8'); if (!t.trim()) return resolve({ value: {} }); try { resolve({ value: JSON.parse(t) }); } catch (e) { resolve({ invalid: true }); } });
    req.on('error', function () { resolve({ invalid: true }); });
  });
}
function configFromEnv(env) {
  env = env || process.env;
  var salt = env.BOLKHATA_JUDGE_IP_SALT || '', ttl = Number(env.BOLKHATA_JUDGE_SESSION_TTL_SECONDS) || 7200;
  return {
    enabled: env.BOLKHATA_JUDGE_ENABLED === '1', url: env.BOLKHATA_JUDGE_SUPABASE_URL || '', serviceKey: env.BOLKHATA_JUDGE_SUPABASE_SERVICE_KEY || '',
    ipSalt: salt, ipHeader: String(env.BOLKHATA_JUDGE_IP_HEADER || 'x-vercel-forwarded-for').toLowerCase(), ttlSeconds: Math.max(300, Math.min(86400, ttl)),
    expiresAt: env.BOLKHATA_JUDGE_EXPIRES_AT || DEFAULT_EXPIRES_AT, extraOrigins: String(env.BOLKHATA_JUDGE_ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
    allowInsecure: env.BOLKHATA_JUDGE_ALLOW_HTTP === '1'
  };
}
// the ONE trusted hosting header; X-Forwarded-For and the socket address are never used (a client can set or a proxy can rewrite them). Missing = fail closed.
function ipOf(req, header) {
  var v = req.headers[header]; if (Array.isArray(v)) v = v[0];
  if (typeof v !== 'string') return null;
  v = v.split(',')[0].trim();
  return v && v.length <= 64 && /^[0-9a-fA-F:.]+$/.test(v) ? v : null;
}
function ipHash(salt, ip) { return crypto.createHmac('sha256', salt).update(ip).digest('hex'); }
var STATUS = { no_session: 401, revoked: 401, session_expired: 401, expired: 410, rate_limited: 429, session_cap: 429, budget_total: 429, duplicate_request: 409, unavailable: 503, bad_request: 400 };
function statusFor(reason) { return STATUS[reason] || 503; }

function create(deps) {
  deps = deps || {};
  var cache = null;
  function parts() {
    if (cache) return cache;
    var env = deps.env || process.env, cfg = configFromEnv(env);
    var st = deps.store || store.createJudgeStore({ url: cfg.url, serviceKey: cfg.serviceKey }, { fetch: deps.fetch, allowInsecure: cfg.allowInsecure });
    var extractor = deps.extractor || llm.createExtractor(Object.assign(llm.configFromEnv(env), { fixedReserve: true }), { budgetStore: st });
    var expiresMs = Date.parse(cfg.expiresAt);
    var ready = !!(cfg.enabled && st.configured && st.configured() && cfg.ipSalt.length >= 16 && Number.isFinite(expiresMs) && extractor.ready());
    cache = { cfg: cfg, store: st, extractor: extractor, expiresMs: expiresMs, ready: ready };
    return cache;
  }
  var now = deps.now || Date.now;
  function expired(p) { return !Number.isFinite(p.expiresMs) || now() >= p.expiresMs; }
  var kinds = Object.assign({ transaction: function (t, o, ex) { return ex.extract(t, o); }, question: function (t, o, ex) { return ex.run(questionIntent.SPEC, t, o); }, stock: function (t, o, ex) { return ex.run(stockIntent.SPEC, t, o); } }, deps.kinds || {});

  async function start(req, res) {
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { ok: false, reason: 'method' }); }
      var p = parts();
      if (!sameOrigin(req, p.cfg.extraOrigins)) return send(res, 403, { ok: false, reason: 'origin' });
      var len = Number(req.headers['content-length']);
      if (Number.isFinite(len) && len > MAX_START_BODY) return send(res, 413, { ok: false, reason: 'too_large' });
      if (Number.isFinite(len) && len > 0 && !/^application\/json(?:;|$)/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { ok: false, reason: 'content_type' });
      if (!p.ready) return send(res, 501, { ok: false, reason: 'disabled' });
      if (expired(p)) return send(res, 410, { ok: false, reason: 'expired' });
      var body = await readBody(req, MAX_START_BODY);
      if (body.tooLarge) return send(res, 413, { ok: false, reason: 'too_large' });
      var b = body.value;
      if (body.invalid || !isObj(b) || Object.keys(b).some(function (k) { return k !== 'new'; }) || (b.new !== undefined && typeof b.new !== 'boolean')) return send(res, 400, { ok: false, reason: 'bad_request' });
      var existing = readCookie(req), eh = existing ? hashToken(existing) : null;
      if (eh && !b.new) { // double-click / reload: keep the live session instead of making another one
        var live = await p.store.checkSession(eh).catch(function () { return { ok: false, reason: 'unavailable' }; });
        if (live.ok) return send(res, 200, { ok: true, reused: true, sessionExpiresAt: live.expiresAt, evaluationEndsAt: live.evaluationEndsAt });
        if (live.reason === 'unavailable') return send(res, 503, { ok: false, reason: 'unavailable' });
      }
      var ip = ipOf(req, p.cfg.ipHeader);
      if (!ip) return send(res, 503, { ok: false, reason: 'unavailable' }); // no trusted address: fail closed
      if (eh && b.new) await p.store.revokeSession(eh).catch(function () { /* best effort: the old cookie is replaced below anyway */ });
      var token = crypto.randomBytes(32).toString('base64url'), created = await p.store.createSession(hashToken(token), ipHash(p.cfg.ipSalt, ip), p.cfg.ttlSeconds).catch(function () { return { ok: false, reason: 'unavailable' }; });
      if (!created.ok) return send(res, statusFor(created.reason), { ok: false, reason: created.reason === 'bad_request' ? 'unavailable' : created.reason });
      var secure = isHttps(req);
      return send(res, 200, { ok: true, sessionExpiresAt: created.expiresAt, evaluationEndsAt: created.evaluationEndsAt },
        { 'Set-Cookie': cookieName(req) + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + p.cfg.ttlSeconds + (secure ? '; Secure' : '') });
    } catch (e) { return send(res, 503, { ok: false, reason: 'unavailable' }); }
  }

  async function understand(req, res) {
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { ok: false, reason: 'method' }); }
      var p = parts();
      if (!sameOrigin(req, p.cfg.extraOrigins)) return send(res, 403, { ok: false, reason: 'origin' });
      if (!/^application\/json(?:;|$)/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { ok: false, reason: 'content_type' });
      var len = Number(req.headers['content-length']);
      if (Number.isFinite(len) && len > MAX_BODY) return send(res, 413, { ok: false, reason: 'too_large' });
      if (!p.ready) return send(res, 501, { ok: false, reason: 'disabled' });
      var token = readCookie(req);
      if (!token) return send(res, 401, { ok: false, reason: 'no_session' });
      if (expired(p)) return send(res, 410, { ok: false, reason: 'expired' });
      var body = await readBody(req, MAX_BODY);
      if (body.tooLarge) return send(res, 413, { ok: false, reason: 'too_large' });
      var b = body.value;
      if (body.invalid || !isObj(b)) return send(res, 400, { ok: false, reason: 'bad_request' });
      if (Object.keys(b).some(function (k) { return ['kind', 'text', 'requestId'].indexOf(k) < 0; })) return send(res, 400, { ok: false, reason: 'bad_request' });
      var kind = b.kind === undefined ? 'transaction' : b.kind;
      if (KINDS.indexOf(kind) < 0 || typeof b.text !== 'string' || !kinds[kind]) return send(res, 400, { ok: false, reason: 'bad_request' });
      if (b.requestId !== undefined && !(typeof b.requestId === 'string' && UUID.test(b.requestId))) return send(res, 400, { ok: false, reason: 'bad_request' });
      var th = hashToken(token);
      // the session hash goes in as the budget "owner": the database verifies it (exists, not revoked, not expired) before any provider call
      var result = await kinds[kind](b.text, { clientKey: th.slice(0, 16), owner: th, requestId: b.requestId ? b.requestId.toLowerCase() : undefined }, p.extractor);
      if (result && result.ok === false && STATUS[result.reason] && ['no_session', 'revoked', 'session_expired', 'expired', 'rate_limited', 'session_cap', 'budget_total', 'duplicate_request', 'unavailable'].indexOf(result.reason) >= 0) return send(res, statusFor(result.reason), { ok: false, reason: result.reason });
      return send(res, 200, result);
    } catch (e) { return send(res, 503, { ok: false, reason: 'unavailable' }); } // never echoes the text or the error
  }
  return { start: start, understand: understand, parts: parts };
}
function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

module.exports = { create: create, configFromEnv: configFromEnv, hashToken: hashToken, ipHash: ipHash, ipOf: ipOf, readCookie: readCookie, DEFAULT_EXPIRES_AT: DEFAULT_EXPIRES_AT, KINDS: KINDS };
