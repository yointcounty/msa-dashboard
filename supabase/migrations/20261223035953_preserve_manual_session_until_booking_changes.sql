-- Manual session retention is display-only; no credits, Square writes or charges.
create table private.msa_manual_session_overrides (
 skater_id uuid primary key references public.skaters(id) on delete cascade,
 source_booking_id text,source_start_at timestamptz,source_calendar_key text,
 manual_snapshot jsonb not null,expires_at timestamptz not null,
 active boolean not null default true,released_at timestamptz,release_reason text,
 updated_at timestamptz not null default now(),last_checked_at timestamptz
);
alter table private.msa_manual_session_overrides enable row level security;
revoke all on private.msa_manual_session_overrides from public,anon,authenticated;
grant select,update on private.msa_manual_session_overrides to service_role;

create function private.retain_head_coach_session() returns trigger language plpgsql security invoker set search_path='' as $$
declare previous private.msa_manual_session_overrides%rowtype;source_id text;source_at timestamptz;source_key text;until_at timestamptz;
begin
 select * into previous from private.msa_manual_session_overrides where skater_id=new.skater_id for update;
 if new.previous_snapshot->>'confirmed_booking_id' like 'manual:%' then
  source_id:=previous.source_booking_id;source_at:=previous.source_start_at;source_key:=previous.source_calendar_key;
 else
  source_id:=new.previous_snapshot->>'confirmed_booking_id';source_at:=(new.previous_snapshot->>'confirmed_next_at')::timestamptz;
  if source_id is not null then
   select b.payload->>'calendar_key' into source_key from private.msa_square_booking_sources b
   join private.msa_square_credit_accounts a on a.skater_id=new.skater_id and a.customer_id=b.customer_id where b.booking_id=source_id;
   if source_key is null then
    select b->>'calendar_key' into source_key from private.msa_square_next_calendar_cache c cross join lateral jsonb_array_elements(c.bookings) b
    join private.msa_square_credit_accounts a on a.skater_id=new.skater_id and a.customer_id=b->>'customer_id'
    where b->>'id'=source_id limit 1;
   end if;
  end if;
 end if;
 until_at:=coalesce((new.saved_snapshot->>'confirmed_next_at')::timestamptz,(new.previous_snapshot->>'confirmed_next_at')::timestamptz,previous.expires_at,source_at,now()+interval '1 day');
 insert into private.msa_manual_session_overrides(skater_id,source_booking_id,source_start_at,source_calendar_key,manual_snapshot,expires_at)
 values(new.skater_id,source_id,source_at,source_key,new.saved_snapshot,until_at)
 on conflict(skater_id) do update set source_booking_id=excluded.source_booking_id,source_start_at=excluded.source_start_at,source_calendar_key=excluded.source_calendar_key,manual_snapshot=excluded.manual_snapshot,expires_at=excluded.expires_at,active=true,released_at=null,release_reason=null,updated_at=now();
 return new;
end;$$;
revoke all on function private.retain_head_coach_session() from public,anon,authenticated;
create trigger retain_head_coach_session after insert on private.msa_manual_next_session_history for each row execute function private.retain_head_coach_session();

create function private.apply_manual_session_override(p_item jsonb,p_observed jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare manual private.msa_manual_session_overrides%rowtype;evidence jsonb;reason text;
begin
 select * into manual from private.msa_manual_session_overrides where skater_id=(p_item->>'skater_id')::uuid and active for update;
 if not found then return p_item;end if;
 if manual.expires_at<=clock_timestamp() then reason:='appointment_reached';
 elsif manual.source_booking_id is not null then
  select b into evidence from jsonb_array_elements(coalesce(p_observed,'[]')) b
  where b->>'customer_id'=p_item->>'customer_id' and (b->>'id'=manual.source_booking_id or (manual.source_calendar_key is not null and b->>'calendar_key'=manual.source_calendar_key))
  order by case when upper(coalesce(b->>'status','')) like 'CANCEL%' or b->>'status'='DECLINED' then 0 else 1 end limit 1;
  -- Older workers may not provide booking evidence. An exact-ID projected move
  -- is still positive evidence; a missing or different booking is NOT.
  if evidence is null and p_item->>'confirmed_booking_id'=manual.source_booking_id then evidence:=jsonb_build_object('status','ACCEPTED','start_at',p_item->>'confirmed_next_at');end if;
  if evidence is not null then
   if upper(coalesce(evidence->>'status','')) like 'CANCEL%' or evidence->>'status'='DECLINED' then reason:='square_canceled';
   elsif manual.source_start_at is not null and nullif(evidence->>'start_at','') is not null and (evidence->>'start_at')::timestamptz<>manual.source_start_at then reason:='square_rescheduled';end if;
  end if;
 end if;
 if reason is not null then
  update private.msa_manual_session_overrides set active=false,released_at=now(),release_reason=reason,last_checked_at=now() where skater_id=manual.skater_id;
  return p_item;
 end if;
 update private.msa_manual_session_overrides set last_checked_at=now() where skater_id=manual.skater_id;
 return p_item||manual.manual_snapshot;
end;$$;
revoke all on function private.apply_manual_session_override(jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.apply_manual_session_override(jsonb,jsonb) to service_role;

create or replace function public.msa_square_server_next_lessons(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb;total integer;saved integer:=0;coach text;reviewed timestamptz;
begin
 if p_action='config' then
  return jsonb_build_object(
   'families',coalesce((select jsonb_agg(jsonb_build_object('skater_id',a.skater_id,'customer_id',a.customer_id,'name',s.name)) from private.msa_square_credit_accounts a join public.skaters s on s.id=a.skater_id),'[]'::jsonb),
   'coaches',coalesce((select jsonb_agg(to_jsonb(c)) from private.msa_square_coach_directory c),'[]'::jsonb));
 elsif p_action='commit' then
  if jsonb_typeof(p_payload->'rows') is distinct from 'array' then raise exception 'Incomplete next lesson snapshot';end if;
  select count(*) into total from private.msa_square_credit_accounts;
  if jsonb_array_length(p_payload->'rows')<>total or (select count(distinct value->>'skater_id') from jsonb_array_elements(p_payload->'rows'))<>total then raise exception 'Incomplete family snapshot';end if;
  if p_payload ? 'observed_bookings' and jsonb_typeof(p_payload->'observed_bookings') is distinct from 'array' then raise exception 'Invalid booking observations';end if;
  for item in select value from jsonb_array_elements(p_payload->'rows') order by value->>'skater_id' loop
   if not exists(select 1 from private.msa_square_credit_accounts a where a.skater_id=(item->>'skater_id')::uuid and a.customer_id=item->>'customer_id') then raise exception 'Unknown family mapping';end if;
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(item->>'skater_id',4102));
   item:=private.apply_manual_session_override(item,p_payload->'observed_bookings');
   if item->>'confirmed_next_at' is not null and ((item->>'confirmed_next_at')::timestamptz<=now() or nullif(item->>'confirmed_booking_id','') is null) then raise exception 'Invalid next lesson';end if;
   select o.confirmed_coach into coach from private.msa_square_booking_coach_overrides o where o.booking_id=item->>'confirmed_booking_id' and o.skater_id=(item->>'skater_id')::uuid;
   coach:=coalesce(coach,item->>'confirmed_coach','');
   reviewed:=case when item->>'confirmed_booking_id' like 'manual:%' then (item->>'confirmed_reviewed_at')::timestamptz else now() end;
   insert into public.skater_square_next_lessons(skater_id,confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at)
   values((item->>'skater_id')::uuid,(item->>'confirmed_next_at')::timestamptz,item->>'confirmed_booking_id',coach,coalesce(item->>'confirmed_location',''),reviewed)
   on conflict(skater_id) do update set confirmed_next_at=excluded.confirmed_next_at,confirmed_booking_id=excluded.confirmed_booking_id,confirmed_coach=excluded.confirmed_coach,confirmed_location=excluded.confirmed_location,confirmed_reviewed_at=excluded.confirmed_reviewed_at;
   update public.skater_next_sessions set confirmed_next_at=(item->>'confirmed_next_at')::timestamptz,confirmed_booking_id=item->>'confirmed_booking_id',confirmed_coach=coach,confirmed_location=coalesce(item->>'confirmed_location',''),confirmed_reviewed_at=reviewed where skater_id=(item->>'skater_id')::uuid;
   saved:=saved+1;
  end loop;
  return jsonb_build_object('saved',saved);
 else raise exception 'Unsupported next lesson action';end if;
end;$$;
revoke all on function public.msa_square_server_next_lessons(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_next_lessons(text,jsonb) to service_role;
create or replace function private.head_coach_next_session(p_skater_id uuid,p_action text,p_date date default null,p_time time default null,p_coach text default '',p_location text default '',p_title text default 'MSA Member Session') returns jsonb
language plpgsql security definer set search_path='' as $$
declare starts timestamptz;before_value jsonb;after_value jsonb;booking text;location_value text;coach_value text;
begin
 if not private.is_portal_head_coach() then raise exception 'Head coach only' using errcode='42501';end if;
 if not exists(select 1 from public.skaters where id=p_skater_id) then raise exception 'Skater not found';end if;
 if p_action not in('save','clear') or p_action is null then raise exception 'Unsupported session action';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_skater_id::text,4102));
 select to_jsonb(n) into before_value from public.skater_square_next_lessons n where skater_id=p_skater_id for update;
 booking:='manual:'||gen_random_uuid()::text;
 if p_action='save' then
  if p_date is null or p_time is null then raise exception 'Choose the date and time';end if;
  starts:=(p_date+p_time) at time zone 'America/New_York';
  if starts<=now() or (starts at time zone 'America/New_York')::time<>p_time then raise exception 'Choose a valid future Miami date and time';end if;
  if length(coalesce(p_coach,''))>80 or length(coalesce(p_location,''))>250 or length(coalesce(p_title,''))>160 then raise exception 'Session text is too long';end if;
  coach_value:=btrim(coalesce(p_coach,''));location_value:=coalesce(nullif(btrim(p_location),''),'Ask us');
  insert into public.skater_next_sessions(skater_id,session_date,weekly_day,start_time,location,title,updated_by)
  values(p_skater_id,p_date,extract(dow from p_date)::integer,p_time,location_value,coalesce(nullif(btrim(p_title),''),'MSA Member Session'),(select auth.uid()))
  on conflict(skater_id) do update set title=excluded.title,updated_by=excluded.updated_by,updated_at=now();
 else
  starts:=null;coach_value:='';location_value:='';
 end if;
 insert into public.skater_square_next_lessons(skater_id,confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at)
 values(p_skater_id,starts,booking,coach_value,location_value,now())
 on conflict(skater_id) do update set confirmed_next_at=excluded.confirmed_next_at,confirmed_booking_id=excluded.confirmed_booking_id,confirmed_coach=excluded.confirmed_coach,confirmed_location=excluded.confirmed_location,confirmed_reviewed_at=excluded.confirmed_reviewed_at;
 update public.skater_next_sessions set confirmed_next_at=starts,confirmed_booking_id=booking,confirmed_coach=coach_value,confirmed_location=location_value,confirmed_reviewed_at=now() where skater_id=p_skater_id;
 select to_jsonb(n) into after_value from public.skater_square_next_lessons n where skater_id=p_skater_id;
 insert into private.msa_manual_next_session_history(skater_id,actor_id,action,previous_snapshot,saved_snapshot) values(p_skater_id,(select auth.uid()),p_action,before_value,after_value);
 return jsonb_build_object('saved',true,'square_sync_active',true);
end;$$;
notify pgrst,'reload schema';
