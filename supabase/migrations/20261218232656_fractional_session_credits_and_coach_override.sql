begin;

alter table public.session_credit_revisions
 alter column available type numeric(10,2) using available::numeric(10,2),
 alter column reserved type numeric(10,2) using reserved::numeric(10,2);
alter table public.session_credit_revisions
 add constraint session_credit_revisions_half_credit_check
 check (
  (available is null or (available >= 0 and available <= 10000 and mod(available * 2, 1) = 0))
  and (reserved is null or (reserved >= 0 and reserved <= 10000 and mod(reserved * 2, 1) = 0))
 );

alter table public.session_credit_activity
 alter column credits type numeric(10,2) using credits::numeric(10,2);
alter table public.session_credit_activity
 add constraint session_credit_activity_half_credit_check
 check (credits >= 0 and credits <= 100 and mod(credits * 2, 1) = 0);

alter table private.msa_square_credit_accounts
 alter column anchor_available type numeric(10,2) using anchor_available::numeric(10,2),
 alter column anchor_reserved type numeric(10,2) using anchor_reserved::numeric(10,2);
alter table private.msa_square_credit_accounts
 add constraint msa_square_credit_accounts_half_credit_check
 check (
  (anchor_available is null or (anchor_available >= 0 and anchor_available <= 10000 and mod(anchor_available * 2, 1) = 0))
  and (anchor_reserved is null or (anchor_reserved >= 0 and anchor_reserved <= 10000 and mod(anchor_reserved * 2, 1) = 0))
 );

drop function public.record_session_credit_balance(uuid,integer,text,integer,integer,text,text);
create function public.record_session_credit_balance(
 p_skater_id uuid,
 p_expected_version integer,
 p_status text,
 p_available numeric,
 p_reserved numeric,
 p_parent_note text,
 p_reason text
)
returns jsonb language plpgsql security invoker set search_path='' as $function$
declare current_version integer; revision_id uuid;
begin
 if not private.is_portal_head_coach() then raise exception 'Only the head coach can change credits' using errcode='42501'; end if;
 if p_reason is null or length(btrim(p_reason)) not between 3 and 5000 then raise exception 'Add a reason for this credit update'; end if;
 if p_parent_note is null or length(p_parent_note)>1500 then raise exception 'Family note is too long'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_skater_id::text,0));
 select coalesce(max(version),0) into current_version from public.session_credit_revisions where skater_id=p_skater_id;
 if p_expected_version is distinct from current_version then raise exception 'Credits changed in another window. Reload before saving.' using errcode='40001'; end if;
 insert into public.session_credit_revisions(skater_id,version,status,available,reserved,parent_note,recorded_by)
 values(p_skater_id,current_version+1,p_status,p_available,p_reserved,p_parent_note,auth.uid()) returning id into revision_id;
 insert into public.session_credit_reconciliation(revision_id,reason) values(revision_id,btrim(p_reason));
 return jsonb_build_object('id',revision_id,'version',current_version+1);
end;
$function$;
revoke all on function public.record_session_credit_balance(uuid,integer,text,numeric,numeric,text,text) from public,anon;
grant execute on function public.record_session_credit_balance(uuid,integer,text,numeric,numeric,text,text) to authenticated;

create or replace function private.msa_square_ledger(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a private.msa_square_credit_accounts; r public.session_credit_revisions; new_id uuid; g jsonb; b jsonb;
 av numeric(10,2); rs numeric(10,2);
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
  av:=(p_payload->>'available')::numeric(10,2);rs:=(p_payload->>'reserved')::numeric(10,2);
  if av not between 0 and 10000 or rs not between 0 and 10000 or av is null or rs is null or mod(av*2,1)<>0 or mod(rs*2,1)<>0 then raise exception 'Unsafe credit balance';end if;
  for g in select value from jsonb_array_elements(coalesce(p_payload->'grants','[]')) loop
   insert into private.msa_square_credit_grants(order_id,skater_id,credits,source_ref)
   values(g->>'order_id',a.skater_id,(g->>'credits')::integer,g->>'source_ref') on conflict(order_id) do nothing;
  end loop;
  if r.available<>av or r.reserved<>rs then
   insert into public.session_credit_revisions(skater_id,version,status,available,reserved,parent_note,recorded_by)
   values(a.skater_id,r.version+1,'verified',av,rs,'Square credit update. Canceled sessions do not use credits. Existing recurring reservations are preserved because Square does not expose recurring appointments.',null) returning id into new_id;
   insert into public.session_credit_reconciliation(revision_id,reason,source_refs)
   values(new_id,'Automatic Square reconciliation. Opening balance preserved; purchases counted once per order; supported appointments use credits in 30-minute increments.',coalesce(p_payload->'sources','[]'));
   update private.msa_square_credit_accounts set expected_version=r.version+1 where skater_id=a.skater_id;
  end if;
  insert into public.session_credit_sync_status values(a.skater_id,now(),case when a.warning<>'' then 'partial' else 'active' end,
    case when a.warning<>'' then a.warning else 'Square purchases and supported one-time appointments refresh once daily. Recurring appointments are not available from Square.' end)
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

create or replace function private.msa_square_activity(p_skater_id uuid,p_rows jsonb,p_canceled jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; affected integer; credit_count numeric(10,2);
begin
 if not exists(select 1 from private.msa_square_credit_accounts where skater_id=p_skater_id) then raise exception 'Unknown account';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  credit_count:=(item->>'credits')::numeric(10,2);
  if credit_count is null or credit_count not between 0 and 100 or mod(credit_count*2,1)<>0 then raise exception 'Unsafe activity credit count';end if;
  insert into public.session_credit_activity(skater_id,booking_id,session_date,starts_at,state,credits,source,description)
  values(p_skater_id,item->>'booking_id',(item->>'session_date')::date,(item->>'starts_at')::timestamptz,item->>'state',credit_count,'square','1:1 session')
  on conflict(skater_id,booking_id) do update set session_date=excluded.session_date,starts_at=excluded.starts_at,state=excluded.state,credits=excluded.credits,source='square',verified_at=now();
 end loop;
 update public.session_credit_activity set state='canceled',credits=0,verified_at=now()
 where skater_id=p_skater_id and booking_id in(select jsonb_array_elements_text(p_canceled));
 get diagnostics affected=row_count;
 return jsonb_build_object('saved',true,'canceled',affected);
end;$$;
revoke all on function private.msa_square_activity(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.msa_square_activity(uuid,jsonb,jsonb) to service_role;

create table private.msa_square_booking_coach_overrides (
 booking_id text primary key,
 skater_id uuid not null references public.skaters(id) on delete cascade,
 confirmed_coach text not null references private.msa_square_coach_directory(display_name),
 reason text not null check(length(btrim(reason)) between 3 and 500),
 updated_at timestamptz not null default now()
);
alter table private.msa_square_booking_coach_overrides enable row level security;
revoke all on private.msa_square_booking_coach_overrides from public,anon,authenticated;
grant select on private.msa_square_booking_coach_overrides to service_role;
insert into private.msa_square_booking_coach_overrides(booking_id,skater_id,confirmed_coach,reason)
values('8j5y7bgij0mdpq','e689032a-b1c6-4951-91f1-db6a420a2139','Andrew','Head coach confirmed Andrew will lead this session.');

create or replace function public.msa_square_server_next_lessons(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb; total integer; saved integer:=0; coach text;
begin
 if p_action='config' then
  return jsonb_build_object(
   'families',coalesce((select jsonb_agg(jsonb_build_object('skater_id',a.skater_id,'customer_id',a.customer_id,'name',s.name)) from private.msa_square_credit_accounts a join public.skaters s on s.id=a.skater_id),'[]'::jsonb),
   'coaches',coalesce((select jsonb_agg(to_jsonb(c)) from private.msa_square_coach_directory c),'[]'::jsonb));
 elsif p_action='commit' then
  if jsonb_typeof(p_payload->'rows') is distinct from 'array' then raise exception 'Incomplete next lesson snapshot';end if;
  select count(*) into total from private.msa_square_credit_accounts;
  if jsonb_array_length(p_payload->'rows')<>total or (select count(distinct value->>'skater_id') from jsonb_array_elements(p_payload->'rows'))<>total then raise exception 'Incomplete family snapshot';end if;
  for item in select value from jsonb_array_elements(p_payload->'rows') loop
   if not exists(select 1 from private.msa_square_credit_accounts a where a.skater_id=(item->>'skater_id')::uuid and a.customer_id=item->>'customer_id') then raise exception 'Unknown family mapping';end if;
   if item->>'confirmed_next_at' is not null and ((item->>'confirmed_next_at')::timestamptz<=now() or nullif(item->>'confirmed_booking_id','') is null) then raise exception 'Invalid next lesson';end if;
   select o.confirmed_coach into coach from private.msa_square_booking_coach_overrides o
   where o.booking_id=item->>'confirmed_booking_id' and o.skater_id=(item->>'skater_id')::uuid;
   coach:=coalesce(coach,item->>'confirmed_coach','');
   insert into public.skater_square_next_lessons(skater_id,confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at)
   values((item->>'skater_id')::uuid,(item->>'confirmed_next_at')::timestamptz,item->>'confirmed_booking_id',coach,coalesce(item->>'confirmed_location',''),now())
   on conflict(skater_id) do update set confirmed_next_at=excluded.confirmed_next_at,confirmed_booking_id=excluded.confirmed_booking_id,confirmed_coach=excluded.confirmed_coach,confirmed_location=excluded.confirmed_location,confirmed_reviewed_at=excluded.confirmed_reviewed_at;
   update public.skater_next_sessions set confirmed_next_at=(item->>'confirmed_next_at')::timestamptz,confirmed_booking_id=item->>'confirmed_booking_id',confirmed_coach=coach,confirmed_location=coalesce(item->>'confirmed_location',''),confirmed_reviewed_at=now() where skater_id=(item->>'skater_id')::uuid;
   saved:=saved+1;
  end loop;
  return jsonb_build_object('saved',saved);
 else raise exception 'Unsupported next lesson action';end if;
end;$$;
revoke all on function public.msa_square_server_next_lessons(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_next_lessons(text,jsonb) to service_role;

notify pgrst,'reload schema';
commit;