<div align="center">

# HTB Cover Generator

**Portadas profesionales para tus writeups de HackTheBox, con un solo comando.**

Escribe el nombre de la máquina y obtén una imagen en alta resolución con su avatar, su dificultad y todos sus datos.

<img src="docs/img/portada.webp" alt="Portada de Poison: avatar, dificultad Medium, creador, sistema FreeBSD, fecha de lanzamiento, 30 puntos y valoración de 4.8" width="900">

### [➜ Usar la versión web](https://elcybercurioso.github.io/htbCover/) &nbsp;&nbsp; [➜ Instalar el script](#empieza-en-dos-minutos)

</div>

## Por qué usarlo

- **Ahorras tiempo.** Nada de buscar el avatar, copiar datos ni abrir un editor de imágenes: el script consulta HackTheBox y lo coloca todo.
- **Tus writeups comparten estilo.** Todas las portadas siguen el mismo diseño, con el color de cada dificultad.
- **Se ve nítida en cualquier sitio.** 2400×1350 píxeles por defecto y hasta 4800×2700, en proporción 16:9.
- **Se automatiza.** Un bucle de una línea genera las portadas de todas tus máquinas.

## Así quedan

| Easy | Medium |
|:---:|:---:|
| ![Portada de Blue, máquina Windows de dificultad Easy](docs/img/portada-easy.webp) | ![Portada de OpenKeyS, máquina OpenBSD de dificultad Medium con dos creadores](docs/img/portada-medium.webp) |
| **Hard** | **Insane** |
| ![Portada de Dump, máquina Linux de dificultad Hard](docs/img/portada-hard.webp) | ![Portada de Eloquia, máquina Windows de dificultad Insane](docs/img/portada-insane.webp) |

En [`examples/`](examples) tienes varias a tamaño real, tal como salen del script.

## Elige cómo usarlo

Hay dos versiones, con el mismo diseño de portada:

| | Versión web | Script de Python |
|---|---|---|
| **Ideal para** | Crear una portada ahora mismo | Generar muchas o integrarlo en tu flujo de trabajo |
| **Instalación** | Ninguna | Python y dos librerías |
| **Token de HackTheBox** | Opcional: incluye más de 560 máquinas | Necesario |
| **Datos** | Editables, con vista previa | Siempre los actuales de HackTheBox |
| **Extras** | Segundo diseño, portada en inglés y firma propia | Uso por lotes y desde otros scripts |

### Versión web

Busca la máquina, ajusta lo que quieras y descarga la imagen. Funciona también en el móvil.

<a href="https://elcybercurioso.github.io/htbCover/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/app-oscuro.webp">
    <img src="docs/img/app-claro.webp" alt="La versión web, con la portada de la máquina Dump a la izquierda y el formulario a la derecha" width="900">
  </picture>
</a>

**[Abrir la versión web](https://elcybercurioso.github.io/htbCover/)**, o visita [su repositorio](https://github.com/ElCyberCurioso/htbCover).

### Script de Python

Un comando y la portada queda guardada en tu carpeta:

<img src="docs/img/terminal.webp" alt="Terminal con la ejecución del script para la máquina Dump: encuentra la máquina, descarga el avatar y guarda dump_cover.png a 2400×1350" width="900">

## Empieza en dos minutos

Necesitas [Python](https://www.python.org/downloads/) 3.10 o superior y una cuenta de HackTheBox.

### 1. Instala el script

<details open>
<summary><b>Linux y macOS</b></summary>

```bash
git clone https://github.com/ElCyberCurioso/HTB-Cover-Generator.git
cd HTB-Cover-Generator
python3 -m venv venv
source venv/bin/activate
pip install requests Pillow
```
</details>

<details>
<summary><b>Windows (PowerShell)</b></summary>

```powershell
git clone https://github.com/ElCyberCurioso/HTB-Cover-Generator.git
cd HTB-Cover-Generator
pip install requests Pillow
```
</details>

¿No usas Git? Descarga el [ZIP del proyecto](https://github.com/ElCyberCurioso/HTB-Cover-Generator/archive/refs/heads/master.zip) y descomprímelo.

### 2. Consigue tu token

1. Inicia sesión en [app.hackthebox.com](https://app.hackthebox.com).
2. Entra en **Profile → Settings → App Tokens**.
3. Crea un token y cópialo.

Guárdalo en una variable para no escribirlo en cada comando. Dura hasta que cierres la terminal:

En Linux y macOS, ejecuta esto, pega el token (no se verá) y pulsa Intro:

```bash
read -rs HTB_TOKEN
```

En Windows:

```powershell
$env:HTB_TOKEN = Read-Host "Token de HTB"
```

### 3. Genera tu portada

En Linux y macOS:

```bash
python cover_generator.py Dump --token $HTB_TOKEN
```

En Windows:

```powershell
python cover_generator.py Dump --token $env:HTB_TOKEN
```

Ya tienes `dump_cover.png`. Para ponerla en un writeup en Markdown:

```markdown
![Dump](dump_cover.png)
```

## Qué incluye cada portada

| Elemento | Detalle |
|---|---|
| **Nombre** | Se reduce solo si es largo |
| **Avatar** | El oficial de la máquina, recortado en círculo sobre un halo del color de su dificultad |
| **Dificultad** | Easy, Medium, Hard o Insane, cada una con su color |
| **Creadores** | Uno o dos, tal como figuran en HackTheBox |
| **Sistema operativo** | Con icono para Windows, Linux, FreeBSD, OpenBSD y macOS |
| **Lanzamiento** | Fecha en español: `30 oct 2025` |
| **Puntos** | Los que otorga la máquina |
| **Valoración** | Nota y estrellas con relleno parcial: un 3.8 se ve como 3.8 |

## Más formas de usarlo

Los ejemplos son para Linux y macOS. En Windows, escribe `$env:HTB_TOKEN` en lugar de `$HTB_TOKEN`.

**Elegir dónde se guarda**

```bash
python cover_generator.py Dump --token $HTB_TOKEN --output portadas/dump.png
```

La carpeta tiene que existir.

**Cambiar el tamaño**

```bash
python cover_generator.py Dump --token $HTB_TOKEN --scale 4
```

**Generar varias de una vez**

```bash
for m in Blue Dump Eloquia; do python cover_generator.py "$m" --token "$HTB_TOKEN"; done
```

En Windows:

```powershell
foreach ($m in "Blue", "Dump", "Eloquia") { python cover_generator.py $m --token $env:HTB_TOKEN }
```

### Todas las opciones

| Opción | Para qué sirve | Por defecto |
|---|---|---|
| `máquina` | Nombre o ID numérico: `Dump`, `793` | Obligatorio |
| `--token`, `-t` | Tu token de HackTheBox | Obligatorio |
| `--output`, `-o` | Nombre y carpeta de la imagen | `<máquina>_cover.png` |
| `--scale`, `-s` | Tamaño, de `1` a `4` | `2` |

| `--scale` | Tamaño en píxeles | Recomendado para |
|:---:|:---:|---|
| `1` | 1200×675 | Webs y redes sociales |
| `2` | 2400×1350 | Writeups, blogs y repositorios |
| `3` | 3600×2025 | Presentaciones en pantalla grande |
| `4` | 4800×2700 | Impresión |

## Tu privacidad

El script habla directamente con HackTheBox, sin servidores intermedios. El token solo se envía a HackTheBox y no se guarda. Las portadas se generan en tu equipo.

## Preguntas frecuentes

<details>
<summary><b>¿Funciona con máquinas activas y retiradas?</b></summary>

Sí, con cualquiera que puedas ver con tu cuenta. La portada solo muestra los datos de su ficha, nunca pistas ni soluciones.
</details>

<details>
<summary><b>«Token inválido o expirado»</b></summary>

Crea un token nuevo en **Profile → Settings → App Tokens** y comprueba que lo has copiado entero.
</details>

<details>
<summary><b>«Máquina no encontrada»</b></summary>

Revisa cómo está escrito el nombre en HackTheBox, o usa el ID numérico de la máquina.
</details>

<details>
<summary><b>pip responde «externally-managed-environment»</b></summary>

Ocurre en Kali, Debian y Ubuntu recientes cuando se instala fuera de un entorno virtual. Crea y activa el entorno como en el [paso 1](#1-instala-el-script) y repite la instalación. Si falla al crearlo, instala antes el paquete `python3-venv`.
</details>

<details>
<summary><b>Ayer funcionaba y hoy dice «No module named requests»</b></summary>

En Linux y macOS hay que activar el entorno en cada terminal nueva: entra en la carpeta del proyecto y ejecuta `source venv/bin/activate`.
</details>

<details>
<summary><b>La portada sale con una letra en lugar del avatar</b></summary>

No se ha podido descargar la imagen de la máquina. Comprueba tu conexión y vuelve a ejecutar el comando.
</details>

<details>
<summary><b>¿Puedo tener la portada en inglés o con mi firma?</b></summary>

Sí, en la [versión web](https://elcybercurioso.github.io/htbCover/).
</details>

## Para desarrolladores

Todo el script está en [`cover_generator.py`](cover_generator.py). Las fuentes van en `fonts/` y, si falta alguna, se descarga sola la primera vez.

<details>
<summary><b>Añadir el icono de un sistema operativo</b></summary>

1. Guarda el PNG en `icons/`. Mejor cuadrado y con fondo transparente; el script lo ajusta al tamaño necesario.
2. Añade su entrada a `_OS_ICON_FILES`, en `cover_generator.py`.
3. Añade su condición en la función `os_icon()`.

Los sistemas sin icono muestran un círculo con su inicial. Si guardas un `icons/other.png`, se usará ese en su lugar.
</details>

<details>
<summary><b>Cambiar los colores</b></summary>

Están al principio de `cover_generator.py`. Los de dificultad, en `DIFFICULTY_COLORS`:

| Dificultad | Color |
|---|---|
| Easy | `#94D457` |
| Medium | `#FF9500` |
| Hard | `#FF4141` |
| Insane | `#E1E1D7` |
</details>

¿Has encontrado un fallo o tienes una idea? [Abre una incidencia](https://github.com/ElCyberCurioso/HTB-Cover-Generator/issues).

---

<div align="center">
<sub>Proyecto de la comunidad, sin relación oficial con Hack The Box. El nombre, los datos y los avatares de las máquinas pertenecen a sus propietarios.<br>Tipografía Poppins, con licencia SIL OFL.</sub>
</div>
