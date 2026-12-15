
create or replace function private.is_portal_head_coach()
returns boolean language sql stable security invoker set search_path=''
as $fn$
 select (select auth.uid()) is not null and exists (
 select 1 from public.profiles p where p.id=(select auth.uid())
 and p.role='coach' and lower(btrim(p.email))='jt@yointcounty.com');
$fn$;
revoke all on function private.is_portal_head_coach() from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.is_portal_head_coach() to authenticated;

create table public.portal_content (
 id text primary key check(id='site'),
 content jsonb not null default '{}' check(jsonb_typeof(content)='object' and octet_length(content::text)<=500000),
 version integer not null default 0 check(version>=0),
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
create table public.portal_content_drafts (
 id text primary key check(id='site'),
 content jsonb not null default '{}' check(jsonb_typeof(content)='object' and octet_length(content::text)<=500000),
 version integer not null default 0 check(version>=0),
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
create table public.portal_content_history (
 version integer primary key,
 content jsonb not null,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table public.portal_content enable row level security;
alter table public.portal_content_drafts enable row level security;
alter table public.portal_content_history enable row level security;
revoke all on public.portal_content,public.portal_content_drafts,public.portal_content_history from public,anon,authenticated;
grant select on public.portal_content to anon,authenticated;
grant update on public.portal_content to authenticated;
grant select,update on public.portal_content_drafts to authenticated;
grant select,insert on public.portal_content_history to authenticated;
create policy portal_public_read on public.portal_content for select to anon,authenticated using(true);
create policy portal_head_publish on public.portal_content for update to authenticated
 using ((select private.is_portal_head_coach()))
 with check ((select private.is_portal_head_coach()) and updated_by=(select auth.uid()));
create policy portal_head_draft_read on public.portal_content_drafts for select to authenticated using((select private.is_portal_head_coach()));
create policy portal_head_draft_update on public.portal_content_drafts for update to authenticated
 using((select private.is_portal_head_coach()))
 with check((select private.is_portal_head_coach()) and updated_by=(select auth.uid()));
create policy portal_head_history_read on public.portal_content_history for select to authenticated using((select private.is_portal_head_coach()));
create policy portal_head_history_insert on public.portal_content_history for insert to authenticated
 with check((select private.is_portal_head_coach()) and created_by=(select auth.uid()));
insert into public.portal_content(id) values('site');
insert into public.portal_content_drafts(id) values('site');

create function public.save_portal_content_draft(new_content jsonb,expected_version integer)
returns table(version integer) language plpgsql security invoker set search_path=''
as $fn$
begin
 if not private.is_portal_head_coach() then raise exception 'Only JT, the head coach, can edit website content'; end if;
 if jsonb_typeof(new_content) is distinct from 'object' or octet_length(new_content::text)>500000 then raise exception 'Invalid or oversized content'; end if;
 return query update public.portal_content_drafts d
 set content=new_content,version=d.version+1,updated_by=(select auth.uid()),updated_at=now()
 where d.id='site' and d.version=expected_version returning d.version;
 if not found then raise exception 'Another window saved a newer draft. Copy your changes, then close and reload the editor.'; end if;
end;
$fn$;

create function public.publish_portal_content(expected_draft_version integer,expected_published_version integer)
returns table(version integer) language plpgsql security invoker set search_path=''
as $fn$
declare d public.portal_content_drafts%rowtype; p public.portal_content%rowtype;
begin
 if not private.is_portal_head_coach() then raise exception 'Only JT, the head coach, can publish website content'; end if;
 select * into d from public.portal_content_drafts where id='site' for update;
 select * into p from public.portal_content where id='site' for update;
 if d.version is distinct from expected_draft_version or p.version is distinct from expected_published_version then
  raise exception 'Content changed in another window. Copy your edits, then close and reload before publishing.';
 end if;
 insert into public.portal_content_history(version,content,created_by)
 values(p.version,p.content,(select auth.uid()));
 return query update public.portal_content c set content=d.content,version=c.version+1,
 updated_by=(select auth.uid()),updated_at=now() where c.id='site' returning c.version;
end;
$fn$;
revoke all on function public.save_portal_content_draft(jsonb,integer),public.publish_portal_content(integer,integer) from public,anon;
grant execute on function public.save_portal_content_draft(jsonb,integer),public.publish_portal_content(integer,integer) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('portal-assets','portal-assets',true,10485760,array['image/jpeg','image/png','image/webp','image/gif']);
create policy portal_asset_head_upload on storage.objects for insert to authenticated
 with check(bucket_id='portal-assets' and (select private.is_portal_head_coach()));
create policy portal_asset_head_read on storage.objects for select to authenticated
 using(bucket_id='portal-assets' and (select private.is_portal_head_coach()));
-- No delete or replacement policy: old images remain available to published versions.
notify pgrst,'reload schema';
