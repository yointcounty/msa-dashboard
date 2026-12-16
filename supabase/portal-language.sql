-- Separate preferences preserve all existing profile, credit, and session records.
create table if not exists public.portal_language_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  language text not null default 'en' check (language in ('en','es'))
);
alter table public.portal_language_preferences enable row level security;
revoke all on public.portal_language_preferences from anon, authenticated;
grant select, insert, update on public.portal_language_preferences to authenticated;
create policy "Read own language" on public.portal_language_preferences for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own language" on public.portal_language_preferences for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own language" on public.portal_language_preferences for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
