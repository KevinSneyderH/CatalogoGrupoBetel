# Catálogo Grupo Empresarial Betel

Catálogo comercial digital de **Grupo Empresarial Betel S.A.S**, diseñado respetando la identidad visual corporativa (`#0b3178`, `#0a61a6`, `#ea231c`) y su logotipo oficial.

**URL en producción:** [https://catalogo.supermercadobetel.co](https://catalogo.supermercadobetel.co)  
**Panel de administración (acceso directo):** `https://catalogo.supermercadobetel.co/admin.html`

## Características

- Catálogo público responsive con buscador de marcas y vistas por marca (`#marca/<slug>`).
- **Visor lightbox con zoom y arrastre:**
  - Botones `−` / `100%` / `+`.
  - Rueda del mouse (zoom hacia el cursor).
  - Doble clic (PC) o doble toque (móvil).
  - Pellizco con dos dedos en móvil.
  - Arrastre cuando la imagen está ampliada y deslizamiento lateral para cambiar de hoja sin zoom.
  - Atajos de teclado: `+`, `-`, `0`, `←`, `→` y `Esc`.
- **Panel Admin protegido con contraseña (`admin.html` + `api.php`):**
  - Primera vez: solicita crear la contraseña de administrador en el servidor (`data/.admin.php`, ignorado por Git y bloqueado por `.htaccess`).
  - Permite editar configuración general (nombre/subtítulo), cambiar los 2 banners principales y **agregar, editar, reordenar o eliminar marcas y hojas del catálogo** en tiempo real.
  - Optimización automática de imágenes a WebP antes de subirlas y nombres únicos con marca de tiempo para evitar caché antigua en el CDN.
  - Descarga de respaldo en JSON (`Respaldo`).

## Estructura

- `index.html`, `styles.css`, `app.js` — Sitio público.
- `admin.html`, `admin.css`, `admin.js` — Panel de administración.
- `api.php` — API PHP 8.3 (autenticación por sesión, CSRF, límite de intentos de login, subida segura y guardado atómico).
- `.htaccess` — Protección de archivos sensibles y control de caché.
- `data/catalog.json` / `data/catalog.js` — Datos vivos y respaldo estático.
- `assets/` — Logotipo oficial, banners, logotipos de marca y hojas en WebP.
