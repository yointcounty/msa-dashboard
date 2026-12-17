-- Read-only Square appointment snapshots, separate from weekly coach templates and credits.
create table public.skater_square_next_lessons (
 skater_id uuid primary key references public.skaters(id) on delete cascade,
 confirmed_next_at timestamptz,
 confirmed_booking_id text,
 confirmed_coach text not null default '',
 confirmed_location text not null default '',
 confirmed_reviewed_at timestamptz not null default now()
);
alter table public.skater_square_next_lessons enable row level security;
revoke all on public.skater_square_next_lessons from public,anon,authenticated;
grant select on public.skater_square_next_lessons to authenticated;
grant all on public.skater_square_next_lessons to service_role;
create policy square_next_lesson_family_read on public.skater_square_next_lessons for select to authenticated using (
 (select private.is_coach())
 or exists(select 1 from public.skaters s where s.id=skater_square_next_lessons.skater_id and s.parent_user_id=(select auth.uid()))
 or exists(select 1 from public.family_skater_links l where l.skater_id=skater_square_next_lessons.skater_id and l.parent_user_id=(select auth.uid()))
);
-- Copy the verified details without altering their original history or the recurring schedule.
insert into public.skater_square_next_lessons
select skater_id,confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at
from public.skater_next_sessions where confirmed_reviewed_at is not null;

create table private.msa_square_coach_directory (
 display_name text primary key,
 square_team_id text unique,
 square_customer_id text unique
);
alter table private.msa_square_coach_directory enable row level security;
revoke all on private.msa_square_coach_directory from public,anon,authenticated;
grant select on private.msa_square_coach_directory,private.msa_square_credit_accounts to service_role;
-- External Square identifiers verified from assigned staff and coach-as-customer records.
insert into private.msa_square_coach_directory(display_name,square_team_id,square_customer_id) values
 ('JT','TMjmfyDBYXKq-L98',null),
 ('Chris','TMWDxb_G441WaUSP',null),
 ('Anthony Salgado','TMQaIlqmJqHQxVvK',null),
 ('Andrew',null,'87QK2DTVVY79VWRRGTKSVWJXQC'),
 ('Nicole',null,'PJTWW64GZYJ1YG717YH9GNJVAW');

-- Server-only, security invoker: no anonymous/parent/coach RPC writes and no credit writes.
create function public.msa_square_server_next_lessons(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb; total integer; saved integer:=0;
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
   insert into public.skater_square_next_lessons(skater_id,confirmed_next_at,confirmed_booking_id,confirmed_coach,confirmed_location,confirmed_reviewed_at)
   values((item->>'skater_id')::uuid,(item->>'confirmed_next_at')::timestamptz,item->>'confirmed_booking_id',coalesce(item->>'confirmed_coach',''),coalesce(item->>'confirmed_location',''),now())
   on conflict(skater_id) do update set confirmed_next_at=excluded.confirmed_next_at,confirmed_booking_id=excluded.confirmed_booking_id,confirmed_coach=excluded.confirmed_coach,confirmed_location=excluded.confirmed_location,confirmed_reviewed_at=excluded.confirmed_reviewed_at;
   -- Backward compatibility for already-open older portal clients; no weekly fields changed.
   update public.skater_next_sessions set confirmed_next_at=(item->>'confirmed_next_at')::timestamptz,confirmed_booking_id=item->>'confirmed_booking_id',confirmed_coach=coalesce(item->>'confirmed_coach',''),confirmed_location=coalesce(item->>'confirmed_location',''),confirmed_reviewed_at=now() where skater_id=(item->>'skater_id')::uuid;
   saved:=saved+1;
  end loop;
  return jsonb_build_object('saved',saved);
 else raise exception 'Unsupported next lesson action';end if;
end;$$;
revoke all on function public.msa_square_server_next_lessons(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_next_lessons(text,jsonb) to service_role;
