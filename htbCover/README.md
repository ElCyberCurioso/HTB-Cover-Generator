# HTB Cover Generator (web)

Versión web de [`cover_generator.py`](https://github.com/ElCyberCurioso/HTB-Cover-Generator). Genera la misma portada en el navegador, con vista previa en vivo y dos diseños a elegir. Es una página estática, sin dependencias ni compilación.

## Diseños

- **Tarjetas** (por defecto): el de la versión actual del script. Muestra también quién creó la máquina y sale a 2400×1350.
- **Clásico**: el de la primera versión del script. Sale a 1200×675.

Al cambiar de diseño se ajustan el tamaño y el formato de la fecha a los de cada versión; ambos se pueden cambiar después. La web recuerda el último diseño usado.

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

El script original consulta la API de HackTheBox directamente. Una web no puede hacerlo ni con un token válido: la API solo acepta peticiones de navegador que vengan de `app.hackthebox.com` (CORS). Hay cuatro formas de rellenar la portada:

1. **En directo, con tu token.** Es lo más parecido al script: pones el token en **Conectar con HackTheBox** y cada búsqueda consulta la API al momento. Necesita un proxy tuyo, que se monta una vez (ver abajo).
2. **Con el catálogo.** Sin token, el buscador usa los datos guardados en `data/`. Hay que crearlo y actualizarlo (ver abajo).
3. **Con un comando.** Escribe el nombre de la máquina, copia el comando para PowerShell o para Linux/macOS y ejecútalo. Pide el token en tu terminal y crea un `.json` que sueltas en la página. El avatar se descarga solo.
4. **A mano.** Escribe los datos y suelta, pega o elige el avatar.

El token se crea en HackTheBox: **Profile → Settings → App Tokens**.

### Crear y actualizar el catálogo

`tools/update_catalog.py` consulta la API en tu equipo, igual que el script original, y guarda los datos en `data/`. Necesita `requests` y `Pillow`, como el script. Desde esta carpeta:

```bash
python tools/update_catalog.py              # todas las máquinas
python tools/update_catalog.py Principal    # solo una, por ejemplo al salir
```

Pide el token por teclado (o lo lee de `HTB_TOKEN`) y no lo guarda. Después haz un commit de `data/` y vuelve a publicar.

El creador solo viene en la ficha de cada máquina, no en el listado. Por eso la primera vez se consulta una ficha por máquina y tarda más; las siguientes solo piden las que falten. Las máquinas de un catálogo anterior salen sin creador hasta que se actualice.

El catálogo es público, como el resto de la página: contiene nombre, sistema, dificultad, fecha, puntos, valoración, creador y avatar de cada máquina.

### Montar el proxy

`proxy/worker.js` es un Cloudflare Worker que reenvía solo la consulta de una máquina y no guarda el token. El avatar no pasa por él: se carga del CDN público de HackTheBox.

1. En el panel de Cloudflare, crea un Worker y pega el contenido de `proxy/worker.js`.
2. Revisa `ALLOWED_ORIGINS`: tiene que contener el origen de tu página, sin ruta (`https://usuario.github.io`). Para probar en local, añade también `http://localhost:8000`.
3. Despliégalo y copia su dirección en `PROXY_URL`, dentro de `js/config.js`. Así la web solo pide el token.

Si dejas `PROXY_URL` vacío, cada persona puede escribir la dirección de su propio proxy en la web. El token pasa por el proxy, así que usa solo uno que controles. Si pones el tuyo en una página pública, los tokens de quienes la usen pasarán por tu Worker; la web les indica a qué dirección se envían.

## Qué añade respecto al script

- Búsqueda por nombre o ID: en directo con tu token o, sin él, en el catálogo.
- Vista previa que es la propia imagen final.
- Edición de todos los campos, también sin token ni cuenta.
- Avatar desde un fichero, arrastrando o con Ctrl+V. Se recorta al centro en lugar de deformarse.
- Dos diseños de portada, con el mismo formulario.
- Descarga de 1200×675 a 4800×2700, copia de la imagen y del Markdown para el writeup.
- Portada en español o inglés, varios formatos de fecha y pie personalizable para firmar.
- Borrador guardado en el navegador y opción de deshacer al cambiar de máquina.
- Los nombres muy largos se reducen hasta caber en el panel.

Con las opciones por defecto, posiciones y colores son los del script. El suavizado de las letras cambia ligeramente porque lo hace el navegador y no Pillow, y puede mover alguna letra uno o dos píxeles. El grano del diseño de tarjetas es siempre el mismo, así que la descarga coincide con la vista previa.

## Privacidad

La portada se genera en tu equipo. El token no se guarda: solo vive en la página abierta y solo se envía al proxy. Al traer una máquina, el avatar se pide al CDN de HackTheBox. En `localStorage` quedan el borrador y la dirección del proxy.

## Estructura

```
htbCover/
├── index.html
├── css/style.css
├── js/
│   ├── app.js              # Formulario, importación y descarga
│   ├── config.js           # Dirección de tu proxy
│   ├── cover.js            # Prepara el canvas y elige el diseño
│   ├── design-cards.js     # Diseño de tarjetas
│   ├── design-classic.js   # Diseño clásico
│   ├── drawing.js          # Piezas comunes a los dos
│   └── machine.js          # Datos, formatos y comandos
├── fonts/            # Poppins (licencia SIL OFL)
├── icons/            # Iconos de sistemas operativos
├── data/             # Catálogo de máquinas y avatares
├── tools/            # Script que crea el catálogo
├── proxy/worker.js   # Proxy opcional
└── tests/            # node --test  /  python -m unittest discover tests
```

Para añadir un diseño, crea su módulo y regístralo en `DESIGNS` (`js/cover.js`), y añade su botón en `index.html`.

Para añadir un sistema operativo, pon su PNG en `icons/`, añádelo a `osKey()` en `js/machine.js` y a `OS_NAMES` en `js/app.js`, y crea su botón en `index.html`.
