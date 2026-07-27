-- Guard versionado: staging no puede convertirse en productor por accidente.
--
-- Lovable permanece como productor hasta que el usuario apruebe expresamente
-- el corte. Si alguien activa un cron antes de ese momento, esta migración
-- falla en lugar de permitir dos productores simultáneos.
do $$
begin
  if exists (
    select 1
    from cron.job
    where active
  ) then
    raise exception 'Staging cron jobs must remain disabled before approved cutover';
  end if;
end
$$;
