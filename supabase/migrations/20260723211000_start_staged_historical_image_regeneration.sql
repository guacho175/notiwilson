-- Inicio explícito e idempotente del primer lote.
-- Si schedule-dispatcher ya llenó la cola, esta llamada no agrega trabajos adicionales.

do $$
declare
  v_enqueue jsonb;
  v_status jsonb;
begin
  v_enqueue := public.enqueue_historical_image_regeneration(30);
  v_status := public.historical_image_regeneration_status();
  raise notice 'historical image regeneration enqueue: %', v_enqueue;
  raise notice 'historical image regeneration status: %', v_status;
end
$$;
