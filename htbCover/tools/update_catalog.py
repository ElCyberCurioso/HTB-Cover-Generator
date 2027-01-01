#!/usr/bin/env python3
"""
Crea el catálogo de máquinas que usa la web (data/machines.json y data/avatars/).

Hace las mismas consultas a la API que cover_generator.py, pero en tu equipo y de una vez,
porque un navegador no puede hacerlas desde otra web (CORS).

Uso:
    python tools/update_catalog.py                  # todas las máquinas
    python tools/update_catalog.py Principal 622    # solo estas (nombre o ID)

El token se lee de la variable HTB_TOKEN o se pide por teclado. No se guarda.
"""

import argparse
import getpass
import io
import json
import os
import re
import sys
import time
from datetime import date
from pathlib import Path
from urllib.parse import quote

import requests
from PIL import Image

API = "https://labs.hackthebox.com/api/v4"
AVATARS = "https://cdn.services-k8s.prod.aws.htb.systems/content/machines/avatar"
LISTS = ("machine/paginated", "machine/list/retired/paginated")
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
AVATAR_MAX = 480      # el doble de lo que ocupa en la portada: suficiente para la descarga a 2x
PAUSE = 0.3           # segundos entre peticiones a la API
MAX_RETRIES = 5


class CatalogError(Exception):
    pass


class Api:
    def __init__(self, token):
        self.token = token

    def get(self, path, **params):
        for attempt in range(MAX_RETRIES):
            time.sleep(PAUSE)
            resp = requests.get(
                f"{API}/{path}", params=params, timeout=20, allow_redirects=False,
                headers={"Authorization": f"Bearer {self.token}", "Accept": "application/json",
                         "User-Agent": "HTB-Cover-Generator/1.0"},
            )
            if resp.status_code != 429:
                break
            wait = resp.headers.get("Retry-After", "")
            wait = min(int(wait), 120) if wait.isdigit() else 10 * (attempt + 1)
            print(f"   HackTheBox pide esperar {wait} s...")
            time.sleep(wait)
        if resp.status_code == 401 or 300 <= resp.status_code < 400:
            raise CatalogError("Token inválido o caducado. Crea otro en tu perfil de HackTheBox.")
        if resp.status_code == 404:
            return None
        if not resp.ok:
            raise CatalogError(f"HackTheBox ha respondido con un error {resp.status_code}.")
        return resp.json()

    def profile(self, name_or_id):
        body = self.get(f"machine/profile/{quote(str(name_or_id), safe='')}")
        return (body or {}).get("info")

    def list_all(self):
        for path in LISTS:
            page = 1
            while True:
                body = self.get(path, per_page=100, page=page)
                items = (body or {}).get("data") or []
                yield from items
                last = ((body or {}).get("meta") or {}).get("last_page")
                if not items or not last or page >= int(last):
                    break
                page += 1


def first(info, *keys):
    return next((info[k] for k in keys if info.get(k) is not None), None)


def to_entry(info):
    """Formato del catálogo, o None si faltan datos para una portada igual a la del script."""
    entry = {
        "id": info.get("id"),
        "name": info.get("name"),
        "os": info.get("os"),
        "difficulty": info.get("difficultyText"),
        "release": str(info.get("release") or "")[:10],
        "stars": first(info, "stars", "star"),
        "points": info.get("static_points"),
    }
    if any(v is None or v == "" for v in entry.values()):
        return None
    entry = {k: v if k == "id" else str(v) for k, v in entry.items()}
    if "maker" in info:
        makers = [info.get("maker"), info.get("maker2")]
        entry["maker"] = " & ".join(str(m["name"]) for m in makers if isinstance(m, dict) and m.get("name"))
    return entry


def save_avatar(api_path):
    """Guarda el avatar reducido y devuelve su ruta relativa a la web."""
    source = str(api_path or "").rstrip("/").split("/")[-1]
    match = re.fullmatch(r"([\w-]+)\.(?:png|jpe?g|webp|gif)", source, re.IGNORECASE)
    if not match:
        return None
    dest = DATA_DIR / "avatars" / f"{match[1]}.webp"
    if not dest.exists():
        try:
            resp = requests.get(f"{AVATARS}/{source}", timeout=20)   # CDN público: sin token
            resp.raise_for_status()
            img = Image.open(io.BytesIO(resp.content)).convert("RGBA")
            img.thumbnail((AVATAR_MAX, AVATAR_MAX), Image.LANCZOS)
            dest.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest.with_suffix(".tmp")
            img.save(tmp, "WEBP", quality=90)
            os.replace(tmp, dest)
        except (requests.RequestException, OSError) as e:
            print(f"   Sin avatar ({source}): {e}")
            return None
    return f"data/avatars/{dest.name}"


def load_catalog():
    try:
        machines = json.loads((DATA_DIR / "machines.json").read_text(encoding="utf-8"))["machines"]
    except FileNotFoundError:
        return {}
    return {m["name"].lower(): m for m in machines}


def save_catalog(catalog):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    machines = sorted(catalog.values(), key=lambda m: m["name"].lower())
    rows = ",\n".join(json.dumps(m, ensure_ascii=False) for m in machines)   # una por línea: diffs legibles
    tmp = DATA_DIR / "machines.tmp"
    tmp.write_text(f'{{"updated": "{date.today().isoformat()}", "machines": [\n{rows}\n]}}\n', encoding="utf-8")
    os.replace(tmp, DATA_DIR / "machines.json")


def update(api, names=()):
    catalog = load_catalog()
    missing = []
    if names:
        source = ((name, api.profile(name)) for name in names)
    else:
        source = ((item.get("name"), item) for item in api.list_all())
    count = 0
    try:
        for name, info in source:
            entry = to_entry(info) if info else None
            if info and not names:
                known = catalog.get(str(name).lower(), {})
                if entry and "maker" not in entry and "maker" in known:
                    entry["maker"] = known["maker"]
                if not entry or "maker" not in entry:
                    # El listado no trae todos los campos; la ficha es la que usa el script.
                    info = api.profile(info.get("id") or name) or info
                    entry = to_entry(info) or entry
            if not entry:
                missing.append(str(name))
                continue
            old = catalog.get(entry["name"].lower(), {})
            entry["avatar"] = save_avatar(info.get("avatar")) or old.get("avatar")
            catalog[entry["name"].lower()] = entry
            count += 1
            print(f"[{count}] {entry['name']}")
    finally:
        # Si se corta a medias se conserva lo ya descargado.
        if count:
            save_catalog(catalog)
    return count, missing, len(catalog)


def main():
    parser = argparse.ArgumentParser(description="Actualiza el catálogo de máquinas de la web.")
    parser.add_argument("machines", nargs="*", help="Nombres o IDs. Sin ninguno, todas las máquinas.")
    args = parser.parse_args()
    token = os.environ.get("HTB_TOKEN") or getpass.getpass("Token de HTB: ")
    try:
        count, missing, total = update(Api(token.strip()), args.machines)
    except KeyboardInterrupt:
        sys.exit("\nInterrumpido. Lo descargado hasta ahora está guardado.")
    except (CatalogError, requests.RequestException) as e:
        sys.exit(f"Error: {e}")
    if missing:
        print(f"No encontradas o sin datos completos: {', '.join(missing)}")
    print(f"{count} actualizadas. El catálogo tiene {total} máquinas.")
    if not count:
        sys.exit(1)


if __name__ == "__main__":
    main()
