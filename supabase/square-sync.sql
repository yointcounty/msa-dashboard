create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create table if not exists private.msa_square_sync_runs (
 id uuid primary key default gen_random_uuid(), started_at timestamptz not null default now(),
 finished_at timestamptz, status text not null default 'running', summary jsonb not null default '{}'::jsonb,
 snapshot jsonb not null default '{}'::jsonb
);
alter table private.msa_square_sync_runs enable row level security;
revoke all on private.msa_square_sync_runs from public, anon, authenticated;
do $$ begin
 if not exists(select 1 from vault.secrets where name='msa_square_sync_job_key') then
   perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'msa_square_sync_job_key');
 end if;
end $$;
create or replace function private.msa_square_job(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; run_id uuid;
begin
 if p_action='key' then
   select decrypted_secret into k from vault.decrypted_secrets where name='msa_square_sync_job_key';
   return jsonb_build_object('key',k);
 elsif p_action='begin' then
   perform pg_catalog.pg_advisory_xact_lock(18972,1);
   if exists(select 1 from private.msa_square_sync_runs where status='running' and started_at>now()-interval '5 minutes') then return null; end if;
   insert into private.msa_square_sync_runs default values returning id into run_id;
   return jsonb_build_object('id',run_id);
 elsif p_action='finish' then
   update private.msa_square_sync_runs set status=p_payload->>'status',finished_at=now(),
    summary=coalesce(p_payload->'summary','{}'),snapshot=coalesce(p_payload->'snapshot','{}') where id=(p_payload->>'id')::uuid;
   if p_payload->>'status'='failed' then
    update public.session_credit_sync_status set state='error',message='Square could not be checked. Your last saved balance is preserved; please contact your coach before relying on it.';
   end if;
   return jsonb_build_object('saved',found);
 else raise exception 'Unsupported job action'; end if;
end; $$;
revoke all on function private.msa_square_job(text,jsonb) from public, anon, authenticated;
grant execute on function private.msa_square_job(text,jsonb) to service_role;
create or replace function public.msa_square_server_job(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select private.msa_square_job(p_action,p_payload); $$;
revoke all on function public.msa_square_server_job(text,jsonb) from public, anon, authenticated;
grant execute on function public.msa_square_server_job(text,jsonb) to service_role;

