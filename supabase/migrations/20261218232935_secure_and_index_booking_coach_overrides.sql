create index msa_square_booking_coach_overrides_skater_idx
 on private.msa_square_booking_coach_overrides(skater_id);
create index msa_square_booking_coach_overrides_coach_idx
 on private.msa_square_booking_coach_overrides(confirmed_coach);
create policy msa_square_booking_coach_overrides_no_direct_access
 on private.msa_square_booking_coach_overrides
 for all to public
 using (false)
 with check (false);