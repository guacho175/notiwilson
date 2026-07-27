-- Los CSV exportados por el editor representaron cadenas vacias de auth.users
-- como NULL. GoTrue espera cadenas en estos campos y falla con
-- "Database error querying schema" si encuentra NULL al iniciar sesion.
update auth.users
set
  confirmation_token = coalesce(confirmation_token, ''),
  recovery_token = coalesce(recovery_token, ''),
  email_change_token_new = coalesce(email_change_token_new, ''),
  email_change = coalesce(email_change, ''),
  phone_change = coalesce(phone_change, ''),
  phone_change_token = coalesce(phone_change_token, ''),
  email_change_token_current = coalesce(email_change_token_current, ''),
  reauthentication_token = coalesce(reauthentication_token, '')
where
  confirmation_token is null
  or recovery_token is null
  or email_change_token_new is null
  or email_change is null
  or phone_change is null
  or phone_change_token is null
  or email_change_token_current is null
  or reauthentication_token is null;
