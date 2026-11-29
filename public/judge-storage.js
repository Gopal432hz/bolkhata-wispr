// Public judge demo ONLY (does nothing unless judge-config.js enabled it): every "bolkhata-*" key the app uses is stored under a private per-guest namespace
// ("bolkhata-judge-d:<random>:<key>"), so the demo never reads, writes or deletes anything else on this origin (owner keys included), and a guest's fictional
// records can never become another guest's data: a new guest session, or an ended one found on the next visit, wipes the old namespace and starts a new one.
// The namespace and the session flag live in localStorage (browser level, shared by tabs), matching the browser-wide guest cookie.
(function () {
  'use strict';
  var J = window.BOLKHATA_JUDGE;
  if (!J || J.enabled !== true) return;
  var real; try { real = window.localStorage; } catch (e) { return; }
  var META = 'bolkhata-judge-', NS_KEY = 'bolkhata-judge-ns', FLAG = 'bolkhata-judge-session';
  function rnd() { var a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); }); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function prefix(ns) { return 'bolkhata-judge-d:' + ns + ':'; }
  function wipe(ns) { if (!ns) return; var p = prefix(ns), del = []; for (var i = 0; i < real.length; i++) { var k = real.key(i); if (k && k.indexOf(p) === 0) del.push(k); } del.forEach(function (k) { real.removeItem(k); }); }
  var ns = real.getItem(NS_KEY);
  // an ended guest session found at load: its records are gone for the next guest
  try { var f = JSON.parse(real.getItem(FLAG) || 'null'); if (f && Number.isFinite(f.until) && f.until <= Date.now()) { wipe(ns); ns = null; real.removeItem(FLAG); } } catch (e) { real.removeItem(FLAG); }
  if (!ns) { ns = rnd(); real.setItem(NS_KEY, ns); }
  function map(k) { k = String(k); return k.indexOf('bolkhata-') === 0 && k.indexOf(META) !== 0 ? prefix(ns) + k : k; }
  var shim = {
    getItem: function (k) { return real.getItem(map(k)); }, setItem: function (k, v) { real.setItem(map(k), v); }, removeItem: function (k) { real.removeItem(map(k)); },
    clear: function () { wipe(ns); }, key: function (i) { var p = prefix(ns), n = -1; for (var j = 0; j < real.length; j++) { var k = real.key(j); if (k && k.indexOf(p) === 0 && ++n === i) return k.slice(p.length); } return null; },
    get length() { var p = prefix(ns), n = 0; for (var j = 0; j < real.length; j++) { var k = real.key(j); if (k && k.indexOf(p) === 0) n++; } return n; }
  };
  var ok = false; try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } }); ok = window.localStorage === shim; } catch (e) { ok = false; }
  window.BolKhataJudgeStorage = { ok: ok, real: real, rotate: function () { wipe(ns); ns = rnd(); real.setItem(NS_KEY, ns); }, flag: FLAG };
})();
