# Arquitectura de NotiWilson

## Clasificación

NotiWilson utiliza una arquitectura **serverless orientada a eventos sobre un Backend as a Service**:

- **Serverless/BaaS:** Supabase provee PostgreSQL, Auth, RLS y Edge Functions.
- **Event-driven:** los orquestadores crean trabajos; workers independientes los reclaman y producen nuevos eventos.
- **Pipeline durable:** `pipeline_runs`, `pipeline_jobs` y `pipeline_items` conservan estado, reintentos e idempotencia.
- **Transactional outbox:** `delivery_outbox` desacopla la publicación editorial de Telegram y newsletter.
- **SPA por componentes:** React y TanStack Router forman el cliente web.

No se clasifica como MVC clásico. Tampoco implementa Arquitectura Limpia estricta: las capacidades están organizadas por función y comparten módulos técnicos en `supabase/functions/_shared`.

## Límites de confianza

1. El navegador utiliza únicamente la URL y clave publicable de Supabase.
2. Las Edge Functions validan usuarios o credenciales de servicio según la capacidad.
3. Los workers privilegiados usan `SUPABASE_SERVICE_ROLE_KEY` exclusivamente en el runtime.
4. Telegram, Gemini, Resend y R2 son servicios externos no confiables y se consumen con timeouts, validación y reintentos.
5. La API pública expone una proyección limitada y aplica rate limiting.

## Capacidades

| Capacidad | Componentes |
|---|---|
| Recolección | `report-orchestrator`, `report-worker`, módulos RSS |
| Temas | `topic-orchestrator`, `topic-worker` |
| Edición tecnológica | `tech-editorial-orchestrator`, `tech-editorial-worker` |
| Medios | `image-worker`, Cloudflare R2 |
| Promoción | `promotion-worker`, `editorial_backlog` |
| Distribución | `telegram-worker`, `newsletter-worker`, `delivery_outbox` |
| Programación | `schedule-dispatcher`, cron de Supabase |
| APIs | `public-api`, `admin-api`, `editorial-api` |
| Web | rutas React en `src/routes` |

## Modos de ejecución

- `shadow`: procesa y registra resultados sin activar todos los efectos productivos.
- `active`: habilita promoción y entrega cuando `PIPELINE_ACTIVE_ENABLED=true`.

Este control reduce el riesgo durante migraciones, pruebas y cambios de proveedores.
