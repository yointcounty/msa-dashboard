-- Additional staff name verified in Square's export-only staff calendar picker.
insert into private.msa_square_coach_directory(display_name)
values('Yamil Cerpas') on conflict(display_name) do nothing;
