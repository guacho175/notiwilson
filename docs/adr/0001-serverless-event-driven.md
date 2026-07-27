# ADR-0001: arquitectura serverless orientada a eventos

- Estado: Aceptada
- Fecha: 2026-07-27

## Contexto

El sistema debe recolectar fuentes, ejecutar IA, manejar imágenes y entregar contenido en varios canales sin mantener servidores dedicados. Cada etapa tiene distinta latencia, cuota y probabilidad de fallo.

## Decisión

Usar Supabase como BaaS y Edge Runtime, con PostgreSQL como fuente de verdad. Los orquestadores registran ejecuciones y crean trabajos durables; workers especializados reclaman esos trabajos. Las entregas externas se desacoplan mediante un outbox.

## Consecuencias

### Positivas

- Operación con infraestructura administrada.
- Escalado independiente por capacidad.
- Reintentos e idempotencia observables.
- RLS, Auth y datos en una plataforma coherente.

### Negativas

- Dependencia significativa de Supabase.
- Más estados intermedios que en un flujo síncrono.
- Necesidad de controlar cuotas y llamadas recursivas.
- Pruebas de integración requieren servicios externos o dobles.

## Alternativas descartadas

- Backend monolítico con cron en un servidor propio.
- Ejecución síncrona completa desde una sola función.
- Publicación directa sin cola ni outbox.
