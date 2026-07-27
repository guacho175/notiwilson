# Flujo de datos de una noticia

## Flujo principal

```mermaid
sequenceDiagram
    autonumber
    participant S as Scheduler
    participant O as Orchestrator
    participant Q as pipeline_jobs
    participant W as Report Worker
    participant F as Fuentes RSS
    participant AI as Gemini
    participant DB as PostgreSQL
    participant E as Editorial Worker
    participant I as Image Worker
    participant R2 as Cloudflare R2
    participant P as Promotion Worker
    participant D as delivery_outbox
    participant T as Telegram / Newsletter

    S->>O: iniciar slot e indicar modo
    O->>DB: crear pipeline_run idempotente
    O->>Q: encolar tech-rss
    W->>Q: reclamar trabajo
    W->>F: descargar y normalizar feeds
    W->>AI: clasificar, resumir y puntuar
    W->>DB: guardar candidatos deduplicados
    E->>DB: seleccionar candidatos
    E->>AI: generar pieza editorial
    E->>DB: actualizar editorial_backlog
    I->>DB: reclamar pieza sin imagen
    I->>R2: validar y almacenar imagen
    I->>DB: persistir metadata de imagen
    P->>DB: promover contenido publicable
    P->>D: crear entregas idempotentes
    D->>T: publicar
    T-->>D: resultado de entrega
```

## Controles

- `content_hash` y claves únicas evitan duplicados.
- Las claves de idempotencia evitan repetir una ejecución del mismo slot.
- Los workers reclaman trabajos con bloqueo y registran intentos.
- Los fallos recuperables vuelven a cola con backoff.
- El outbox conserva el estado de cada canal.
- Las imágenes se validan por firma y MIME antes de cargarlas.
- El modo `shadow` permite comparar resultados antes de publicar.
