'use strict';
// Runs the real-worker check (qa/espeak-real-check.cjs) when the vendored eSpeak assets and Playwright Chromium are available.
// Without them it is skipped with an explicit reason; it never passes silently without having exercised the real worker.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),cp=require('child_process');
const asset=path.join(__dirname,'..','public','vendor','espeak','espeakng.worker.js');
let pw=true;try{require.resolve('playwright');}catch(e){pw=false;}
const reason=!fs.existsSync(asset)?'vendor/espeak assets not fetched (scripts/fetch-browser-assets.sh)':!pw?'playwright is not installed':null;
test('real eSpeak worker: mono frames, 22050 Hz, no duplicated stereo, non-silent Hindi and English audio',{skip:reason||false,timeout:240000},()=>{
 const r=cp.spawnSync(process.execPath,[path.join(__dirname,'espeak-real-check.cjs')],{encoding:'utf8',timeout:230000});
 a.equal(r.status,0,r.stdout+r.stderr);a.match(r.stdout,/PASS vendored worker output is interleaved duplicated stereo/);a.doesNotMatch(r.stdout,/FAIL/);});
