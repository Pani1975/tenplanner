---
name: verify
description: Comprueba Ten Planner de principio a fin en un navegador real (registro, confirmación del correo en otro dispositivo, entrar, crear una sesión e impartirla) con datos inventados. Úsala después de cambiar algo que vea el usuario, la sesión, proxy.ts, la API o la base de datos, y antes de abrir un PR.
---

# Verificar Ten Planner

```bash
pnpm install
pnpm verify
```

Tarda alrededor de un minuto. Sale con código 0 si todo va bien; si no, dice qué paso falla, en qué página y el registro de la web. Las capturas de cada paso quedan en `node_modules/.cache/verify/`: ábrelas, porque un paso puede pasar y verse mal.

## Qué usa

- Base de datos en memoria (PGlite) con todas las migraciones de `db/migrations`.
- Un sustituto de Supabase Auth, con la confirmación por correo activada.
- `next dev` en `http://localhost:3199` y el Chrome o Edge ya instalado.

No lee claves ni toca datos reales: vacía las variables de `.env.example` y bloquea en el navegador lo que no sea la web local. **No lo apuntes a producción ni a la base de pruebas.**

## Opciones

- `VERIFY_HEADED=1`: ver el navegador.
- `VERIFY_CHROME=<ruta>`: otro ejecutable de Chrome.
- `VERIFY_WEB_PORT`, `VERIFY_DB_PORT`, `VERIFY_AUTH_PORT`: otros puertos.

## Si falla

1. Cierra antes tu `pnpm dev`: Next no deja dos a la vez en la misma carpeta.
2. Mira la captura y el registro. Arregla la causa en la aplicación; cambia el recorrido solo si la pantalla ha cambiado a propósito.
3. Un 403 en todos los envíos suele ser el origen: usa `localhost`, no `127.0.0.1`.
4. «column … does not exist»: falta una migración para algo añadido en `db/schema.ts`.

## Al cambiar otra parte de la web

Añade un `paso(...)` en `scripts/verify.mjs` con lo que haría el usuario y una comprobación en la base de datos. Toma los textos de `messages/es.json`.

## Qué no cubre

Entrar con Google, el envío real de correos y sus plantillas, subir archivos, el asistente con IA, clubes, jugadores y torneos.
