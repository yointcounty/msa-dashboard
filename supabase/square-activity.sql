-- Display-only session activity. This table never creates charges or changes balances.
create table public.session_credit_activity (
 skater_id uuid not null references public.skaters(id) on delete cascade,
 booking_id text not null,
 session_date date not null,
 starts_at timestamptz,
 state text not null check(state in ('used','reserved','canceled')),
 credits integer not null default 1 check(credits between 0 and 100),
 source text not null check(source in ('square','coach_review')),
 description text not null default 'Skate session',
 verified_at timestamptz not null default now(),
 primary key(skater_id,booking_id)
);
create index session_credit_activity_dates on public.session_credit_activity(skater_id,session_date);
alter table public.session_credit_activity enable row level security;
revoke all on public.session_credit_activity from public,anon,authenticated;
grant select on public.session_credit_activity to authenticated;
create policy credit_activity_family_read on public.session_credit_activity for select to authenticated using (
 (select private.is_coach()) or exists(select 1 from public.skaters s where s.id=session_credit_activity.skater_id and s.parent_user_id=(select auth.uid()))
 or exists(select 1 from public.family_skater_links l where l.skater_id=session_credit_activity.skater_id and l.parent_user_id=(select auth.uid()))
);
create or replace function private.msa_square_activity(p_skater_id uuid,p_rows jsonb,p_canceled jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; affected integer;
begin
 if not exists(select 1 from private.msa_square_credit_accounts where skater_id=p_skater_id) then raise exception 'Unknown account';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  insert into public.session_credit_activity(skater_id,booking_id,session_date,starts_at,state,credits,source,description)
  values(p_skater_id,item->>'booking_id',(item->>'session_date')::date,(item->>'starts_at')::timestamptz,item->>'state',1,'square','1:1 session')
  on conflict(skater_id,booking_id) do update set session_date=excluded.session_date,starts_at=excluded.starts_at,state=excluded.state,source='square',verified_at=now();
 end loop;
 update public.session_credit_activity set state='canceled',verified_at=now()
 where skater_id=p_skater_id and booking_id in(select jsonb_array_elements_text(p_canceled));
 get diagnostics affected=row_count;
 return jsonb_build_object('saved',true,'canceled',affected);
end;$$;
revoke all on function private.msa_square_activity(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.msa_square_activity(uuid,jsonb,jsonb) to service_role;
create or replace function public.msa_square_server_activity(p_skater_id uuid,p_rows jsonb,p_canceled jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.msa_square_activity(p_skater_id,p_rows,p_canceled);$$;
revoke all on function public.msa_square_server_activity(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_activity(uuid,jsonb,jsonb) to service_role;

