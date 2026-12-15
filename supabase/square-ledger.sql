create table private.msa_square_credit_accounts (
 skater_id uuid primary key references public.skaters(id) on delete cascade,
 customer_id text not null unique, anchor_at timestamptz not null default now(),
 anchor_available integer, anchor_reserved integer, expected_version integer not null,
 baseline_bookings jsonb not null default '[]', enabled boolean not null default true,
 warning text not null default '', valid_until date
);
create table private.msa_square_baseline_orders (order_id text primary key);
create table private.msa_square_credit_grants (
 order_id text primary key,skater_id uuid not null references public.skaters(id) on delete cascade,
 credits integer not null check(credits between 1 and 10000),source_ref text not null, created_at timestamptz not null default now()
);
create table private.msa_square_booking_sources (
 booking_id text primary key, customer_id text not null, payload jsonb not null,
 updated_at timestamptz not null default now()
);
create table public.session_credit_sync_status (
 skater_id uuid primary key references public.skaters(id) on delete cascade,
 checked_at timestamptz not null default now(),state text not null,message text not null
);
create table public.session_credit_sync_reviews (
 source_key text primary key, skater_id uuid references public.skaters(id) on delete cascade,
 reason text not null, last_seen_at timestamptz not null default now()
);
alter table private.msa_square_credit_accounts enable row level security;
alter table private.msa_square_baseline_orders enable row level security;
alter table private.msa_square_credit_grants enable row level security;
alter table private.msa_square_booking_sources enable row level security;
alter table public.session_credit_sync_status enable row level security;
alter table public.session_credit_sync_reviews enable row level security;
revoke all on private.msa_square_credit_accounts,private.msa_square_baseline_orders,private.msa_square_credit_grants,private.msa_square_booking_sources from public,anon,authenticated;
revoke all on public.session_credit_sync_status,public.session_credit_sync_reviews from public,anon,authenticated;
grant select on public.session_credit_sync_status,public.session_credit_sync_reviews to authenticated;
create policy credit_sync_status_read on public.session_credit_sync_status for select to authenticated using (
 exists(select 1 from public.session_credit_revisions r where r.skater_id=session_credit_sync_status.skater_id)
);
create policy credit_sync_reviews_head_only on public.session_credit_sync_reviews for select to authenticated using (private.is_portal_head_coach());

create or replace function private.msa_square_ledger(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a private.msa_square_credit_accounts; r public.session_credit_revisions; new_id uuid; g jsonb; b jsonb;
 av integer; rs integer;
begin
 if p_action='config' then
  return jsonb_build_object(
   'accounts',coalesce((select jsonb_agg(to_jsonb(c)) from private.msa_square_credit_accounts c),'[]'),
   'baseline_orders',coalesce((select jsonb_agg(order_id) from private.msa_square_baseline_orders),'[]'),
   'grants',coalesce((select jsonb_agg(to_jsonb(c)) from private.msa_square_credit_grants c),'[]'),
   'bookings',coalesce((select jsonb_agg(payload) from private.msa_square_booking_sources),'[]'));
 elsif p_action='commit' then
  select * into a from private.msa_square_credit_accounts where skater_id=(p_payload->>'skater_id')::uuid for update;
  if not found then raise exception 'Unknown Square account mapping'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a.skater_id::text,0));
  select * into r from public.session_credit_revisions where skater_id=a.skater_id order by version desc limit 1;
  if not a.enabled or r.status<>'verified' then
   insert into public.session_credit_sync_status values(a.skater_id,now(),'needs_review','Square is connected. A confirmed opening balance is required; the current balance has not been changed.')
   on conflict(skater_id) do update set checked_at=excluded.checked_at,state=excluded.state,message=excluded.message;
   return jsonb_build_object('status','needs_review');
  end if;
  if r.version<>a.expected_version then
   insert into public.session_credit_sync_status values(a.skater_id,now(),'paused','A coach changed this balance. Automatic adjustments are paused to preserve that correction.')
   on conflict(skater_id) do update set checked_at=excluded.checked_at,state=excluded.state,message=excluded.message;
   return jsonb_build_object('status','paused');
  end if;
  if (p_payload->>'expected_version')::integer is distinct from a.expected_version then raise exception 'Stale sync version' using errcode='40001';end if;
  av:=(p_payload->>'available')::integer;rs:=(p_payload->>'reserved')::integer;
  if av not between 0 and 10000 or rs not between 0 and 10000 or av is null or rs is null then raise exception 'Unsafe credit balance';end if;
  for g in select value from jsonb_array_elements(coalesce(p_payload->'grants','[]')) loop
   insert into private.msa_square_credit_grants(order_id,skater_id,credits,source_ref)
   values(g->>'order_id',a.skater_id,(g->>'credits')::integer,g->>'source_ref') on conflict(order_id) do nothing;
  end loop;
  if r.available<>av or r.reserved<>rs then
   insert into public.session_credit_revisions(skater_id,version,status,available,reserved,parent_note,recorded_by)
   values(a.skater_id,r.version+1,'verified',av,rs,'Square credit update. Canceled sessions do not use credits. Existing recurring reservations are preserved because Square does not expose recurring appointments.',null) returning id into new_id;
   insert into public.session_credit_reconciliation(revision_id,reason,source_refs)
   values(new_id,'Automatic Square reconciliation. Opening balance preserved; purchases counted once per order; only supported non-canceled appointments counted.',coalesce(p_payload->'sources','[]'));
   update private.msa_square_credit_accounts set expected_version=r.version+1 where skater_id=a.skater_id;
  end if;
  insert into public.session_credit_sync_status values(a.skater_id,now(),case when a.warning<>'' then 'partial' else 'active' end,
    case when a.warning<>'' then a.warning else 'Square purchases and supported one-time appointments refresh every 15 minutes. Recurring appointments are not available from Square.' end)
  on conflict(skater_id) do update set checked_at=excluded.checked_at,state=excluded.state,message=excluded.message;
  return jsonb_build_object('status','synced','changed',new_id is not null);
 elsif p_action='sources' then
  for b in select value from jsonb_array_elements(coalesce(p_payload->'bookings','[]')) loop
   insert into private.msa_square_booking_sources(booking_id,customer_id,payload) values(b->>'id',b->>'customer_id',b)
   on conflict(booking_id) do update set payload=excluded.payload,updated_at=now()
   where coalesce((excluded.payload->>'version')::bigint,0)>=coalesce((msa_square_booking_sources.payload->>'version')::bigint,0);
  end loop;
  return jsonb_build_object('saved',true);
 elsif p_action='review' then
  insert into public.session_credit_sync_reviews(source_key,skater_id,reason) values(p_payload->>'key',(p_payload->>'skater_id')::uuid,left(p_payload->>'reason',1000))
  on conflict(source_key) do update set reason=excluded.reason,last_seen_at=now();
  return jsonb_build_object('saved',true);
 else raise exception 'Unsupported ledger action';end if;
end; $$;
revoke all on function private.msa_square_ledger(text,jsonb) from public,anon,authenticated;
grant execute on function private.msa_square_ledger(text,jsonb) to service_role;
create or replace function public.msa_square_server_ledger(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.msa_square_ledger(p_action,p_payload);$$;
revoke all on function public.msa_square_server_ledger(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_ledger(text,jsonb) to service_role;

