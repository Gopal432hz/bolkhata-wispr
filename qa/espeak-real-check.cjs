'use strict';
// Real-browser check of the bundled eSpeak path (not a mock): serves public/ locally, loads the real worker through
// BolKhataBrowserMedia and verifies the audio the app would play. Needs the vendored assets (sh scripts/fetch-browser-assets.sh)
// and Playwright Chromium. Usage: node qa/espeak-real-check.cjs [publicDir]
const http=require('http'),fs=require('fs'),path=require('path');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..','public'));
if(!fs.existsSync(path.join(dir,'vendor','espeak','espeakng.worker.js'))){console.log('SKIP: vendor/espeak assets not present (run scripts/fetch-browser-assets.sh). Nothing was verified.');process.exit(0);}
const {chromium}=require('playwright');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json'};
const srv=http.createServer((q,r)=>{const f=path.join(dir,q.url==='/'?'index.html':decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(dir)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f));});
srv.listen(0,async()=>{
 const browser=await chromium.launch();let failed=false;const check=(ok,msg)=>{console.log((ok?'PASS ':'FAIL ')+msg);if(!ok)failed=true;};
 try{
  const page=await browser.newPage();page.on('pageerror',e=>{console.log('pageerror',String(e).slice(0,160));});
  await page.goto('http://127.0.0.1:'+srv.address().port+'/');
  await page.addScriptTag({url:'vendor/espeak/espeakng.js'});
  const res=await page.evaluate(async()=>{
   function dup(a){let d=0,n=Math.floor(a.length/2);for(let i=0;i<n;i++)if(a[2*i]===a[2*i+1])d++;return {pairs:n,dup:d};}
   // raw worker output, exactly as the vendored worker returns it
   const raw=await new Promise(res=>{const w=new eSpeakNG('vendor/espeak/espeakng.worker.js',()=>{w.set_voice('hi');w.set_rate(145);const ch=[];let t=0;w.synthesize('आपको रमेश से 100 रुपये 50 पैसे लेने हैं।',(s)=>{if(s){const c=new Float32Array(s);ch.push(c);t+=c.length;return;}const all=new Float32Array(t);let o=0;ch.forEach(c=>{all.set(c,o);o+=c.length;});res(all);});});});
   const out={rawLen:raw.length,rawDup:dup(raw)};
   const cases={hi:['आपको रमेश से 100 रुपये 50 पैसे लेने हैं।','hi-IN'],hiPause:['आपको रमेश से 100 रुपये, 50 पैसे लेने हैं।','hi-IN'],en:['You need to collect 100 rupees 50 paise from Ramesh.','en-IN'],enPause:['You need to collect 100 rupees, 50 paise from Ramesh.','en-IN']};
   out.cases={};
   for(const k of Object.keys(cases)){const r=await BolKhataBrowserMedia.synthesize(cases[k][0],cases[k][1]);let nz=0,peak=0;for(const s of r.samples){if(s!==0)nz++;if(Math.abs(s)>peak)peak=Math.abs(s);}
    // longest run of near-silence inside the speech (ignoring 100 ms at each end), in ms
    const thr=0.01,min=Math.floor(r.rate*0.1);let best=0,run=0;for(let i=min;i<r.samples.length-min;i++){if(Math.abs(r.samples[i])<thr){run++;if(run>best)best=run;}else run=0;}
    out.cases[k]={frames:r.samples.length,rate:r.rate,seconds:+(r.samples.length/r.rate).toFixed(2),nonzero:nz,peak:+peak.toFixed(3),adjacentDuplicates:dup(r.samples),longestQuietMs:Math.round(best/r.rate*1000)};}
   // the Web Audio buffer the app builds from it
   const ctx=new (window.AudioContext||window.webkitAudioContext)();const r=await BolKhataBrowserMedia.synthesize('रमेश','hi-IN');const buf=ctx.createBuffer(1,r.samples.length,r.rate);out.bufferSeconds=+buf.duration.toFixed(2);out.bufferFrames=buf.length;out.bufferRate=buf.sampleRate===r.rate?r.rate:buf.sampleRate;await ctx.close();
   out.toMono={stereo:Array.from(BolKhataBrowserMedia.toMono(new Float32Array([1,1,2,2,3,3]))),mono:Array.from(BolKhataBrowserMedia.toMono(new Float32Array([1,2,3,4]))),odd:BolKhataBrowserMedia.toMono(new Float32Array([1,1,2])).length};
   return out;});
  console.log(JSON.stringify(res,null,1));
  check(res.rawDup.dup===res.rawDup.pairs,'vendored worker output is interleaved duplicated stereo (documents the defect: '+res.rawDup.dup+'/'+res.rawDup.pairs+' pairs)');
  for(const k of Object.keys(res.cases)){const c=res.cases[k];check(c.frames*2===res.rawLen||k!=='hi'||Math.abs(c.frames*2-res.rawLen)<2,k+': mono frames '+c.frames+' = half of raw '+(k==='hi'?res.rawLen:'n/a'));check(c.rate===22050,k+': rate 22050');check(c.adjacentDuplicates.dup<c.adjacentDuplicates.pairs*0.5,k+': samples are no longer duplicated pairs');check(c.nonzero>0&&c.peak>0.1,k+': non-silent');check(c.seconds>0.5&&c.seconds<15,k+': plausible duration '+c.seconds+' s');}
  check(res.cases.hi.seconds*2<=res.rawLen/22050+0.01,'duration is half of what the old path would have played');
  check(res.bufferRate===22050&&Math.abs(res.bufferSeconds-res.bufferFrames/22050)<0.01,'AudioBuffer rate and frame count agree');
  check(JSON.stringify(res.toMono.stereo)==='[1,2,3]'&&JSON.stringify(res.toMono.mono)==='[1,2,3,4]'&&res.toMono.odd===3,'toMono keeps real mono and odd-length data untouched');
 }catch(e){console.log('ERROR',e.message);failed=true;}
 await browser.close();srv.close();process.exit(failed?1:0);});
