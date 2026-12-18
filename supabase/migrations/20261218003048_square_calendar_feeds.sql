create table private.msa_square_calendar_feeds (
 coach text primary key references private.msa_square_coach_directory(display_name),
 secret_id uuid not null,
 active_from timestamptz not null default now()
);
alter table private.msa_square_calendar_feeds enable row level security;
revoke all on private.msa_square_calendar_feeds from public,anon,authenticated;
create function private.save_square_calendar_feed(p_coach text,p_url text)
returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 if not private.is_portal_head_coach() then raise exception 'Head coach only' using errcode='42501';end if;
 if p_url !~ '^https://calendar\.google\.com/calendar/ical/[^/?#]+/private-[a-zA-Z0-9]+/basic\.ics$' or length(p_url)>2048 then raise exception 'Use the private Google Calendar iCal address';end if;
 if not exists(select 1 from private.msa_square_coach_directory where display_name=p_coach) then raise exception 'Unknown coach';end if;
 select secret_id into sid from private.msa_square_calendar_feeds where coach=p_coach for update;
 if sid is null then
  sid:=vault.create_secret(p_url,'msa_square_calendar_'||md5(p_coach));
  insert into private.msa_square_calendar_feeds(coach,secret_id) values(p_coach,sid);
 else perform vault.update_secret(sid,p_url);end if;
 return true;
end;$$;
revoke all on function private.save_square_calendar_feed(text,text) from public,anon,authenticated;
grant execute on function private.save_square_calendar_feed(text,text) to authenticated;
create function public.save_square_calendar_feed(p_coach text,p_url text)
returns boolean language sql security invoker set search_path='' as $$select private.save_square_calendar_feed(p_coach,p_url);$$;
revoke all on function public.save_square_calendar_feed(text,text) from public,anon;
grant execute on function public.save_square_calendar_feed(text,text) to authenticated;

create function private.msa_square_calendar(p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; a private.msa_square_credit_accounts; act public.session_credit_activity;
begin
 if p_action='config' then
  return jsonb_build_object('feeds',coalesce((select jsonb_agg(jsonb_build_object('coach',f.coach,'url',v.decrypted_secret,'active_from',f.active_from)) from private.msa_square_calendar_feeds f join vault.decrypted_secrets v on v.id=f.secret_id),'[]'),
   'holds',coalesce((select jsonb_agg(to_jsonb(x)) from public.session_credit_activity x where source='coach_review' and state='reserved'),'[]'));
 elsif p_action='adopt' then
  for item in select value from jsonb_array_elements(coalesce(p_payload->'holds','[]')) loop
   select * into a from private.msa_square_credit_accounts where skater_id=(item->>'skater_id')::uuid for update;
   if not found or a.expected_version<>(item->>'expected_version')::integer then raise exception 'Stale calendar opening balance';end if;
   if exists(select 1 from jsonb_array_elements(a.baseline_bookings)b where b->>'id'=item->>'id') then continue;end if;
   select * into act from public.session_credit_activity where skater_id=a.skater_id and booking_id=item->>'id' and source='coach_review' and state='reserved';
   if not found or act.session_date<>(item->>'session_date')::date then raise exception 'Unverified opening reservation';end if;
   if (select count(*) from jsonb_array_elements(a.baseline_bookings)b where b->>'kind'='reserved')>=a.anchor_reserved then raise exception 'Opening reservation limit';end if;
   update private.msa_square_credit_accounts set baseline_bookings=baseline_bookings||jsonb_build_array(jsonb_build_object('id',act.booking_id,'kind','reserved','calendar_verified',true)) where skater_id=a.skater_id;
  end loop;
  return jsonb_build_object('saved',true);
 else raise exception 'Unknown calendar action';end if;
end;$$;
revoke all on function private.msa_square_calendar(text,jsonb) from public,anon,authenticated;
grant execute on function private.msa_square_calendar(text,jsonb) to service_role;
create function public.msa_square_server_calendar(p_action text,p_payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select private.msa_square_calendar(p_action,p_payload);$$;
revoke all on function public.msa_square_server_calendar(text,jsonb) from public,anon,authenticated;
grant execute on function public.msa_square_server_calendar(text,jsonb) to service_role;
