// One protected handler for POST /api/understand, shared by the Vercel Node function (api/understand.js) and any other Node host.
// (server.js keeps its own local-cookie route for the keyless Docker/manual fallback and is unchanged.)
//
// Order is fixed and every step fails closed BEFORE anything paid can happen:
//   method -> bearer present -> same-origin Origin -> JSON content type -> server configured -> Supabase Auth verifies the token (never decoded locally)
//   -> user id is on the private-pilot owner allowlist -> bounded body ({kind?, text, requestId?} only; identity fields are never read)
//   -> extractor (durable budget reservation, then provider) -> structured result only.
// Nothing is configured in this repository: with no environment every request ends in 401 (no bearer) or 501 (not configured).
'use strict';

var llm = require('./llm-extract');
var auth = require('./supabase-auth');
var budget = require('./supabase-budget');
var questionIntent = require('./public/question-intent');
var stockIntent = require('./public/stock-intent');

var KINDS = ['transaction', 'question', 'stock'];
var MAX_BODY = 1000;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise(function (resolve) {
    if (req.body !== undefined && req.body !== null) { // some hosts (Vercel) parse JSON before the handler runs
      var b = req.body;
      if (Buffer.isBuffer(b)) b = b.toString('utf8');
      if (typeof b === 'string') { if (Buffer.byteLength(b) > MAX_BODY) return resolve({ tooLarge: true }); try { return resolve({ value: JSON.parse(b) }); } catch (e) { return resolve({ invalid: true }); } }
      try { if (Buffer.byteLength(JSON.stringify(b)) > MAX_BODY) return resolve({ tooLarge: true }); } catch (e) { return resolve({ invalid: true }); }
      return resolve({ value: b });
    }
    var chunks = [], size = 0, tooLarge = false;
    req.on('data', function (c) { size += c.length; if (size > MAX_BODY) { tooLarge = true; chunks = []; } else if (!tooLarge) chunks.push(c); });
    req.on('end', function () { if (tooLarge) return resolve({ tooLarge: true }); try { resolve({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch (e) { resolve({ invalid: true }); } });
    req.on('error', function () { resolve({ invalid: true }); });
  });
}

function sameOrigin(req, extra) {
  var o = req.headers.origin, host = req.headers.host;
  if (!o || !host) return false;
  return o === 'https://' + host || (extra || []).indexOf(o) >= 0;
}

function configFromEnv(env) {
  env = env || process.env;
  return {
    supabaseUrl: env.BOLKHATA_SUPABASE_URL || '', anonKey: env.BOLKHATA_SUPABASE_ANON_KEY || '', serviceKey: env.BOLKHATA_SUPABASE_SERVICE_KEY || '',
    owners: auth.parseOwnerIds(env.BOLKHATA_OWNER_IDS), extraOrigins: String(env.BOLKHATA_ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
    allowInsecure: env.BOLKHATA_ALLOW_INSECURE_LOCAL === '1'
  };
}

// deps (all optional, for tests): env, fetch, extractor, kinds (map kind -> function(text, opts, extractor) -> Promise<result>)
function createHandler(deps) {
  deps = deps || {};
  var cache = null;
  function parts() {
    if (cache) return cache;
    var env = deps.env || process.env, cfg = configFromEnv(env), f = deps.fetch;
    var verifier = auth.createSupabaseVerifier({ url: cfg.supabaseUrl, anonKey: cfg.anonKey }, { fetch: f, allowInsecure: cfg.allowInsecure });
    var store = budget.createSupabaseBudget({ url: cfg.supabaseUrl, serviceKey: cfg.serviceKey }, { fetch: f, allowInsecure: cfg.allowInsecure });
    var extractor = deps.extractor || llm.createExtractor(llm.configFromEnv(env), { budgetStore: store });
    cache = { cfg: cfg, verifier: verifier, extractor: extractor, ready: !!(verifier.configured() && cfg.serviceKey && cfg.owners.length && extractor.ready()) };
    return cache;
  }
  var kinds = Object.assign({ transaction: function (text, o, ex) { return ex.extract(text, o); }, question: function (text, o, ex) { return ex.run(questionIntent.SPEC, text, o); }, stock: function (text, o, ex) { return ex.run(stockIntent.SPEC, text, o); } }, deps.kinds || {});

  return async function handler(req, res) {
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { ok: false, reason: 'method' }); }
      var token = auth.bearerToken(req.headers.authorization);
      if (!token) return send(res, 401, { ok: false, reason: 'sign_in' });
      var p = parts();
      if (!sameOrigin(req, p.cfg.extraOrigins)) return send(res, 403, { ok: false, reason: 'origin' });
      if (!/^application\/json(?:;|$)/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { ok: false, reason: 'content_type' });
      if (!p.ready) return send(res, 501, { ok: false, reason: 'disabled' });
      var who = await p.verifier.verify(token);
      if (!who.ok) return who.reason === 'unavailable' ? send(res, 503, { ok: false, reason: 'auth_unavailable' }) : send(res, 401, { ok: false, reason: 'sign_in' });
      if (p.cfg.owners.indexOf(who.user.id) < 0) return send(res, 403, { ok: false, reason: 'not_allowed' });
      var len = Number(req.headers['content-length']);
      if (Number.isFinite(len) && len > MAX_BODY) return send(res, 413, { ok: false, reason: 'too_large' });
      var body = await readBody(req);
      if (body.tooLarge) return send(res, 413, { ok: false, reason: 'too_large' });
      var b = body.value;
      if (body.invalid || !b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { ok: false, reason: 'bad_request' });
      // exactly these keys; any other field (user, owner, account, id, token...) makes the request invalid instead of being half-trusted
      if (Object.keys(b).some(function (k) { return ['kind', 'text', 'requestId'].indexOf(k) < 0; })) return send(res, 400, { ok: false, reason: 'bad_request' });
      var kind = b.kind === undefined ? 'transaction' : b.kind;
      if (KINDS.indexOf(kind) < 0 || typeof b.text !== 'string') return send(res, 400, { ok: false, reason: 'bad_request' });
      if (b.requestId !== undefined && !(typeof b.requestId === 'string' && auth.UUID.test(b.requestId))) return send(res, 400, { ok: false, reason: 'bad_request' });
      if (!kinds[kind]) return send(res, 501, { ok: false, reason: 'not_available' });
      var clientKey = require('crypto').createHash('sha256').update('owner:' + who.user.id).digest('hex').slice(0, 16);
      var result = await kinds[kind](b.text, { clientKey: clientKey, owner: who.user.id, requestId: b.requestId ? b.requestId.toLowerCase() : undefined }, p.extractor);
      return send(res, 200, result);
    } catch (e) {
      return send(res, 200, { ok: false, reason: 'provider_error' }); // never echoes the sentence or the error
    }
  };
}

module.exports = { createHandler: createHandler, configFromEnv: configFromEnv, KINDS: KINDS, MAX_BODY: MAX_BODY };
