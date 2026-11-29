-- Minute dispatch, due rows only. Generic notification, no customer data.
select cron.schedule('bolkhata-owner-push','* * * * *',$job$
select net.http_post(url:='https://YOUR-PROJECT-REF.supabase.co/functions/v1/owner-push',headers:=jsonb_build_object('Content-Type','application/json','x-owner-cron',(select cron_token from public.push_runtime where id=1)),body:='{"action":"dispatch"}'::jsonb,timeout_milliseconds:=10000);
$job$);
