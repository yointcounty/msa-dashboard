begin;
create table public.session_credit_revisions (
 id uuid primary key default gen_random_uuid(),
 skater_id uuid not null references public.skaters(id) on delete cascade,
 version integer not null check (version > 0),
 status text not null check (status in ('verified','needs_review')),
 available integer,
 reserved integer,
 parent_note text not null default '' check (length(parent_note) <= 1500),
 reviewed_at timestamptz not null default now(),
 recorded_by uuid references public.profiles(id) on delete set null,
 unique(skater_id,version),
 check ((status='verified' and available is not null and available between 0 and 10000 and reserved is not null and reserved between 0 and 10000) or (status='needs_review' and available is null and reserved is null))
);
create table public.session_credit_reconciliation (
 revision_id uuid primary key references public.session_credit_revisions(id) on delete cascade,
 reason text not null check (length(btrim(reason)) between 3 and 5000),
 source_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(source_refs)='array' and octet_length(source_refs::text) <= 20000)
);
alter table public.session_credit_revisions enable row level security;
alter table public.session_credit_reconciliation enable row level security;
revoke all on public.session_credit_revisions, public.session_credit_reconciliation from public, anon, authenticated;
grant select,insert on public.session_credit_revisions, public.session_credit_reconciliation to authenticated;
create policy credits_read on public.session_credit_revisions for select to authenticated using (
 (select private.is_coach()) or exists (select 1 from public.skaters s where s.id=skater_id and s.parent_user_id=(select auth.uid()))
 or exists (select 1 from public.family_skater_links l where l.skater_id=session_credit_revisions.skater_id and l.parent_user_id=(select auth.uid()))
);
create policy credits_head_insert on public.session_credit_revisions for insert to authenticated with check ((select private.is_portal_head_coach()) and recorded_by=(select auth.uid()));
create policy reconciliation_head_read on public.session_credit_reconciliation for select to authenticated using ((select private.is_portal_head_coach()));
create policy reconciliation_head_insert on public.session_credit_reconciliation for insert to authenticated with check ((select private.is_portal_head_coach()));
create or replace function public.record_session_credit_balance(p_skater_id uuid,p_expected_version integer,p_status text,p_available integer,p_reserved integer,p_parent_note text,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $function$
declare current_version integer; revision_id uuid;
begin
 if not private.is_portal_head_coach() then raise exception 'Only the head coach can change credits' using errcode='42501'; end if;
 if p_reason is null or length(btrim(p_reason)) not between 3 and 5000 then raise exception 'Add a reason for this credit update'; end if;
 if p_parent_note is null or length(p_parent_note)>1500 then raise exception 'Family note is too long'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_skater_id::text,0));
 select coalesce(max(version),0) into current_version from public.session_credit_revisions where skater_id=p_skater_id;
 if p_expected_version is distinct from current_version then raise exception 'Credits changed in another window. Reload before saving.' using errcode='40001'; end if;
 insert into public.session_credit_revisions(skater_id,version,status,available,reserved,parent_note,recorded_by)
 values(p_skater_id,current_version+1,p_status,p_available,p_reserved,p_parent_note,auth.uid()) returning id into revision_id;
 insert into public.session_credit_reconciliation(revision_id,reason) values(revision_id,btrim(p_reason));
 return jsonb_build_object('id',revision_id,'version',current_version+1);
end;
$function$;
revoke all on function public.record_session_credit_balance(uuid,integer,text,integer,integer,text,text) from public,anon;
grant execute on function public.record_session_credit_balance(uuid,integer,text,integer,integer,text,text) to authenticated;
notify pgrst,'reload schema';
commit;

