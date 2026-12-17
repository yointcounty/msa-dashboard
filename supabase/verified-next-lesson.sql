-- Preserve recurring weekly schedules; expose the next verified lesson separately.
-- Existing family/shared-parent/coach RLS continues to protect this table.
alter table public.skater_next_sessions
  add column confirmed_next_at timestamptz,
  add column confirmed_coach text not null default '',
  add column confirmed_location text not null default '',
  add column confirmed_booking_id text,
  add column confirmed_reviewed_at timestamptz;
comment on column public.skater_next_sessions.confirmed_next_at is 'Next verified one-on-one appointment; independent of the saved recurring primary schedule. Never creates or spends credits.';
