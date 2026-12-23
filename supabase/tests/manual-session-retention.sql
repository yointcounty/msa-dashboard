-- All simulated family changes are rolled back inside a subtransaction.
do $$
declare sid uuid; hid uuid; cid text; rows_value jsonb; base jsonb; manual_value jsonb; observed jsonb; actual jsonb; original_state text; after_state text; profile record; action_value text;
begin
 select id into hid from public.profiles where role='coach' and lower(btrim(email))='jt@yointcounty.com';
 select a.skater_id,a.customer_id into sid,cid from private.msa_square_credit_accounts a join public.skater_square_next_lessons n on n.skater_id=a.skater_id where n.confirmed_next_at>now() order by a.skater_id limit 1;
 if hid is null or sid is null then raise exception 'Missing test prerequisites';end if;
 select md5(string_agg(to_jsonb(r)::text,'' order by id)) into original_state from public.session_credit_revisions r;
 begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',hid,'role','authenticated')::text,true);
  select jsonb_agg(to_jsonb(n)||jsonb_build_object('customer_id',a.customer_id)) into rows_value from private.msa_square_credit_accounts a join public.skater_square_next_lessons n on n.skater_id=a.skater_id;
  select value into base from jsonb_array_elements(rows_value) where value->>'skater_id'=sid::text;
  observed:=jsonb_build_array(jsonb_build_object('id',base->>'confirmed_booking_id','customer_id',cid,'start_at',base->>'confirmed_next_at','status','ACCEPTED'));
  perform public.head_coach_next_session(sid,'save',current_date+20,'15:00','Test coach','Test park');
  select to_jsonb(n) into manual_value from public.skater_square_next_lessons n where skater_id=sid;
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value,'observed_bookings',observed));
  select to_jsonb(n) into actual from public.skater_square_next_lessons n where skater_id=sid;
  if actual<>manual_value then raise exception 'Routine refresh erased manual edit';end if;
  perform public.head_coach_next_session(sid,'save',current_date+21,'16:00','Test coach 2','Test park 2');
  if (select source_booking_id from private.msa_manual_session_overrides where skater_id=sid) is distinct from base->>'confirmed_booking_id' then raise exception 'Repeated edit lost original booking';end if;
  -- Different next booking and missing evidence must not release the original edit.
  select jsonb_agg(case when value->>'skater_id'=sid::text then value||jsonb_build_object('confirmed_booking_id','unrelated-booking','confirmed_next_at',now()+interval '10 days') else value end) into rows_value from jsonb_array_elements(rows_value);
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value));
  if not (select confirmed_booking_id like 'manual:%' from public.skater_square_next_lessons where skater_id=sid) then raise exception 'Missing evidence erased edit';end if;
  observed:=jsonb_set(observed,'{0,customer_id}','"wrong-family"');
  observed:=jsonb_set(observed,'{0,status}','"CANCELLED_BY_CUSTOMER"');
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value,'observed_bookings',observed));
  if not (select active from private.msa_manual_session_overrides where skater_id=sid) then raise exception 'Other family released edit';end if;
  observed:=jsonb_set(observed,'{0,customer_id}',to_jsonb(cid));
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value,'observed_bookings',observed));
  if (select release_reason from private.msa_manual_session_overrides where skater_id=sid)<>'square_canceled' then raise exception 'Cancellation did not release';end if;
  -- A positive date/time move releases; unchanged metadata does not.
  perform public.head_coach_next_session(sid,'save',current_date+22,'16:00','Coach','Park');
  observed:=jsonb_build_array(jsonb_build_object('id','unrelated-booking','customer_id',cid,'start_at',now()+interval '11 days','status','ACCEPTED'));
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value,'observed_bookings',observed));
  if (select release_reason from private.msa_manual_session_overrides where skater_id=sid)<>'square_rescheduled' then raise exception 'Reschedule did not release';end if;
  perform public.head_coach_next_session(sid,'clear');
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value));
  if (select confirmed_next_at from public.skater_square_next_lessons where skater_id=sid) is not null then raise exception 'Refresh undid manual clear';end if;
  update private.msa_manual_session_overrides set expires_at=now()-interval '1 second' where skater_id=sid;
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value));
  if (select release_reason from private.msa_manual_session_overrides where skater_id=sid)<>'appointment_reached' then raise exception 'Expiry did not release';end if;
  -- Stable recurring occurrence identity survives a changed booking ID.
  perform public.head_coach_next_session(sid,'save',current_date+23,'16:00','Coach','Park');
  update private.msa_manual_session_overrides set source_calendar_key='test:series:occurrence' where skater_id=sid;
  observed:=jsonb_build_array(jsonb_build_object('id','changed-id','calendar_key','test:series:occurrence','customer_id',cid,'start_at',now()+interval '12 days','status','ACCEPTED'));
  perform public.msa_square_server_next_lessons('commit',jsonb_build_object('rows',rows_value,'observed_bookings',observed));
  if (select release_reason from private.msa_manual_session_overrides where skater_id=sid)<>'square_rescheduled' then raise exception 'Recurring move did not release';end if;
  for profile in select id from public.profiles where id<>hid loop
   perform set_config('request.jwt.claims',jsonb_build_object('sub',profile.id,'role','authenticated')::text,true);
   foreach action_value in array array['save','clear'] loop
    begin
     perform public.head_coach_next_session(sid,action_value,current_date+20,'15:00');
     raise exception 'Non-head profile was permitted';
    exception when insufficient_privilege then null;end;
   end loop;
  end loop;
  raise exception using errcode='ZX001',message='Retention checks passed; rollback simulated changes';
 exception when sqlstate 'ZX001' then null;end;
 select md5(string_agg(to_jsonb(r)::text,'' order by id)) into after_state from public.session_credit_revisions r;
 if after_state is distinct from original_state then raise exception 'Credit records changed';end if;
end;$$;
select 'retention and head-coach authorization checks passed; simulated changes rolled back' as result;
