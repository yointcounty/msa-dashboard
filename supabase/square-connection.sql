-- Only the server can access Square credentials. Families cannot access these RPCs.
grant usage on schema private to service_role;
create table if not exists private.msa_square_oauth_states (
  state_hash text primary key,
  verifier_secret_id uuid not null references vault.secrets(id),
  expires_at timestamptz not null default now() + interval '20 minutes'
);
alter table private.msa_square_oauth_states enable row level security;
revoke all on private.msa_square_oauth_states from public, anon, authenticated;

create or replace function private.msa_square_connection(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret_id uuid;
  secret_value text;
  state_value text;
  verifier text;
  challenge text;
begin
  if p_action = 'begin' then
    state_value := encode(extensions.gen_random_bytes(32),'hex');
    verifier := encode(extensions.gen_random_bytes(32),'hex');
    challenge := rtrim(translate(encode(extensions.digest(verifier,'sha256'),'base64'),'+/','-_'),'=');
    select vault.create_secret(verifier) into secret_id;
    insert into private.msa_square_oauth_states(state_hash,verifier_secret_id)
    values(encode(extensions.digest(state_value,'sha256'),'hex'),secret_id);
    return jsonb_build_object('state',state_value,'challenge',challenge);
  elsif p_action = 'consume_state' then
    delete from private.msa_square_oauth_states
    where state_hash=encode(extensions.digest(p_payload->>'state','sha256'),'hex') and expires_at>now()
    returning verifier_secret_id into secret_id;
    if secret_id is null then raise exception 'Authorization expired or already used'; end if;
    select decrypted_secret into secret_value from vault.decrypted_secrets where id=secret_id;
    delete from vault.secrets where id=secret_id;
    return jsonb_build_object('verifier',secret_value);
  elsif p_action = 'save' then
    if length(coalesce(p_payload->>'access_token',''))<10 or length(coalesce(p_payload->>'refresh_token',''))<10
      or length(coalesce(p_payload->>'merchant_id',''))<2 then raise exception 'Invalid Square connection'; end if;
    select id into secret_id from vault.secrets where name='msa_square_oauth_connection_v1';
    if secret_id is null then
      perform vault.create_secret(p_payload::text,'msa_square_oauth_connection_v1','MSA read-only Square OAuth connection');
    else
      perform vault.update_secret(secret_id,p_payload::text);
    end if;
    return jsonb_build_object('connected',true);
  elsif p_action = 'get' then
    select decrypted_secret into secret_value from vault.decrypted_secrets where name='msa_square_oauth_connection_v1';
    return coalesce(secret_value::jsonb,'{}'::jsonb);
  elsif p_action = 'status' then
    select decrypted_secret into secret_value from vault.decrypted_secrets where name='msa_square_oauth_connection_v1';
    return jsonb_build_object('connected',secret_value is not null,'expires_at',secret_value::jsonb->>'expires_at');
  else
    raise exception 'Unsupported connection action';
  end if;
end;
$$;
revoke all on function private.msa_square_connection(text,jsonb) from public, anon, authenticated;
grant execute on function private.msa_square_connection(text,jsonb) to service_role;

create or replace function public.msa_square_server_connection(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.msa_square_connection(p_action,p_payload);
$$;
revoke all on function public.msa_square_server_connection(text,jsonb) from public, anon, authenticated;
grant execute on function public.msa_square_server_connection(text,jsonb) to service_role;

