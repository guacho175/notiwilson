-- Guard de seguridad para restauraciones y shadow runs.
--
-- Lovable sigue siendo el productor de produccion hasta el cutover aprobado.
-- Todos los jobs quedan creados pero inactivos en el Supabase propio.
select cron.alter_job(jobid, active := false)
from cron.job
where active;
