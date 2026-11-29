// BolKhata server: zero-dependency node server.
// Serves the static app. No API keys, no environment variables required.
// Voice input happens entirely in the browser (Wispr Flow or the
// browser's own speech recognition); this server never sees audio.

'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var os = require('os');
var execFile = require('child_process').execFile;

var accounts = require('./accounts');
var llm = require('./llm-extract');
// Optional natural-input assist: OFF unless BOLKHATA_LLM_ENABLED=1 plus a key and model are set. The app does not call it yet.
// Optional model assist: OFF unless BOLKHATA_LLM_* caps, a key and a model are set. The spend budget must live in a durable file (BOLKHATA_LLM_BUDGET_FILE);
// without one every reservation is refused, so it cannot spend. The file lock is for several processes on one host only.
var extractor = llm.createExtractor(llm.configFromEnv(process.env), { budgetStore: process.env.BOLKHATA_LLM_BUDGET_FILE ? llm.createFileBudget(process.env.BOLKHATA_LLM_BUDGET_FILE) : llm.createClosedBudget() });

var PORT = parseInt(process.env.PORT || '8080', 10);
var PUBLIC_DIR = path.join(__dirname, 'public');

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res) {
  var urlPath; try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); } catch(e) { res.writeHead(400); res.end('Invalid path'); return; }
  if (urlPath === '/') urlPath = '/index.html';
  var filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (filePath !== PUBLIC_DIR && filePath.indexOf(PUBLIC_DIR + path.sep) !== 0) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, function (err, data) {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

var server = http.createServer(async function (req, res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  if (await accounts.handle(req, res)) return;
  if (req.method === 'POST' && req.url === '/api/understand') {
    // Paid path. Authentication comes first and is the server's own session cookie: no body field, header or client-supplied id is ever trusted as an identity.
    // Origin is only a CSRF layer on top (it must be present AND same-origin); it is not authentication. Nothing is read, parsed or sent on until a session exists.
    var account = accounts.authenticate(req);
    if (!account) { res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ ok: false, reason: 'sign_in' })); return; }
    var uo = req.headers.origin;
    if (uo !== 'http://' + req.headers.host && uo !== 'https://' + req.headers.host) { res.writeHead(403); res.end('Origin rejected'); return; }
    if (!/^application\/json(?:;|$)/i.test(String(req.headers['content-type'] || ''))) { res.writeHead(415); res.end('JSON only'); return; }
    if (!extractor.ready()) { res.writeHead(501, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, reason: 'disabled' })); return; }
    var uchunks = [], usize = 0, utoo = false;
    req.on('data', function (b) { usize += b.length; if (usize > 2000) { utoo = true; uchunks = []; } else if (!utoo) uchunks.push(b); });
    req.on('end', function () {
      if (utoo) { res.writeHead(413); res.end('Too long'); return; }
      var ub; try { ub = JSON.parse(Buffer.concat(uchunks).toString()); } catch (e) { res.writeHead(400); res.end('Invalid request'); return; }
      // The per-client limit is keyed on the authenticated account (hashed), never on an IP or a field the client sent.
      var client = require('crypto').createHash('sha256').update('acct:' + account).digest('hex').slice(0, 16);
      extractor.extract(ub && ub.text, { clientKey: client }).then(function (r) {
        // only the structured result leaves the server; the sentence is never echoed or logged
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(r));
      }, function () { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, reason: 'provider_error' })); });
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/api/speak') {
    var origin=req.headers.origin;
    if(origin && origin!=='http://'+req.headers.host && origin!=='https://'+req.headers.host){res.writeHead(403);res.end('Origin rejected');return;}
    var chunks=[],size=0,tooLarge=false;
    req.on('data',function(b){size+=b.length;if(size>12000){tooLarge=true;chunks=[];}else if(!tooLarge)chunks.push(b);});
    req.on('end',function(){
      if(tooLarge){res.writeHead(413);res.end('Readback is too long.');return;}
      var b;try{b=JSON.parse(Buffer.concat(chunks).toString());}catch(e){res.writeHead(400);res.end('Invalid readback');return;}
      if(typeof b.text!=='string'||!b.text.trim()||b.text.length>1500||!['hi-IN','en-IN'].includes(b.lang)){res.writeHead(400);res.end('Local speech supports Hindi or English, up to 1500 characters.');return;}
      var child=require('child_process').spawn('espeak-ng',['-v',b.lang==='hi-IN'?'hi':'en-in','-s','145','--stdin','--stdout'],{stdio:['pipe','pipe','ignore']}),audio=[],bytes=0,failed=false;
      var timer=setTimeout(function(){failed=true;child.kill();},15000);
      child.on('error',function(){failed=true;});
      child.stdout.on('data',function(c){bytes+=c.length;if(bytes<12*1024*1024)audio.push(c);else{failed=true;child.kill();}});
      child.on('close',function(code){clearTimeout(timer);if(failed||code!==0){res.writeHead(503);res.end('Local voice unavailable. Read the answer on screen.');return;}res.writeHead(200,{'Content-Type':'audio/wav','Cache-Control':'no-store'});res.end(Buffer.concat(audio));});
      child.stdin.on('error',function(){});child.stdin.end(b.text);
    });return;
  }
  if (req.method === 'POST' && req.url === '/api/ocr') {
    if (!/^image\/(png|jpeg|webp)$/.test(req.headers['content-type'] || '')) { res.writeHead(415); res.end('Use a PNG, JPEG or WebP photo.'); return; }
    var origin = req.headers.origin;
    if (origin && origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host) { res.writeHead(403); res.end('Origin rejected'); return; }
    var chunks=[], size=0, rejected=false;
    req.on('data',function(b){size+=b.length;if(size>8*1024*1024){rejected=true;chunks=[];}else if(!rejected)chunks.push(b);});
    req.on('end',function(){
      if(rejected){res.writeHead(413);res.end('Photo must be below 8 MB.');return;}
      fs.mkdtemp(path.join(os.tmpdir(),'bolkhata-photo-'),function(err,dir){
        if(err){res.writeHead(500);res.end('Cannot prepare local extraction.');return;}
        var file=path.join(dir,'photo');
        fs.writeFile(file,Buffer.concat(chunks),function(err){
          if(err){fs.rm(dir,{recursive:true,force:true},function(){});res.writeHead(500);res.end('Cannot read photo.');return;}
          execFile('tesseract',[file,'stdout','-l','eng+hin'],{timeout:45000,maxBuffer:1024*1024},function(err,out){
            fs.rmSync(dir,{recursive:true,force:true});
            if(err){res.writeHead(503,{'Content-Type':'text/plain'});res.end('Local OCR unavailable or could not read this photo. Check Tesseract English/Hindi installation and image quality. Nothing saved.');return;}
            res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({text:out}));
          });
        });
      });
    });return;
  }
  if (req.method === 'GET') { serveStatic(req, res); return; }
  res.writeHead(405); res.end('Method not allowed');
});

server.listen(PORT, function () {
  console.log('BolKhata listening on http://localhost:' + PORT);
});
