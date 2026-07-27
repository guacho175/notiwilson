# Entorno local

## Requisitos

- Node.js 22.13 o superior.
- npm 10 o superior.
- Supabase CLI.
- Docker compatible con Supabase local.

## Aplicación web

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Configura al menos:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_LOCAL_ANON_KEY
VITE_SUPABASE_PROJECT_ID=local
```

## Supabase

```bash
supabase start
supabase db reset
supabase functions serve --env-file .env.local
```

No uses secretos productivos en desarrollo. Mantén `PIPELINE_ACTIVE_ENABLED=false` y `DELIVERY_MODE=shadow`.

## Verificación

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
