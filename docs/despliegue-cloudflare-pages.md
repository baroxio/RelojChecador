# Panel en Cloudflare Pages

**Estado (2026-12-11): publicado.** Proyecto `relojchecador` (`relojchecador-71q.pages.dev`), dominio `checador.moba.mx` activo. El CNAME `checador` antes apuntaba al túnel (`75861061-55bb-4fc3-b632-c8f552a1c1cd.cfargotunnel.com`); para volver al NAS se restaura ese valor con proxy. El contenedor del NAS queda como respaldo.

El panel (archivos estáticos de `docs/`) se publica en Cloudflare Pages para no depender del NAS. La base, el login, los archivos y las funciones siguen en Supabase; el panel solo habla con Supabase desde el navegador.

## Qué ya está listo en el repo
- `docs/_headers`: los mismos encabezados que pone nginx (sin caché, seguridad y `camera=(self)` para la cámara del kárdex).
- La estructura no cambia: `docs/index.html` es la raíz y el panel sigue en `/panel/`. El service worker y las rutas funcionan igual.

## Pasos (los hace el dueño de la cuenta de Cloudflare)
1. Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**; autorizar el repositorio `baroxio/RelojChecador`.
2. Rama de producción: `main`. **Framework preset:** ninguno. **Build command:** vacío. **Build output directory:** `docs`.
3. Esperar el primer despliegue y abrir la URL temporal (`…pages.dev/panel/`). Probar: iniciar sesión, Hoy, Historial, Kárdex y la cámara.
4. Cuando todo funcione: en el proyecto de Pages → **Custom domains** → agregar `checador.moba.mx`. Cloudflare cambia el DNS y crea el certificado. Antes hay que **quitar** el registro CNAME `checador` que apunta al túnel, y la regla del túnel en `/volume1/Docker/cloudflared/config.yml` ya no hará falta.
5. Con el dominio funcionando, apagar el contenedor del NAS (`docker compose down` en `deploy/nas`) o dejarlo como respaldo.

## Después
- Cada `git push` a `main` publica solo (1–2 minutos). Seguir subiendo `VERSION` en `docs/panel/sw.js`.
- Volver a una versión anterior: en Pages → **Deployments** → **Rollback**.
- La política de privacidad sigue publicada en GitHub Pages; no se desactiva mientras Meta use esa dirección.
