'use strict';
// Local account service. No external identity provider, email or hosting is contacted.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const sessions=new Map(),attempts=new Map();
const dir=process.env.BOLKHATA_DATA_DIR||path.join(__dirname,'data');
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
function readBody(req){return new Promise((resolve,reject)=>{let chunks=[],size=0;req.on('data',b=>{size+=b.length;if(size>2*1024*1024){reject(Error('Request too large'));chunks=[];}else chunks.push(b);});req.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString()));}catch(e){reject(Error('Invalid JSON'));}});});}
function file(name){return path.join(dir,crypto.createHash('sha256').update(name).digest('hex')+'.json');}
function load(name){try{return JSON.parse(fs.readFileSync(file(name),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function write(name,row){fs.mkdirSync(dir,{recursive:true,mode:0o700});const f=file(name),tmp=f+'.'+crypto.randomBytes(8).toString('hex');fs.writeFileSync(tmp,JSON.stringify(row),{mode:0o600});fs.renameSync(tmp,f);}
function auth(req){const m=(req.headers.cookie||'').match(/(?:^|;\s*)bk_session=([a-f0-9]{64})(?:;|$)/);if(!m)return null;const s=sessions.get(m[1]);if(!s||s.expires<Date.now()){sessions.delete(m[1]);return null;}return s.name;}
function cookie(req,res,name){for(const [k,v] of sessions){if(v.expires<Date.now())sessions.delete(k);}const token=crypto.randomBytes(32).toString('hex');sessions.set(token,{name,expires:Date.now()+24*3600*1000});res.setHeader('Set-Cookie','bk_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400'+(req.socket.encrypted?'; Secure':''));}
function safeTree(v,depth){if(depth>30)return false;if(v&&typeof v==='object'){if(Object.keys(v).some(k=>['__proto__','constructor','prototype'].includes(k)))return false;return Object.keys(v).every(k=>safeTree(v[k],depth+1));}return typeof v!=='number'||Number.isFinite(v);}
function validSnapshot(s){if(!s||typeof s!=='object'||Array.isArray(s))return false;const allowed=['bolkhata-ledger-v1','bolkhata-stock-v1','bolkhata-reminders-v1','bolkhata-payment-reminders-v1'];if(Object.keys(s).some(k=>!allowed.includes(k)))return false;for(const k of Object.keys(s)){if(typeof s[k]!=='string')return false;try{const v=JSON.parse(s[k]);if(!safeTree(v,0))return false;if(k==='bolkhata-ledger-v1'&&(!v.customers||!Array.isArray(v.history)||!Number.isSafeInteger(v.seq)))return false;if(k==='bolkhata-stock-v1'&&(!Array.isArray(v.items)||!Array.isArray(v.requests)||!Number.isSafeInteger(v.nextId)))return false;if(k==='bolkhata-reminders-v1'&&!Array.isArray(v))return false;if(k==='bolkhata-payment-reminders-v1'&&(!v||v.schema!==1||!Number.isSafeInteger(v.nextN)||!Array.isArray(v.reminders)||v.reminders.some(r=>!r||typeof r.id!=='string'||typeof r.customer!=='string'||!Array.isArray(r.events)||!r.events.length||r.events.some(e=>!e||!Number.isSafeInteger(e.n)||!Number.isSafeInteger(e.ledgerSeq)||!Number.isSafeInteger(e.plannedPaise)||e.plannedPaise<1||typeof e.active!=='boolean'))))return false;}catch(e){return false;}}return true;}
async function handle(req,res){if(!req.url.startsWith('/api/account/')&&req.url!=='/api/sync')return false;
const origin=req.headers.origin;if(origin&&origin!=='http://'+req.headers.host&&origin!=='https://'+req.headers.host){json(res,403,{error:'Origin rejected'});return true;}
try{
if(req.url==='/api/account/session'&&req.method==='GET'){json(res,200,{account:auth(req)});return true;}
if(req.url==='/api/account/logout'&&req.method==='POST'){const m=(req.headers.cookie||'').match(/bk_session=([a-f0-9]{64})/);if(m)sessions.delete(m[1]);res.setHeader('Set-Cookie','bk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');json(res,200,{ok:true});return true;}
if(['/api/account/create','/api/account/login'].includes(req.url)&&req.method==='POST'){
for(const [k,v] of attempts){if(v.until<Date.now())attempts.delete(k);}
const key=req.socket.remoteAddress,prev=attempts.get(key)||{n:0,until:Date.now()+60000};if(prev.until<Date.now()){prev.n=0;prev.until=Date.now()+60000;}prev.n++;attempts.set(key,prev);if(prev.n>10){json(res,429,{error:'Too many attempts. Wait one minute.'});return true;}
const b=await readBody(req),name=String(b.name||'').trim().toLowerCase();if(!/^[a-z0-9_-]{3,60}$/.test(name)||typeof b.password!=='string'||b.password.length<12||b.password.length>200){json(res,400,{error:'Use a 3-60 character account name (letters, digits, underscore, hyphen) and a password of 12-200 characters.'});return true;}
let row=load(name);
if(req.url.endsWith('/create')){if(row){json(res,409,{error:'That account name already exists.'});return true;}const salt=crypto.randomBytes(32).toString('hex'),hash=crypto.scryptSync(b.password,salt,64).toString('hex');row={name,salt,hash,revision:0,snapshot:{},updatedAt:null};write(name,row);}
else{const salt=row?row.salt:'invalid-account-salt',hash=crypto.scryptSync(b.password,salt,64);if(!row||!crypto.timingSafeEqual(Buffer.from(row.hash,'hex'),hash)){json(res,401,{error:'Account name or password incorrect.'});return true;}}
cookie(req,res,name);json(res,200,{account:name,revision:row.revision});return true;}
if(req.url==='/api/sync'){
const name=auth(req);if(!name){json(res,401,{error:'Sign in first.'});return true;}let row=load(name);
if(req.method==='GET'){json(res,200,{revision:row.revision,snapshot:row.snapshot,updatedAt:row.updatedAt});return true;}
if(req.method==='PUT'){const b=await readBody(req);if(!Number.isSafeInteger(b.revision)||!validSnapshot(b.snapshot)){json(res,400,{error:'Invalid account snapshot.'});return true;}row=load(name);if(b.revision!==row.revision){json(res,409,{error:'Account changed on another device. Download and review the current account copy first.',revision:row.revision});return true;}row.snapshot=b.snapshot;row.revision++;row.updatedAt=new Date().toISOString();write(name,row);json(res,200,{revision:row.revision,updatedAt:row.updatedAt});return true;}}
json(res,405,{error:'Method not allowed'});return true;
}catch(e){json(res,500,{error:'Account storage request failed. Nothing should be assumed saved.'});return true;}}
module.exports={handle,validSnapshot,authenticate:auth};
