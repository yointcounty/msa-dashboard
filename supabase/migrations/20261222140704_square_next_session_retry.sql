-- One-minute retry wake-up; unchanged schedules are read from Square at most every five minutes.
-- Notifications trigger immediately. Credits keep their separate daily schedule.
grant select on private.msa_square_booking_events,private.msa_square_next_runs to service_role;
create function public.msa_square_next_due() returns boolean language sql stable security invoker set search_path='' as $$
 with last_success as (select max(started_at) as started from private.msa_square_next_runs where status='success')
 select coalesce(started<now()-interval '5 minutes',true) or exists(select 1 from private.msa_square_booking_events where received_at>started) from last_success;
$$;
revoke all on function public.msa_square_next_due() from public,anon,authenticated;
grant execute on function public.msa_square_next_due() to service_role;
select cron.schedule('msa-square-next-session-retry','* * * * *',$command$
 select net.http_post(
  url:='https://epanlocaznmaydpnzomr.supabase.co/functions/v1/msa-square-next-sync',
  headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='msa_square_sync_job_key'),'Content-Type','application/json'),
  body:='{"retry":true}'::jsonb,timeout_milliseconds:=120000
 );
$command$);
notify pgrst,'reload schema';
