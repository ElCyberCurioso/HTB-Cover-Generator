# HTB Cover Generator (web)

Versión web de [`cover_generator.py`](https://github.com/ElCyberCurioso/HTB-Cover-Generator). Genera la misma portada de 1200×675 en el navegador, con vista previa en vivo. Es una página estática, sin dependencias ni compilación.

## Publicar en GitHub Pages

La página está en la raíz de esta carpeta y usa rutas relativas, así que funciona en cualquier dirección.

**Desde el repositorio actual.** GitHub Pages no puede publicar una subcarpeta con otro nombre que no sea `docs`, así que se envía esta carpeta a la rama `gh-pages`. Con los cambios ya en un commit, desde la raíz del proyecto:

```bash
git subtree push --prefix htbCover origin gh-pages
```

Después, en GitHub: **Settings → Pages → Deploy from a branch → `gh-pages` / `(root)`**. Repite el comando para publicar cada cambio.

**En un repositorio propio.** Sube el contenido de esta carpeta a la raíz y elige `main` / `(root)` en la misma pantalla.

## Probar en local

Los módulos de JavaScript no se cargan al abrir `index.html` con doble clic. Hace falta un servidor:

```bash
python -m http.server 8000
```

Abre <http://localhost:8000>.

## Traer los datos de una máquina

El script original consulta la API de HackTheBox directamente. Una web no puede hacerlo: la API solo acepta peticiones de navegador que vengan de `app.hackthebox.com` (CORS). Hay tres formas de rellenar la portada:

1. **A mano.** Escribe los datos y suelta, pega o elige el avatar.
2. **Con un comando.** Escribe el nombre de la máquina, copia el comando para PowerShell o para Linux/macOS y ejecútalo. Pide el token en tu terminal y crea un `.json` con los datos y el avatar, que sueltas en la página.
3. **Con tu propio proxy.** Escribes nombre y token en la página y los datos llegan solos, como en el script.

El token se crea en HackTheBox: **Profile → Settings → App Tokens**.

### Montar el proxy (opcional)

`proxy/worker.js` es un Cloudflare Worker que reenvía solo dos rutas de lectura (máquina y avatar) y no guarda el token.

1. En el panel de Cloudflare, crea un Worker y pega el contenido de `proxy/worker.js`.
2. Cambia `ALLOWED_ORIGINS` por el origen de tu página, sin ruta: `https://usuario.github.io`.
3. Despliégalo y copia su dirección en **Traer los datos de HackTheBox → Proxy propio**.

Usa solo un proxy que controles tú: el token pasa por él.

## Qué añade respecto al script

- Vista previa que es la propia imagen final.
- Edición de todos los campos, también sin token ni cuenta.
- Avatar desde un fichero, arrastrando o con Ctrl+V. Se recorta al centro en lugar de deformarse.
- Descarga a 1200×675 o 2400×1350, copia de la imagen y del Markdown para el writeup.
- Portada en español o inglés, cuatro formatos de fecha y pie personalizable para firmar.
- Borrador guardado en el navegador y opción de deshacer al cambiar de máquina.
- Los nombres muy largos se reducen hasta caber en el panel.

Con las opciones por defecto, posiciones y colores son los del script. El suavizado de las letras cambia ligeramente porque lo hace el navegador y no Pillow, y puede mover alguna letra uno o dos píxeles.

## Privacidad

La portada se genera en tu equipo. El token no se guarda: solo vive en la página abierta y solo se envía a tu proxy. En `localStorage` quedan el borrador y la dirección del proxy.

## Estructura

```
htbCover/
├── index.html
├── css/style.css
├── js/
│   ├── app.js        # Formulario, importación y descarga
│   ├── cover.js      # Dibujo de la portada (port de generate_cover)
│   └── machine.js    # Datos, formatos y comandos
├── fonts/            # Poppins (licencia SIL OFL)
├── icons/            # Iconos de sistemas operativos
├── samples/          # Avatares de los ejemplos
├── proxy/worker.js   # Proxy opcional
└── tests/            # node --test
```

Para añadir un sistema operativo, pon su PNG en `icons/`, añádelo a `osKey()` en `js/machine.js` y a `OS_NAMES` en `js/app.js`, y crea su botón en `index.html`.
