#!/usr/bin/env python3
"""
HTB Machine Cover Generator
Genera una portada visual con la información de una máquina de HackTheBox.

Uso:
    python3 cover_generator.py <nombre_maquina> --token <tu_api_token>
    python3 cover_generator.py <nombre_maquina> --token <tu_api_token> --output portada.png
    python3 cover_generator.py <nombre_maquina> --token <tu_api_token> --scale 3

Obtén tu API token en: https://app.hackthebox.com/profile/settings -> API Key
"""

import argparse
import io
import math
import os
import sys
from datetime import datetime

import requests
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

# ─── Configuración ────────────────────────────────────────────────────────────

HTB_API_BASE      = "https://labs.hackthebox.com/api/v4"
HTB_CDN           = "https://cdn.services-k8s.prod.aws.htb.systems"
HTB_AVATAR_CDN    = HTB_CDN + "/content/machines/avatar/{filename}"
HTB_AVATAR_S3     ="https://htb-mp-prod-public-storage.s3.eu-central-1.amazonaws.com/avatars/{filename}"
HTB_AVATAR_WWW    = "https://www.hackthebox.com"   # fallback

# Tamaño lógico del diseño (16:9). La imagen final mide CANVAS_W*scale × CANVAS_H*scale.
CANVAS_W, CANVAS_H = 1200, 675
DEFAULT_SCALE      = 2      # 2400×1350 por defecto
SUPERSAMPLE        = 2      # factor extra de render para antialiasing global

# Paleta de colores HTB
COLOR_BG_TOP     = (10,  14,  22)
COLOR_BG_BOT     = (17,  25,  39)
COLOR_PANEL      = (17,  26,  40)
COLOR_GREEN      = (159, 239,   0)   # verde HTB
COLOR_WHITE      = (240, 242, 245)
COLOR_GREY       = (138, 148, 165)
COLOR_GREY_DARK  = (95,  106, 124)
COLOR_BORDER     = (38,  54,  76)
COLOR_STAR       = (255, 196,  30)
COLOR_STAR_EMPTY = (48,  60,  78)

# Colores de dificultad (paleta HackTheBox)
DIFFICULTY_COLORS = {
    "Easy":     (148, 212,  87),   # #94D457
    "Medium":   (255, 149,   0),   # #FF9500
    "Hard":     (255,  65,  65),   # #FF4141
    "Insane":   (225, 225, 215),   # #E1E1D7
}

MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun",
             "jul", "ago", "sep", "oct", "nov", "dic"]

# Rutas de fuentes (descarga automática de la fuente Poppins si no está en local)
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
FONT_DIR   = os.path.join(SCRIPT_DIR, "fonts")
FONT_BOLD  = os.path.join(FONT_DIR, "Poppins-Bold.ttf")
FONT_MED   = os.path.join(FONT_DIR, "Poppins-Medium.ttf")
FONT_REG   = os.path.join(FONT_DIR, "Poppins-Regular.ttf")
FONT_LIGHT = os.path.join(FONT_DIR, "Poppins-Light.ttf")

def ensure_fonts():
    os.makedirs(FONT_DIR, exist_ok=True)
    base_url = "https://github.com/google/fonts/raw/main/ofl/poppins/"
    fonts_to_download = {
        "Poppins-Bold.ttf": FONT_BOLD,
        "Poppins-Medium.ttf": FONT_MED,
        "Poppins-Regular.ttf": FONT_REG,
        "Poppins-Light.ttf": FONT_LIGHT
    }
    for font_file, dest_path in fonts_to_download.items():
        if not os.path.exists(dest_path):
            print(f"📥 Descargando fuente {font_file}...")
            try:
                import urllib.request
                urllib.request.urlretrieve(base_url + font_file, dest_path)
            except Exception as e:
                print(f"⚠️ Error descargando la fuente {font_file}: {e}")

# Aseguramos que existan antes de ejecutar
ensure_fonts()


# ─── Helpers de fuentes ───────────────────────────────────────────────────────

def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default(size)


def cap_height(fnt) -> int:
    """Altura de mayúsculas (distancia de la línea base a la parte superior de 'H')."""
    return -fnt.getbbox("H", anchor="ls")[1]


def tracked_width(text, fnt, tracking) -> float:
    if not text:
        return 0
    return sum(fnt.getlength(c) for c in text) + tracking * (len(text) - 1)


def draw_tracked(draw, xy, text, fnt, fill, tracking):
    """Texto con espaciado entre letras (anclado en la línea base izquierda)."""
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill, anchor="ls")
        x += fnt.getlength(ch) + tracking


# ─── API de HackTheBox ────────────────────────────────────────────────────────

def get_machine_info(name_or_id: str, token: str) -> dict:
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept":        "application/json",
        "User-Agent":    "HTB-Cover-Generator/1.0",
    }
    url = f"{HTB_API_BASE}/machine/profile/{name_or_id}"
    resp = requests.get(url, headers=headers, timeout=15)

    if resp.status_code == 401:
        sys.exit("❌  Token inválido o expirado. Genera uno nuevo en: "
                 "https://app.hackthebox.com/profile/settings")
    if resp.status_code == 404:
        sys.exit(f"❌  Máquina '{name_or_id}' no encontrada. "
                 "Comprueba que el nombre está bien escrito.")
    resp.raise_for_status()
    return resp.json().get("info", {})


def download_avatar(avatar_path: str, token: str) -> Image.Image | None:
    """Descarga el avatar de la máquina.

    La API puede devolver el avatar como:
      - URL absoluta (p. ej. 'https://cdn.services-k8s.prod.aws.htb.systems/content/machines/avatar/<uuid>.png')
      - Ruta del CDN actual ('/content/machines/avatar/<uuid>.png')
      - Ruta antigua ('/storage/avatars/<hash>.png'), alojada en un bucket S3 público
    Se prueban las URLs candidatas en orden hasta que una responde con una imagen.
    """
    if not avatar_path:
        return None

    # Extraer el nombre del fichero del path de la API
    filename = avatar_path.strip("/").split("/")[-1]

    # Candidatos de URL en orden de preferencia
    urls_to_try = []
    if avatar_path.startswith(("http://", "https://")):
        urls_to_try.append(avatar_path)
    elif avatar_path.lstrip("/").startswith("content/"):
        urls_to_try.append(f"{HTB_CDN}/{avatar_path.lstrip('/')}")
    urls_to_try += [
        HTB_AVATAR_CDN.format(filename=filename),         # CDN actual (sin auth)
        HTB_AVATAR_S3.format(filename=filename),          # S3 público antiguo
        f"{HTB_AVATAR_WWW}/storage/avatars/{filename}",   # www fallback
        f"https://labs.hackthebox.com/storage/avatars/{filename}",
    ]
    urls_to_try = list(dict.fromkeys(urls_to_try))       # sin duplicados

    headers = {"Authorization": f"Bearer {token}", "User-Agent": "HTB-Cover-Generator/1.0"}

    for url in urls_to_try:
        try:
            resp = requests.get(url, timeout=10)   # S3 es público, no necesita auth
            if resp.status_code == 200:
                print(f"   → Avatar descargado desde: {url}")
                return Image.open(io.BytesIO(resp.content)).convert("RGBA")
        except Exception:
            continue

    # Último intento con token de auth por si alguna URL lo requiere
    try:
        resp = requests.get(urls_to_try[0], headers=headers, timeout=10)
        resp.raise_for_status()
        return Image.open(io.BytesIO(resp.content)).convert("RGBA")
    except Exception as e:
        print(f"⚠️  No se pudo descargar el avatar ({e}). Se usará placeholder.")
        return None


# ─── Utilidades de dibujo ─────────────────────────────────────────────────────

def make_gradient_bg(w, h, top, bot) -> Image.Image:
    """Fondo con degradado vertical."""
    mask = Image.linear_gradient("L").resize((w, h), Image.BICUBIC)
    return Image.composite(Image.new("RGB", (w, h), bot),
                           Image.new("RGB", (w, h), top), mask)


# Image.radial_gradient vale 0 en el centro y ~181 en el borde del círculo inscrito
_RADIAL_EDGE = 181


def radial_mask(w, h, max_alpha, power=2.0) -> Image.Image:
    """Máscara radial: opaca en el centro y transparente (0) al llegar al borde."""
    falloff = [int(max_alpha * max(0.0, 1 - v / _RADIAL_EDGE) ** power) for v in range(256)]
    g = Image.radial_gradient("L").point(falloff)
    return g.resize((max(w, 1), max(h, 1)), Image.BICUBIC)


def paste_glow(canvas, cx, cy, radius, color, max_alpha, power=2.0):
    """Halo de luz suave centrado en (cx, cy)."""
    d = int(radius * 2)
    mask = radial_mask(d, d, max_alpha, power)
    canvas.paste(Image.new("RGB", (d, d), color), (int(cx - radius), int(cy - radius)), mask)


def apply_vignette(canvas, strength=110):
    """Oscurece suavemente los bordes de la imagen."""
    w, h = canvas.size
    lut = [int(strength * min(1.0, max(0.0, (v / _RADIAL_EDGE - 0.6) / 0.8)) ** 1.6)
           for v in range(256)]
    mask = Image.radial_gradient("L").point(lut).resize((w, h), Image.BICUBIC)
    canvas.paste(Image.new("RGB", (w, h), (0, 0, 0)), (0, 0), mask)


def draw_grid_dots(canvas, k, spacing=32, alpha=20):
    """Cuadrícula de puntos sutil que se desvanece hacia el centro."""
    w, h = canvas.size
    dots = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(dots)
    r = max(1, round(1.1 * k))
    step = spacing * k
    for y in range(step // 2, h, step):
        for x in range(step // 2, w, step):
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    fade = ImageOps.invert(radial_mask(w, h, 200, power=1.0))
    mask = ImageChops.multiply(dots, fade).point(lambda v: v * alpha // 255)
    canvas.paste(Image.new("RGB", (w, h), COLOR_GREEN), (0, 0), mask)


def paste_shadow(canvas, box, radius, blur, alpha, k):
    """Sombra difusa de un rectángulo redondeado. Se calcula a resolución lógica
    (más barato) y se escala, ya que el desenfoque no necesita detalle."""
    small = Image.new("L", (CANVAS_W, CANVAS_H), 0)
    ImageDraw.Draw(small).rounded_rectangle(box, radius=radius, fill=alpha)
    small = small.filter(ImageFilter.GaussianBlur(blur))
    mask = small.resize(canvas.size, Image.BICUBIC)
    canvas.paste(Image.new("RGB", canvas.size, (0, 0, 0)), (0, 0), mask)


def accent_bar(canvas, y, height, color):
    """Barra horizontal de acento que se desvanece hacia los extremos."""
    w = canvas.size[0]
    profile = Image.new("L", (256, 1))
    profile.putdata([int(255 * math.sin(math.pi * i / 255) ** 0.6) for i in range(256)])
    mask = profile.resize((w, height), Image.BICUBIC)
    canvas.paste(Image.new("RGB", (w, height), color), (0, y), mask)


def aa_circle_mask(d: int, ss: int = 4) -> Image.Image:
    """Máscara circular con antialiasing (supersampling)."""
    big = Image.new("L", (d * ss, d * ss), 0)
    ImageDraw.Draw(big).ellipse([0, 0, d * ss - 1, d * ss - 1], fill=255)
    return big.resize((d, d), Image.LANCZOS)


def circle_avatar(avatar: Image.Image, d: int) -> Image.Image:
    """Recorta el avatar (centrado, sin deformar) en un círculo de diámetro d."""
    av = ImageOps.fit(avatar.convert("RGBA"), (d, d), Image.LANCZOS)
    av.putalpha(ImageChops.multiply(av.getchannel("A"), aa_circle_mask(d)))
    return av


def star_points(cx, cy, r_out, r_in):
    pts = []
    for j in range(10):
        angle = math.pi / 5 * j - math.pi / 2
        r = r_out if j % 2 == 0 else r_in
        pts.append((cx + r * math.cos(angle), cy + r * math.sin(angle)))
    return pts


def draw_star(canvas, cx, cy, r, frac):
    """Estrella con relleno parcial (frac ∈ [0, 1]) de izquierda a derecha."""
    draw = ImageDraw.Draw(canvas)
    pts = star_points(cx, cy, r, r * 0.48)
    draw.polygon(pts, fill=COLOR_STAR_EMPTY)
    if frac <= 0:
        return
    x0, y0 = int(cx - r) - 1, int(cy - r) - 1
    size = int(2 * r) + 3
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).polygon([(x - x0, y - y0) for x, y in pts], fill=255)
    if frac < 1:
        cut = int(round((cx - x0) - r + 2 * r * frac))
        mask.paste(0, (cut, 0, size, size))
    canvas.paste(Image.new("RGB", (size, size), COLOR_STAR), (x0, y0), mask)


# ─── Iconos de SO (PNGs externos en subcarpeta icons/) ───────────────────────

# Mapeo SO → nombre de fichero dentro de icons/
_OS_ICON_FILES = {
    "windows": "windows.png",
    "linux":   "linux.png",
    "freebsd": "freebsd.png",
    "openbsd": "openbsd.png",
    "mac":     "mac.png",
    "other":   "other.png",   # opcional; si no existe se usa fallback
}

# Directorio de iconos relativo al script
_ICONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")


def os_icon(os_name: str, size: int) -> Image.Image:
    """Carga el icono PNG del SO desde la subcarpeta icons/ y lo redimensiona."""
    os_lower = os_name.lower() if os_name else ""

    if "windows" in os_lower:
        key = "windows"
    elif "linux" in os_lower:
        key = "linux"
    elif "freebsd" in os_lower:
        key = "freebsd"
    elif "openbsd" in os_lower:
        key = "openbsd"
    elif "mac" in os_lower or "darwin" in os_lower or "osx" in os_lower:
        key = "mac"
    else:
        key = "other"

    icon_path = os.path.join(_ICONS_DIR, _OS_ICON_FILES.get(key, ""))

    # Si el fichero existe, cargarlo y redimensionar manteniendo proporción
    if os.path.isfile(icon_path):
        try:
            img = Image.open(icon_path).convert("RGBA")
            # Ajustar al cuadrado (escalando hacia arriba o abajo) y centrar
            ratio = size / max(img.width, img.height)
            img = img.resize((max(1, round(img.width * ratio)),
                              max(1, round(img.height * ratio))), Image.LANCZOS)
            canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            offset = ((size - img.width) // 2, (size - img.height) // 2)
            canvas.paste(img, offset, img)
            return canvas
        except Exception as e:
            print(f"⚠️  No se pudo cargar el icono '{icon_path}': {e}")

    # Fallback: círculo gris con inicial del SO
    fallback = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(fallback)
    col = (150, 150, 160, 255)
    d.ellipse([1, 1, size - 2, size - 2], outline=col, width=max(2, size // 14))
    f = font(FONT_BOLD, size // 2)
    letter = os_name[0].upper() if os_name else "?"
    d.text((size / 2, size / 2), letter, font=f, fill=col, anchor="mm")
    return fallback


# ─── Generación de portada ────────────────────────────────────────────────────

def format_date(date_str: str) -> str:
    try:
        dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
        return f"{dt.day:02d} {MONTHS_ES[dt.month - 1]} {dt.year}"
    except Exception:
        return date_str[:10] if date_str else "Desconocida"


def maker_names(info: dict) -> list[str]:
    names = []
    for key in ("maker", "maker2"):
        m = info.get(key)
        if isinstance(m, dict) and m.get("name"):
            names.append(str(m["name"]))
    return names


def generate_cover(info: dict, avatar_img: Image.Image | None, output_path: str,
                   scale: int = DEFAULT_SCALE):
    name        = info.get("name", "Unknown")
    os_name     = info.get("os", "Unknown")
    difficulty  = info.get("difficultyText", "Unknown")
    release_raw = info.get("release", "")
    stars       = info.get("stars", "N/A")
    points      = info.get("static_points", "?")
    release_fmt = format_date(release_raw)
    diff_color  = DIFFICULTY_COLORS.get(difficulty, (150, 150, 150))
    makers      = maker_names(info)

    try:
        stars_float = max(0.0, min(5.0, float(stars)))
    except (ValueError, TypeError):
        stars_float = 0.0

    # Todo se diseña en coordenadas lógicas (1200×675) y se dibuja a resolución
    # k veces mayor; al final se reduce con LANCZOS para un antialiasing limpio.
    k = scale * SUPERSAMPLE
    W, H = CANVAS_W * k, CANVAS_H * k

    def p(v):
        return int(round(v * k))

    def F(path, size):
        return font(path, p(size))

    # ── Fondo ─────────────────────────────────────────────────────────────────
    canvas = make_gradient_bg(W, H, COLOR_BG_TOP, COLOR_BG_BOT)
    draw_grid_dots(canvas, k)
    paste_glow(canvas, p(CANVAS_W * 0.92), p(-40), p(520), COLOR_GREEN, 26)
    apply_vignette(canvas)

    # ── Panel central con sombra ──────────────────────────────────────────────
    px1, py1, px2, py2 = 48, 48, CANVAS_W - 48, CANVAS_H - 48
    radius = 22
    paste_shadow(canvas, (px1, py1 + 14, px2, py2 + 14), radius, 26, 190, k)

    draw = ImageDraw.Draw(canvas, "RGBA")
    draw.rounded_rectangle([p(px1), p(py1), p(px2), p(py2)], radius=p(radius),
                           fill=(*COLOR_PANEL, 255), outline=(*COLOR_BORDER, 255),
                           width=p(1))

    # ── Cabecera ──────────────────────────────────────────────────────────────
    head_x1, head_x2 = px1 + 32, px2 - 32
    head_base = py1 + 40
    f_logo = F(FONT_BOLD, 15)
    draw_tracked(draw, (p(head_x1), p(head_base)), "HACK THE BOX", f_logo,
                 COLOR_GREEN, p(3))
    f_site = F(FONT_REG, 14)
    draw.text((p(head_x2), p(head_base)), "app.hackthebox.com", font=f_site,
              fill=COLOR_GREY_DARK, anchor="rs")

    sep_y = py1 + 62
    draw.line([(p(px1 + 1), p(sep_y)), (p(px2 - 1), p(sep_y))],
              fill=(*COLOR_BORDER, 255), width=p(1))

    content_top, content_bot = sep_y, py2

    # ─────────────────────────────────────────────────────────────────────────
    # ZONA IZQUIERDA: Avatar + badge de dificultad
    # ─────────────────────────────────────────────────────────────────────────
    left_cx = px1 + 250
    avatar_d, ring_w, ring_gap = 232, 4, 7
    outer_d = avatar_d + 2 * (ring_w + ring_gap)
    badge_h = 42
    badge_gap = 26
    left_block = outer_d + badge_gap + badge_h
    av_top = content_top + (content_bot - content_top - left_block) / 2
    av_cy = av_top + outer_d / 2

    # Halo del color de la dificultad detrás del avatar
    paste_glow(canvas, p(left_cx), p(av_cy), p(250), diff_color, 85, power=1.8)
    draw = ImageDraw.Draw(canvas, "RGBA")

    # Anillo exterior verde
    r_out = outer_d / 2
    draw.ellipse([p(left_cx - r_out), p(av_cy - r_out),
                  p(left_cx + r_out), p(av_cy + r_out)],
                 outline=COLOR_GREEN, width=p(ring_w))
    # Disco interior oscuro (separa el avatar del anillo)
    r_in = r_out - ring_w
    draw.ellipse([p(left_cx - r_in), p(av_cy - r_in),
                  p(left_cx + r_in), p(av_cy + r_in)], fill=(9, 14, 22))

    av_px = p(avatar_d)
    av_pos = (p(left_cx) - av_px // 2, p(av_cy) - av_px // 2)
    if avatar_img:
        circ = circle_avatar(avatar_img, av_px)
        canvas.paste(circ, av_pos, circ)
    else:
        # Placeholder: disco con la inicial de la máquina
        ph = Image.new("RGBA", (av_px, av_px), (22, 42, 68, 255))
        ImageDraw.Draw(ph).text((av_px / 2, av_px / 2), name[:1].upper(),
                                font=F(FONT_BOLD, 96), fill=COLOR_GREEN, anchor="mm")
        canvas.paste(ph, av_pos, aa_circle_mask(av_px))
    draw = ImageDraw.Draw(canvas, "RGBA")

    # Badge de dificultad
    f_badge = F(FONT_BOLD, 15)
    badge_text = difficulty.upper()
    badge_track = p(2.5)
    text_w = tracked_width(badge_text, f_badge, badge_track)
    dot_r, dot_gap = p(4), p(10)
    badge_w = max(p(150), int(text_w + 2 * dot_r + dot_gap + p(52)))
    bx1 = p(left_cx) - badge_w // 2
    by1 = p(av_top + outer_d + badge_gap)
    draw.rounded_rectangle([bx1, by1, bx1 + badge_w, by1 + p(badge_h)],
                           radius=p(badge_h) // 2, fill=(*diff_color, 34),
                           outline=(*diff_color, 230), width=p(1.5))
    content_w = 2 * dot_r + dot_gap + text_w
    cx0 = bx1 + (badge_w - content_w) / 2
    mid_y = by1 + p(badge_h) / 2
    draw.ellipse([cx0, mid_y - dot_r, cx0 + 2 * dot_r, mid_y + dot_r], fill=diff_color)
    draw_tracked(draw, (cx0 + 2 * dot_r + dot_gap, mid_y + cap_height(f_badge) / 2),
                 badge_text, f_badge, diff_color, badge_track)

    # ─────────────────────────────────────────────────────────────────────────
    # ZONA DERECHA: Nombre + tarjetas de datos
    # ─────────────────────────────────────────────────────────────────────────
    info_x1 = px1 + 482
    info_x2 = px2 - 40
    info_w = info_x2 - info_x1

    # Nombre: reducir tamaño si no cabe
    name_size = 74
    f_name = F(FONT_BOLD, name_size)
    while f_name.getlength(name) > p(info_w) and name_size > 34:
        name_size -= 2
        f_name = F(FONT_BOLD, name_size)
    name_cap = cap_height(f_name) / k

    f_sub = F(FONT_REG, 18)
    f_sub_b = F(FONT_MED, 18)
    sub_gap = 40 if makers else 0
    bar_gap, bar_h = 22, 4
    tiles_gap = 34
    tile_h, tile_sp = 92, 14
    tiles_h = tile_h * 2 + tile_sp
    right_block = name_cap + sub_gap + bar_gap + bar_h + tiles_gap + tiles_h
    block_top = content_top + (content_bot - content_top - right_block) / 2

    name_base = block_top + name_cap
    draw.text((p(info_x1), p(name_base)), name, font=f_name, fill=COLOR_WHITE, anchor="ls")

    y = name_base
    if makers:
        y += sub_gap
        prefix = "Creada por "
        draw.text((p(info_x1), p(y)), prefix, font=f_sub, fill=COLOR_GREY, anchor="ls")
        draw.text((p(info_x1) + f_sub.getlength(prefix), p(y)), " & ".join(makers),
                  font=f_sub_b, fill=COLOR_WHITE, anchor="ls")

    # Barra de acento bajo el nombre
    y += bar_gap
    draw.rounded_rectangle([p(info_x1), p(y), p(info_x1 + 72), p(y + bar_h)],
                           radius=p(bar_h / 2), fill=COLOR_GREEN)
    y += bar_h + tiles_gap

    # ── Tarjetas de datos (2×2) ───────────────────────────────────────────────
    tile_w = (info_w - tile_sp) / 2
    f_label = F(FONT_MED, 12)
    f_value = F(FONT_BOLD, 26)
    f_unit  = F(FONT_MED, 17)
    pad = 20
    value_cap = cap_height(f_value)

    def tile(col, row, label):
        tx = info_x1 + col * (tile_w + tile_sp)
        ty = y + row * (tile_h + tile_sp)
        draw.rounded_rectangle([p(tx), p(ty), p(tx + tile_w), p(ty + tile_h)],
                               radius=p(12), fill=(255, 255, 255, 9),
                               outline=(255, 255, 255, 20), width=p(1))
        draw_tracked(draw, (p(tx + pad), p(ty + 32)), label.upper(), f_label,
                     COLOR_GREY, p(1.6))
        # Devuelve (x, línea base) del valor
        return p(tx + pad), p(ty + 70)

    # Sistema operativo
    vx, vb = tile(0, 0, "Sistema operativo")
    icon_px = p(28)
    icon = os_icon(os_name, icon_px)
    canvas.paste(icon, (vx, int(vb - value_cap / 2 - icon_px / 2)), icon)
    draw.text((vx + icon_px + p(12), vb), os_name, font=f_value, fill=COLOR_WHITE, anchor="ls")

    # Fecha de lanzamiento
    vx, vb = tile(1, 0, "Lanzamiento")
    draw.text((vx, vb), release_fmt, font=f_value, fill=COLOR_WHITE, anchor="ls")

    # Puntos
    vx, vb = tile(0, 1, "Puntos")
    pts_str = str(points)
    draw.text((vx, vb), pts_str, font=f_value, fill=COLOR_GREEN, anchor="ls")
    draw.text((vx + f_value.getlength(pts_str) + p(6), vb), "pts", font=f_unit,
              fill=COLOR_GREY, anchor="ls")

    # Valoración con estrellas
    vx, vb = tile(1, 1, "Valoración")
    star_r = p(11)
    star_cy = vb - value_cap / 2
    for i in range(5):
        draw_star(canvas, vx + star_r + i * p(27), star_cy, star_r, stars_float - i)
    draw = ImageDraw.Draw(canvas, "RGBA")
    draw.text((vx + p(5 * 27 + 8), vb), f"{stars_float:.1f}", font=f_value,
              fill=COLOR_STAR, anchor="ls")

    # ── Barras de acento superior e inferior ──────────────────────────────────
    accent_bar(canvas, 0, p(4), COLOR_GREEN)
    accent_bar(canvas, H - p(4), p(4), COLOR_GREEN)

    # ── Reducción final + grano sutil (evita banding en los degradados) ──────
    out = canvas.resize((CANVAS_W * scale, CANVAS_H * scale), Image.LANCZOS)
    noise = Image.effect_noise(out.size, 2).convert("RGB")
    out = ImageChops.add(out, noise, 1.0, -128)

    # ── Guardar ───────────────────────────────────────────────────────────────
    out.save(output_path, "PNG", optimize=True)
    print(f"✅  Portada guardada en: {output_path} ({out.width}×{out.height})")


# ─── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="Genera una portada visual con los datos de una máquina HackTheBox.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Ejemplos:
  python3 cover_generator.py Principal   --token eyJ...
  python3 cover_generator.py RouterSpace --token eyJ... --output ~/Desktop/portada.png
  python3 cover_generator.py Principal   --token eyJ... --scale 1

Obtén tu API token en:
  https://app.hackthebox.com/profile/settings  (sección "App Tokens")
        """,
    )
    parser.add_argument("machine",
                        help="Nombre o ID numérico de la máquina (p. ej. 'Principal', '622')")
    parser.add_argument("--token", "-t", required=True,
                        help="API Token de HackTheBox (Bearer token)")
    parser.add_argument("--output", "-o", default=None,
                        help="Ruta de salida para la imagen PNG. "
                             "Por defecto: <nombre_maquina>_cover.png")
    parser.add_argument("--scale", "-s", type=int, choices=[1, 2, 3, 4], default=DEFAULT_SCALE,
                        help="Factor de resolución: 1 = 1200×675, 2 = 2400×1350 (por defecto), "
                             "3 = 3600×2025, 4 = 4800×2700")
    args = parser.parse_args()

    machine_slug = args.machine.strip()
    output_path  = args.output or f"{machine_slug.lower().replace(' ', '_')}_cover.png"

    print(f"🔍  Obteniendo información de la máquina: {machine_slug}")
    info = get_machine_info(machine_slug, args.token)

    name   = info.get("name", machine_slug)
    avatar = info.get("avatar", "")
    print(f"   → Máquina encontrada: {name} "
          f"[{info.get('os', '?')} | {info.get('difficultyText', '?')}]")

    avatar_img = None
    if avatar:
        print(f"🖼️   Descargando avatar...")
        avatar_img = download_avatar(avatar, args.token)

    print(f"🎨  Generando portada...")
    generate_cover(info, avatar_img, output_path, args.scale)


if __name__ == "__main__":
    main()
