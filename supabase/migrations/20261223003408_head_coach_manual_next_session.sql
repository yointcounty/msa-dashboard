-- Temporary portal edits by the head coach only. The Square worker remains unchanged
-- and replaces this snapshot on its next successful refresh. No Square writes.
create table private.msa_manual_next_session_history (
 id bigint generated always as identity primary key,
 skater_id uuid not null references public.skaters(id) on delete cascade,
 actor_id uuid not null,action text not null check(action in('save','clear')),
 previous_snapshot jsonb,saved_snapshot jsonb not null,created_at timestamptz not null default now()
);
alter table private.msa_manual_next_session_history enable row level security;
revoke all on private.msa_manual_next_session_history from public,anon,authenticated;
create function private.head_coach_next_session(p_skater_id uuid,p_action text,p_date date default null,p_time time default null,p_coach text default '',p_location text default '',p_title text default 'MSA Member Session') returns jsonb
language plpgsql security definer set search_path='' as $$
declare starts timestamptz;before_value jsonb;after_value jsonb;booking text;location_value text;coach_value text;
begin
 if not private.is_portal_head_coach() then raise exception 'Head coach only' using errcode='42501';end if;
 if not exists(select 1 from public.skaters where id=p_skater_id) then raise exception 'Skater not found';end if;
 if p_action not in('save','clear') or p_action is null then raise exception 'Unsupported session action';end if;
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
revoke all on function private.head_coach_next_session(uuid,text,date,time,text,text,text) from public,anon,authenticated;
grant execute on function private.head_coach_next_session(uuid,text,date,time,text,text,text) to authenticated;
create function public.head_coach_next_session(p_skater_id uuid,p_action text,p_date date default null,p_time time default null,p_coach text default '',p_location text default '',p_title text default 'MSA Member Session') returns jsonb
language sql security invoker set search_path='' as $$select private.head_coach_next_session(p_skater_id,p_action,p_date,p_time,p_coach,p_location,p_title);$$;
revoke all on function public.head_coach_next_session(uuid,text,date,time,text,text,text) from public,anon,authenticated;
grant execute on function public.head_coach_next_session(uuid,text,date,time,text,text,text) to authenticated;
notify pgrst,'reload schema';
