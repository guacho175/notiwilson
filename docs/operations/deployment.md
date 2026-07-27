# Despliegue

## 1. Supabase

1. Crea o selecciona un proyecto.
2. Vincula el checkout con `supabase link`.
3. Revisa las migraciones antes de ejecutar `supabase db push`.
4. Configura secretos con `supabase secrets set`.
5. Despliega las Edge Functions requeridas.
6. Comprueba que `verify_jwt` coincide con el modelo de autenticación de cada función.

Las funciones públicas (`public-api` y suscripciones) validan y limitan solicitudes dentro del handler. Las funciones internas requieren identidad o credenciales de servicio.

## 2. Cloudflare R2

1. Crea un bucket privado.
2. Genera credenciales limitadas a ese bucket.
3. Configura un dominio público o CDN para lectura.
4. Define `R2_ENDPOINT` y `R2_PUBLIC_BASE_URL`.
5. Ejecuta las pruebas antes de migrar imágenes.

## 3. Frontend

### Vercel

- Build command: `npm run build`
- Output: `dist`
- Variables públicas: únicamente `VITE_SUPABASE_*`
- Configura el dominio `notiwilson.orbynexdigital.cl`.

### Cloudflare Workers Assets

```bash
npm run build
npx wrangler deploy
```

El archivo `wrangler.jsonc` publica `dist` como una SPA.

## 4. Proveedores

- Telegram: token del bot y chat/canales autorizados.
- Gemini: claves de proyectos separados cuando se necesite aislamiento de cuota.
- Resend: API key y remitente verificado.

## 5. Activación

1. Despliega con `DELIVERY_MODE=shadow`.
2. Ejecuta un slot manual.
3. Revisa `pipeline_runs`, trabajos, imágenes y outbox.
4. Prueba cada canal con un destino controlado.
5. Activa `PIPELINE_ACTIVE_ENABLED=true`.
6. Habilita cron únicamente después de observar una ejecución completa.
