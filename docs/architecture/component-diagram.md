# Diagrama de componentes

```mermaid
flowchart TB
    subgraph clients["Clientes"]
        browser["Dashboard web"]
        apiConsumer["Consumidores API / RSS"]
        telegramUser["Usuarios de Telegram"]
    end

    subgraph hosting["Capa web"]
        spa["React + TanStack Router"]
        proxy["Vercel rewrites / Cloudflare Assets"]
    end

    subgraph backend["Supabase Edge Functions"]
        publicApi["public-api"]
        adminApi["admin-api"]
        editorialApi["editorial-api"]
        scheduler["schedule-dispatcher"]
        orchestrators["report/topic/editorial orchestrators"]
        workers["report/topic/editorial/image/promotion workers"]
        delivery["telegram/newsletter workers"]
    end

    subgraph data["Persistencia"]
        postgres[("PostgreSQL + RLS")]
        queue[("pipeline_jobs")]
        outbox[("delivery_outbox")]
        r2[("Cloudflare R2")]
    end

    subgraph providers["Proveedores"]
        rss["RSS / fuentes"]
        ai["Google Gemini"]
        telegram["Telegram Bot API"]
        resend["Resend"]
    end

    browser --> spa --> adminApi
    spa --> editorialApi
    apiConsumer --> proxy --> publicApi
    scheduler --> orchestrators --> queue --> workers
    rss --> workers
    workers --> ai
    workers --> postgres
    workers --> r2
    workers --> outbox --> delivery
    delivery --> telegram --> telegramUser
    delivery --> resend
    publicApi --> postgres
    adminApi --> postgres
    editorialApi --> postgres
```
