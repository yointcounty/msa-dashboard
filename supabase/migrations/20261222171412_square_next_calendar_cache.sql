-- Parsed session display cache only. No credit, account, media, or payment changes.
create table private.msa_square_next_calendar_cache (
 coach text primary key references private.msa_square_coach_directory(display_name),
 digest text not null,bookings jsonb not null,updated_at timestamptz not null default now()
);
alter table private.msa_square_next_calendar_cache enable row level security;
revoke all on private.msa_square_next_calendar_cache from public,anon,authenticated;
grant select,insert,update on private.msa_square_next_calendar_cache to service_role;
create function public.msa_square_next_calendar_cache(p_action text,p_coach text,p_digest text default '',p_bookings jsonb default '[]') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_action='get' then
  select jsonb_build_object('digest',digest,'bookings',bookings) into result from private.msa_square_next_calendar_cache where coach=p_coach;
  return coalesce(result,'{}');
 elsif p_action='save' then
  if p_digest !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_bookings) is distinct from 'array' then raise exception 'Invalid parsed calendar';end if;
  insert into private.msa_square_next_calendar_cache(coach,digest,bookings) values(p_coach,p_digest,p_bookings)
  on conflict(coach) do update set digest=excluded.digest,bookings=excluded.bookings,updated_at=now();
  return jsonb_build_object('saved',true);
 else raise exception 'Unsupported calendar cache action';end if;
end;$$;
revoke all on function public.msa_square_next_calendar_cache(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_next_calendar_cache(text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
