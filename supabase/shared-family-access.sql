begin;
create table if not exists public.family_skater_links (
 parent_user_id uuid primary key references public.profiles(id) on delete cascade,
 skater_id uuid not null references public.skaters(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists family_skater_links_skater_id_idx on public.family_skater_links(skater_id);
alter table public.family_skater_links enable row level security;
revoke all on public.family_skater_links from public, anon, authenticated;
grant select on public.family_skater_links to authenticated;
create policy family_links_read on public.family_skater_links for select to authenticated
 using (parent_user_id = (select auth.uid()) or (select private.is_coach()));
create policy linked_parent_read on public.skaters for select to authenticated
 using (id in (select skater_id from public.family_skater_links where parent_user_id = (select auth.uid())));
do $policy$
declare relation_name text;
begin
 foreach relation_name in array array['skater_tricks','skater_notes','skater_settings','skater_next_sessions','skater_secondary_sessions','skater_addon_sessions','media','notifications'] loop
  execute format('create policy linked_parent_read on public.%I for select to authenticated using (skater_id in (select skater_id from public.family_skater_links where parent_user_id = (select auth.uid())))',relation_name);
 end loop;
end;
$policy$;
create policy linked_parent_media_read on storage.objects for select to authenticated
 using (bucket_id = 'skater-media' and exists (
 select 1 from public.media m join public.family_skater_links l on l.skater_id=m.skater_id
 where l.parent_user_id=(select auth.uid()) and m.storage_path=objects.name));
create or replace function public.get_family_skater()
 returns table(id uuid,name text)
 language sql stable security invoker set search_path=''
as $function$
 select s.id,s.name from public.skaters s
 left join public.family_skater_links l on l.parent_user_id=(select auth.uid()) and l.skater_id=s.id
 where (select auth.uid()) is not null and (s.parent_user_id=(select auth.uid()) or l.parent_user_id is not null)
 order by (l.parent_user_id is not null) desc,s.created_at,s.id limit 1;
$function$;
revoke all on function public.get_family_skater() from public,anon;
grant execute on function public.get_family_skater() to authenticated;
notify pgrst,'reload schema';
commit;