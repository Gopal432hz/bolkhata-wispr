import {createClient} from 'npm:@supabase/supabase-js@2.119.2';
import webpush from 'npm:web-push@3.6.7';
const url=Deno.env.get('SUPABASE_URL')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const db=createClient(url,service,{auth:{persistSession:false}});
const origin='https://YOUR-APP-ORIGIN.example';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
function reply(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json'}});}
function permittedEndpoint(s:any){try{const u=new URL(s.endpoint);return u.protocol==='https:'&&['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].some(h=>u.hostname===h||u.hostname.endsWith('.'+h))&&typeof s.keys?.p256dh==='string'&&typeof s.keys?.auth==='string'&&JSON.stringify(s).length<10000;}catch{return false;}}
Deno.serve(async(req)=>{if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply({error:'POST only'},405);try{
const input=await req.json();if(JSON.stringify(input).length>16000)return reply({error:'Request too large'},413);
let id='';if(input.action!=='dispatch'){const auth=req.headers.get('authorization')||'',u=await createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}}).auth.getUser();if(u.error||!u.data.user)return reply({error:'Sign in first'},401);id=u.data.user.id;}
const runtime=await db.from('push_runtime').select('cron_token,vapid').eq('id',1).single();if(runtime.error)throw runtime.error;
if(input.action==='dispatch'&&req.headers.get('x-owner-cron')!==runtime.data.cron_token)return reply({error:'Unauthorized'},401);
let vapid=runtime.data.vapid;if(!vapid){const candidate=webpush.generateVAPIDKeys();await db.from('push_runtime').update({vapid:candidate}).eq('id',1).is('vapid',null);const r=await db.from('push_runtime').select('vapid').eq('id',1).single();if(r.error)throw r.error;vapid=r.data.vapid;}
if(input.action==='dispatch'){
 if(req.headers.get('x-owner-cron')!==runtime.data.cron_token)return reply({error:'Unauthorized'},401);
 const now=new Date().toISOString(),rows=await db.from('owner_push').select('*').lte('due_at',now).or('lease_until.is.null,lease_until.lt.'+now).lt('failures',5).limit(50);if(rows.error)throw rows.error;let sent=0;
 webpush.setVapidDetails('https://YOUR-APP-ORIGIN.example',vapid.publicKey,vapid.privateKey);
 for(const r of rows.data){if(r.delivered_for===r.due_at)continue;const lease=new Date(Date.now()+120000).toISOString(),claim=await db.from('owner_push').update({lease_until:lease}).eq('owner_id',r.owner_id).eq('due_at',r.due_at).or('lease_until.is.null,lease_until.lt.'+now).select('owner_id');if(!claim.data?.length)continue;
 try{await webpush.sendNotification(r.subscription,JSON.stringify({title:'BolKhata owner reminder',body:'Your reviewed shop reminder is due. Open BolKhata to review and hear your summary.',tag:'bolkhata-'+r.due_at,url:origin}),{TTL:3600});await db.from('owner_push').update({delivered_for:r.due_at,lease_until:null,failures:0}).eq('owner_id',r.owner_id).eq('due_at',r.due_at);sent++;}catch(e){if([404,410].includes(e.statusCode))await db.from('owner_push').delete().eq('owner_id',r.owner_id).eq('due_at',r.due_at);else await db.from('owner_push').update({lease_until:new Date(Date.now()+3600000).toISOString(),failures:r.failures+1}).eq('owner_id',r.owner_id).eq('due_at',r.due_at);}}
 return reply({sent});}
if(input.action==='key')return reply({publicKey:vapid.publicKey});
if(input.action==='disable'){const r=await db.from('owner_push').delete().eq('owner_id',id);if(r.error)throw r.error;return reply({disabled:true});}
if(input.action==='subscribe'){const date=new Date(input.dueAt);if(!permittedEndpoint(input.subscription)||!Number.isFinite(date.getTime())||date.getTime()<Date.now()+30000||date.getTime()>Date.now()+366*86400000)return reply({error:'Invalid subscription or future reminder time'},400);const r=await db.from('owner_push').upsert({owner_id:id,subscription:input.subscription,due_at:date.toISOString(),delivered_for:null,lease_until:null,failures:0});if(r.error)throw r.error;return reply({scheduled:date.toISOString()});}
return reply({error:'Unknown action'},400);
}catch(e){console.error('owner-push request failed',e.code||e.name);return reply({error:'Push setup unavailable. Nothing confirmed scheduled.'},500);}});
