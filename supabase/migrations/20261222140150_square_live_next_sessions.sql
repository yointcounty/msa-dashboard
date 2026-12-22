-- Session display only: no payments, credit ledger writes, or Square write scopes.
create table private.msa_square_booking_events (
 event_id text primary key, booking_id text not null, payload jsonb not null,
 event_at timestamptz not null, received_at timestamptz not null default now()
);
create index on private.msa_square_booking_events(booking_id,event_at desc);
create table private.msa_square_next_runs (
 id uuid primary key default gen_random_uuid(),started_at timestamptz not null default now(),
 finished_at timestamptz,status text not null default 'running',summary jsonb not null default '{}'
);
alter table private.msa_square_booking_events enable row level security;
alter table private.msa_square_next_runs enable row level security;
revoke all on private.msa_square_booking_events,private.msa_square_next_runs from public,anon,authenticated;

create function private.save_square_booking_signature(p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare secret_id uuid;
begin
 if not private.is_portal_head_coach() then raise exception 'Head coach only' using errcode='42501'; end if;
 if length(p_key)<16 or length(p_key)>512 or p_key ~ '[[:space:]]' then raise exception 'Invalid signature key';end if;
 select id into secret_id from vault.secrets where name='msa_square_booking_signature';
 if secret_id is null then perform vault.create_secret(p_key,'msa_square_booking_signature','Square booking webhook verification only');
 else perform vault.update_secret(secret_id,p_key);end if;
 return true;
end;$$;
revoke all on function private.save_square_booking_signature(text) from public,anon,authenticated;
grant execute on function private.save_square_booking_signature(text) to authenticated;
create function public.save_square_booking_signature(p_key text) returns boolean language sql security invoker set search_path='' as $$select private.save_square_booking_signature(p_key);$$;
revoke all on function public.save_square_booking_signature(text) from public,anon,authenticated;
grant execute on function public.save_square_booking_signature(text) to authenticated;

create function private.msa_square_live(p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare run_id uuid; connection jsonb; secret text; booking jsonb;
begin
 if p_action='config' then
  select decrypted_secret::jsonb into connection from vault.decrypted_secrets where name='msa_square_oauth_connection_v1';
  select decrypted_secret into secret from vault.decrypted_secrets where name='msa_square_booking_signature';
  return jsonb_build_object('merchant_id',connection->>'merchant_id','signature_key',secret);
 elsif p_action='events' then
  return jsonb_build_object('bookings',coalesce((select jsonb_agg(payload) from (select distinct on (booking_id) payload from private.msa_square_booking_events where received_at>now()-interval '120 days' order by booking_id,coalesce((payload->>'version')::bigint,0) desc,event_at desc) b),'[]'::jsonb));
 elsif p_action='receive' then
  booking:=p_payload->'data'->'object'->'booking';
  select decrypted_secret::jsonb into connection from vault.decrypted_secrets where name='msa_square_oauth_connection_v1';
  if p_payload->>'merchant_id' is distinct from connection->>'merchant_id' then return jsonb_build_object('ignored',true);end if;
  if p_payload->>'type' not in ('booking.created','booking.updated') or nullif(p_payload->>'event_id','') is null or nullif(booking->>'id','') is null or booking->>'version' !~ '^\d+$' or nullif(booking->>'customer_id','') is null or nullif(booking->>'status','') is null or nullif(booking->>'start_at','') is null then return jsonb_build_object('ignored',true);end if;
  insert into private.msa_square_booking_events(event_id,booking_id,payload,event_at) values(p_payload->>'event_id',booking->>'id',booking,(p_payload->>'created_at')::timestamptz) on conflict do nothing;
  return jsonb_build_object('accepted',true,'duplicate',not found);
 elsif p_action='begin' then
  perform pg_catalog.pg_advisory_xact_lock(18972,2);
  if exists(select 1 from private.msa_square_next_runs where status='running' and started_at>now()-interval '3 minutes') then return null;end if;
  insert into private.msa_square_next_runs default values returning id into run_id;
  return jsonb_build_object('id',run_id);
 elsif p_action='finish' then
  update private.msa_square_next_runs set status=p_payload->>'status',finished_at=now(),summary=coalesce(p_payload->'summary','{}') where id=(p_payload->>'id')::uuid;
  return jsonb_build_object('saved',found);
 else raise exception 'Unsupported live session action';end if;
end;$$;
revoke all on function private.msa_square_live(text,jsonb) from public,anon,authenticated;
grant execute on function private.msa_square_live(text,jsonb) to service_role;
create function public.msa_square_server_live(p_action text,p_payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.msa_square_live(p_action,p_payload);$$;
revoke all on function public.msa_square_server_live(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_live(text,jsonb) to service_role;

do $$begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='skater_square_next_lessons') then alter publication supabase_realtime add table public.skater_square_next_lessons;end if;
end;$$;
notify pgrst,'reload schema';
