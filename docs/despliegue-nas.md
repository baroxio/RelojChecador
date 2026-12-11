> **Nota (2026-12-11):** `checador.moba.mx` ya se sirve desde Cloudflare Pages (ver [`despliegue-cloudflare-pages.md`](despliegue-cloudflare-pages.md)). Lo de abajo describe el panel en el NAS, que queda como respaldo.

# Panel en tu NAS (con acceso desde fuera)

El panel son solo archivos estáticos (`docs/panel/`); los datos y el inicio de sesión siguen en Supabase. El NAS únicamente entrega esos archivos, y se actualiza con `git pull`.

## 1. Levantar el panel en el NAS
1. DSM > Container Manager (o Docker). SSH como administrador:
   ```bash
   cd /volume1/Docker/relojchecadorwhatsapp/deploy/nas
   docker compose up -d
   ```
2. Prueba en tu red: `http://IP-DEL-NAS:8095/panel/` debe mostrar la pantalla de acceso.
3. Para actualizar: `git pull` en la carpeta del repo. No hace falta reiniciar el contenedor.

## 2. Acceso desde fuera: dos caminos
**Instalar como app, usar el modo sin internet y el botón de ubicación exigen HTTPS con un dominio.** Con `http://` por IP solo carga la página.

### Camino A (recomendado): Cloudflare Tunnel, sin abrir puertos
No expones tu NAS ni tu IP: el NAS sale hacia Cloudflare y de ahí llega el tráfico.
1. Un dominio propio (con Cloudflare como DNS, plan gratuito).
2. Si ya tienes un túnel en el NAS (el nuestro es `moba-tunnel`, con config local), agrega una regla antes de la final `http_status:404` en su `config.yml` (aquí `/volume1/Docker/cloudflared/config.yml`):
   ```yaml
   - hostname: checador.moba.mx
     service: http://IP-DEL-NAS:8095
   ```
3. En Cloudflare > DNS, crea un CNAME `checador` (con proxy) hacia `ID-DEL-TUNEL.cfargotunnel.com` y reinicia el contenedor `cloudflared` (`docker restart cloudflared`).
4. En el NAS, levanta el panel: `cd deploy/nas && docker compose up -d`.
5. Cloudflare pone el certificado HTTPS. Tu router no se toca. El panel queda en `https://checador.moba.mx/panel/`.

### Camino B: DDNS de Synology + proxy inverso de DSM, abriendo el puerto 443
1. Panel de control > Acceso externo > DDNS: crea `tunombre.synology.me`.
2. Panel de control > Seguridad > Certificado: pide uno de Let's Encrypt para ese nombre.
3. Panel de control > Portal de inicio de sesión > Avanzado > Proxy inverso: origen `HTTPS tunombre.synology.me:443`, destino `HTTP localhost:8095`.
4. En el router: reenviar el puerto 443 al NAS. Activa en DSM el firewall y el bloqueo automático de IP (Seguridad > Protección).
5. No expongas el puerto de DSM (5000/5001) ni ningún otro servicio: solo el 443 hacia ese proxy.

## 3. Qué hace seguro este montaje
- El contenedor solo lee `docs/` (montaje `:ro`, sistema de archivos de solo lectura, sin privilegios) y solo acepta GET/HEAD.
- No hay claves en esos archivos: `config.js` tiene la URL de Supabase y la clave *publicable*, que ya es pública en GitHub Pages. La clave secreta y el token de WhatsApp viven solo como secretos de Supabase.
- Quien entra tiene que iniciar sesión en Supabase; los permisos los aplica la base de datos (RLS), no el NAS.

### Caché: por qué una versión nueva puede tardar en llegar
Cloudflare guarda en su caché los archivos estáticos (`.js`, `.css`, imágenes) y le dice al navegador que los conserve 4 horas. Si nginx no pide lo contrario, el panel nuevo tarda horas en verse aunque el NAS ya lo tenga. Por eso `deploy/nas/nginx.conf` manda `Cache-Control: no-cache` en todo el panel: Cloudflare y el navegador revalidan en cada carga y solo descargan lo que cambió (ETag).

- **Después de cambiar `nginx.conf`:** recarga nginx con `docker exec relojchecador-panel nginx -s reload` (o `docker compose restart` en `deploy/nas`).
- **Una sola vez:** en el panel de Cloudflare, *Caching → Configuration → Purge Everything*, para borrar las copias viejas que ya tiene.
- **Browser Cache TTL:** en *Caching → Configuration → Browser Cache TTL* elige **Respect Existing Headers**. Si está en otro valor (por ejemplo 4 horas), Cloudflare pisa el `no-cache` del NAS y le dice al navegador `max-age=14400`.
- **Para comprobarlo:** `curl -sI https://checador.moba.mx/panel/ui.js` debe mostrar `cache-control: no-cache` (y `cf-cache-status: REVALIDATED` o `DYNAMIC`, no `HIT` con `max-age`).

## 4. Qué cambia si usas otro dominio
- Nada en Supabase: el inicio de sesión es con correo y contraseña, sin redirecciones.
- La PWA instalada desde `panel.tudominio.com` es una app aparte de la instalada desde GitHub Pages (otro origen); tendrán que iniciar sesión por separado.
- Elige un solo sitio para que el personal instale la app y no mezcle los dos.
