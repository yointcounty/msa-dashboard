-- Use server time for refresh completion, independent of the coach device clock.
create or replace function public.coach_session_sync(p_action text,p_skater_id uuid default null) returns jsonb
language sql security invoker set search_path='' as $$
 select private.coach_session_sync(p_action,p_skater_id)||jsonb_build_object('requested_at',now());
$$;
revoke all on function public.coach_session_sync(text,uuid) from public,anon,authenticated;
grant execute on function public.coach_session_sync(text,uuid) to authenticated;
notify pgrst,'reload schema';
