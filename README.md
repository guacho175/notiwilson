# NotiWilson

[![MIT License](https://img.shields.io/badge/license-MIT-2563eb.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-20232a.svg?logo=react&logoColor=61dafb)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Edge%20Functions-3ecf8e.svg?logo=supabase&logoColor=white)](https://supabase.com/)
[![Cloudflare R2](https://img.shields.io/badge/Cloudflare-R2-f38020.svg?logo=cloudflare&logoColor=white)](https://www.cloudflare.com/developer-platform/products/r2/)

**NotiWilson** es una plataforma autónoma de curación de noticias tecnológicas. Recolecta fuentes RSS, clasifica y enriquece contenido con IA, gestiona un flujo editorial durable, almacena imágenes en Cloudflare R2 y distribuye publicaciones mediante un dashboard web, Telegram, newsletter y una API pública.

Sitio en producción: [notiwilson.orbynexdigital.cl](https://notiwilson.orbynexdigital.cl)

> Este repositorio es una edición pública saneada. No contiene credenciales, logs productivos, exports de base de datos ni el historial privado de desarrollo.

## Valor del proyecto

- Automatiza el ciclo completo desde la detección de una noticia hasta su publicación.
- Separa recolección, enriquecimiento, edición, imágenes y entrega mediante trabajos durables.
- Tolera reintentos y ejecuciones repetidas con claves de idempotencia, colas y outbox.
- Combina una experiencia editorial autenticada con endpoints públicos paginados.
- Mantiene secretos privilegiados en el backend y aplica RLS en PostgreSQL.
- Permite ejecutar pipelines en modo `shadow` antes de activar efectos productivos.

## Arquitectura

La implementación combina una **SPA basada en componentes**, un backend **serverless/BaaS** y un pipeline **orientado a eventos**. No es MVC clásico: el frontend, las Edge Functions y PostgreSQL se despliegan de forma independiente y se comunican mediante HTTP, tablas de cola y eventos programados.

```mermaid
flowchart LR
    reader["Lectores y editores"]
    web["Dashboard React + TanStack Router"]
    hosting["Vercel / Cloudflare Assets"]

    subgraph external["Servicios externos"]
        feeds["RSS y APIs de noticias"]
        gemini["Google Gemini"]
        telegram["Telegram Bot API"]
        resend["Resend"]
    end

    subgraph supabase["Supabase"]
        auth["Auth + RLS"]
        api["Public / Admin / Editorial APIs"]
        scheduler["Scheduler"]
        orchestrators["Orquestadores"]
        workers["Workers especializados"]
        db[("PostgreSQL")]
        queue[("pipeline_jobs")]
        outbox[("delivery_outbox")]
    end

    r2[("Cloudflare R2")]

    reader --> hosting --> web
    web --> auth
    web --> api
    scheduler --> orchestrators
    orchestrators --> queue
    queue --> workers
    feeds --> workers
    workers --> gemini
    workers --> db
    workers --> r2
    workers --> outbox
    outbox --> telegram
    outbox --> resend
    api --> db
    api --> reader
    r2 --> web
```

### Flujo de una noticia

```mermaid
flowchart TD
    collect["1. Recolección RSS"] --> normalize["2. Normalización y deduplicación"]
    normalize --> classify["3. Clasificación y resumen con IA"]
    classify --> candidates[("sent_items / pipeline_items")]
    candidates --> editorial["4. Curación editorial automática o asistida"]
    editorial --> backlog[("editorial_backlog")]
    backlog --> image["5. Búsqueda, validación y carga de imagen"]
    image --> r2[("Cloudflare R2")]
    r2 --> promote["6. Promoción a contenido publicable"]
    promote --> outbox[("delivery_outbox")]
    outbox --> telegram["7a. Telegram"]
    outbox --> newsletter["7b. Newsletter"]
    promote --> publicApi["7c. API pública y dashboard"]

    classify -. "error recuperable" .-> retry["Retry con backoff"]
    image -. "sin imagen válida" .-> retry
    outbox -. "entrega fallida" .-> retry
    retry --> classify
```

La documentación ampliada está en [docs/architecture](docs/architecture/overview.md).

## Stack tecnológico

| Capa | Tecnologías | Responsabilidad |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, TanStack Router/Query | Dashboard, autenticación, lector, métricas y panel editorial |
| UI | Tailwind CSS, Radix UI, Recharts, Framer Motion | Diseño, accesibilidad, gráficos e interacción |
| Backend | Supabase Edge Functions, Deno | APIs, orquestadores, workers e integraciones |
| Datos | PostgreSQL, Supabase Auth, RLS | Persistencia, identidad y control de acceso |
| Procesamiento | Google Gemini, RSS | Clasificación, resúmenes, señales y enriquecimiento |
| Imágenes | Cloudflare R2 | Almacenamiento S3-compatible y entrega pública |
| Distribución | Telegram Bot API, Resend | Mensajería y newsletter |
| Hosting | Vercel o Cloudflare Workers Assets | Entrega de la SPA |

## Casos de uso

- Consultar un feed tecnológico curado y paginado.
- Leer noticias individuales y resúmenes diarios.
- Ejecutar pipelines manuales en modo `shadow` o `active`.
- Administrar categorías, alertas y preferencias de entrega.
- Revisar métricas de fuentes, categorías y ejecuciones.
- Configurar un bot personal de Telegram.
- Crear y revisar artículos desde el asistente editorial.
- Publicar RSS, sitemap y API pública para consumidores externos.

## Estructura

```text
notiwilson/
├── src/                         # SPA, rutas, UI e integración cliente
├── supabase/
│   ├── functions/               # APIs, orquestadores y workers
│   └── migrations/              # Esquema, RLS, colas y funciones SQL
├── scripts/                     # Pruebas R2 y utilidad de migración
├── public/                      # Assets públicos
├── docs/                        # Arquitectura, desarrollo y operación
├── .env.example                 # Contrato de configuración sin secretos
└── LICENSE                      # MIT
```

## Inicio rápido

### Requisitos

- Node.js `22.13+`.
- npm `10+`.
- Un proyecto Supabase para ejecutar el backend.
- Supabase CLI para migraciones y Edge Functions.

### Frontend

```bash
git clone https://github.com/guacho175/notiwilson.git
cd notiwilson
npm ci
cp .env.example .env.local
npm run dev
```

En PowerShell:

```powershell
Copy-Item .env.example .env.local
npm run dev
```

Variables mínimas del cliente:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
VITE_SUPABASE_PROJECT_ID=YOUR_PROJECT_REF
```

Solo variables con prefijo `VITE_` llegan al navegador. Nunca uses ese prefijo para `SUPABASE_SERVICE_ROLE_KEY`, tokens de Telegram, claves de IA o credenciales R2.

### Backend local

```bash
supabase start
supabase db reset
supabase functions serve
```

Configura los secretos del backend desde un archivo local que no esté versionado:

```bash
supabase secrets set --env-file .env.local
```

Consulta la clasificación completa de variables en [Gestión de secretos](docs/security/secrets-management.md).

## Comandos

```bash
npm run dev        # Servidor local
npm run lint       # ESLint
npm run typecheck  # TypeScript sin emitir archivos
npm test           # Pruebas unitarias de almacenamiento R2
npm run build      # Build de producción
npm run preview    # Vista previa del build
```

## Despliegue

- La SPA puede desplegarse en Vercel o Cloudflare Workers Assets.
- PostgreSQL, Auth y Edge Functions se despliegan en Supabase.
- R2 requiere un bucket y credenciales S3 limitadas al bucket.
- Telegram, Gemini y Resend se configuran únicamente como secretos del backend.
- Activa `PIPELINE_ACTIVE_ENABLED=true` solo después de validar ejecuciones `shadow`.

La guía detallada está en [docs/operations/deployment.md](docs/operations/deployment.md).

## Seguridad

- Los workers internos exigen credenciales de servicio.
- Las tablas internas usan RLS y revocación explícita para roles públicos.
- Las funciones privilegiadas fijan `search_path`.
- La API pública aplica rate limiting.
- Las credenciales reales no forman parte del repositorio.

Antes de desplegar un fork, revisa todas las migraciones y reemplaza los endpoints públicos específicos de la instancia de demostración.

## Licencia

Distribuido bajo la [licencia MIT](LICENSE).
