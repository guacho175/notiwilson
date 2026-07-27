# Gestión de secretos

## Variables públicas

Estas variables se incorporan al bundle del navegador:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_PROJECT_ID`
- `VITE_ADMIN_USERNAME`
- `VITE_ADMIN_EMAIL`

La clave publicable no reemplaza RLS. Toda tabla accesible desde el cliente debe tener políticas explícitas.
Los identificadores administrativos solo adaptan la interfaz: la autorización real
se valida en el backend contra `admin_users`.

## Variables privadas

Nunca deben usar el prefijo `VITE_`:

- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_GENERATIVE_AI_KEY*`
- `TELEGRAM_API_KEY`
- `RESEND_API_KEY`
- `BOT_TOKEN_ENCRYPTION_KEY`
- `CRON_SECRET`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`

## Reglas operativas

1. No guardar valores reales en Git, documentación, migraciones o logs.
2. Usar secretos administrados por Supabase, Vercel o Cloudflare.
3. Separar credenciales de desarrollo, staging y producción.
4. Aplicar privilegio mínimo y rotación periódica.
5. Revocar inmediatamente una credencial expuesta; eliminarla de Git no la invalida.
6. Escanear el árbol y el historial antes de publicar.
7. No copiar logs ni exports productivos a `docs`.

## Archivo local

Parte siempre de `.env.example`:

```bash
cp .env.example .env.local
```

`.env.local` está ignorado y no debe forzarse con `git add -f`.
