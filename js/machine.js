// Datos de la máquina: importación, formato y comandos. Sin DOM, para poder probarlo con Node.

export const HTB_API = 'https://labs.hackthebox.com/api/v4';
export const HTB_AVATARS = 'https://htb-mp-prod-public-storage.s3.eu-central-1.amazonaws.com/avatars';

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Insane'];

/** Misma correspondencia SO → icono que el script original. */
export function osKey(os) {
  const s = (os || '').toLowerCase();
  if (s.includes('windows')) return 'windows';
  if (s.includes('linux')) return 'linux';
  if (s.includes('freebsd')) return 'freebsd';
  if (s.includes('openbsd')) return 'openbsd';
  if (s.includes('mac') || s.includes('darwin') || s.includes('osx')) return 'mac';
  return 'other';
}

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
};

/** Usa solo la parte AAAA-MM-DD, así la zona horaria del navegador no cambia el día. */
export function formatDate(raw, format = 'en', unknown = 'Desconocida') {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw || '');
  if (!m || +m[2] < 1 || +m[2] > 12) return (raw || '').slice(0, 10) || unknown;
  const [, y, mo, d] = m;
  if (format === 'iso') return `${y}-${mo}-${d}`;
  if (format === 'num') return `${d}/${mo}/${y}`;
  return `${d} ${MONTHS[format === 'es' ? 'es' : 'en'][mo - 1]} ${y}`;
}

export function starsValue(raw) {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 0;
}

/** Un decimal, redondeando los empates al par como hace Python (4.25 → 4.2). */
export function formatStars(n) {
  const x = n * 10;
  const floor = Math.floor(x);
  if (n * 4 === Math.floor(n * 4) && x - floor === 0.5) {
    return ((floor % 2 === 0 ? floor : floor + 1) / 10).toFixed(1);
  }
  return n.toFixed(1);
}

export function slug(name) {
  return (name || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_.-]/gu, '').replace(/^\.+/, '') || 'maquina';
}

/** Codifica también las comillas y paréntesis: el resultado acaba dentro de un comando de terminal. */
export function encodeMachine(name) {
  return encodeURIComponent((name || '').trim())
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

const IMAGE_SIGNATURES = [['iVBORw0KGgo', 'png'], ['/9j/', 'jpeg'], ['UklGR', 'webp'], ['R0lGOD', 'gif']];

function avatarDataUrl(base64) {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(base64)) return null;
  const hit = IMAGE_SIGNATURES.find(([sig]) => base64.startsWith(sig));
  return hit ? `data:image/${hit[1]};base64,${base64}` : null;
}

/**
 * Acepta la respuesta de la API ({info}), el fichero de los comandos ({response:{info}} o
 * {info, avatar_data}) o el objeto de la máquina suelto.
 */
export function parseMachine(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('El contenido no es un JSON válido. Copia la respuesta completa de la API.');
    }
  }
  const info = data?.response?.info ?? data?.info ?? data;
  if (!info || typeof info !== 'object' || Array.isArray(info) || typeof info.name !== 'string' || !info.name.trim()) {
    throw new Error('El JSON no contiene los datos de una máquina: falta el campo "name".');
  }
  const text = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    name: info.name.trim(),
    os: text(info.os) || 'Unknown',
    difficulty: text(info.difficultyText) || 'Unknown',
    release: text(info.release).slice(0, 10),
    stars: text(info.stars),
    points: text(info.static_points),
    avatar: avatarDataUrl(data?.avatar_data),
    avatarFile: text(info.avatar).split('/').filter(Boolean).pop() || '',
  };
}

export function buildCommand(shell, name) {
  const url = `${HTB_API}/machine/profile/${encodeMachine(name)}`;
  const file = `${slug(name)}.json`;
  if (shell === 'powershell') {
    return `& {
  $ErrorActionPreference = 'Stop'
  $token = [Net.NetworkCredential]::new('', (Read-Host 'Token de HTB' -AsSecureString)).Password
  $info = (Invoke-RestMethod '${url}' -Headers @{ Authorization = "Bearer $token"; Accept = 'application/json' }).info
  $avatar = try { [Convert]::ToBase64String((Invoke-WebRequest "${HTB_AVATARS}/$(($info.avatar -split '/')[-1])" -UseBasicParsing).Content) } catch { '' }
  @{ info = $info | Select-Object name, os, difficultyText, release, stars, static_points; avatar_data = $avatar } | ConvertTo-Json -Depth 4 | Out-File '${file}' -Encoding utf8
  Write-Host "Guardado en $PWD\\${file}"
}`;
  }
  return `(
  printf 'Token de HTB: '; read -rs TOKEN; echo
  DATA=$(curl -fsS -H "Authorization: Bearer $TOKEN" -H 'Accept: application/json' '${url}') || exit 1
  FILE=$(printf '%s' "$DATA" | grep -o '"avatar":"[^"]*"' | head -n 1 | sed 's/"$//; s|.*/||')
  AVATAR=$(curl -fsS "${HTB_AVATARS}/$FILE" | base64 | tr -d '\\r\\n')
  printf '{"response":%s,"avatar_data":"%s"}' "$DATA" "$AVATAR" > '${file}'
  echo "Guardado en $PWD/${file}"
)`;
}

/** El token viaja en cada petición, así que solo se admite HTTPS (o un proxy en este equipo). */
export function normalizeProxy(raw) {
  let url;
  try {
    url = new URL((raw || '').trim());
  } catch {
    throw new Error('La dirección del proxy no es válida. Ejemplo: https://htb-proxy.tu-cuenta.workers.dev');
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('El proxy tiene que usar https:// para no exponer tu token.');
  }
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

export async function fetchMachine(proxy, name, token, fetchFn = fetch) {
  const base = normalizeProxy(proxy);
  let res;
  try {
    res = await fetchFn(`${base}/machine/${encodeMachine(name)}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error('No hay respuesta del proxy. Comprueba la dirección y que permita el origen de esta página.');
  }
  if (res.status === 401) throw new Error('HackTheBox rechaza el token: no es válido o ha caducado. Crea otro en tu perfil de HTB.');
  if (res.status === 403) throw new Error('El proxy no acepta peticiones desde esta página. Añade su origen a ALLOWED_ORIGINS.');
  if (res.status === 404) throw new Error(`HackTheBox no encuentra la máquina «${name}». Revisa cómo está escrita.`);
  if (!res.ok) throw new Error(`HackTheBox ha respondido con un error ${res.status}. Prueba de nuevo en unos minutos.`);
  const machine = parseMachine(await res.text());
  let avatarBlob = null;
  if (machine.avatarFile) {
    try {
      const img = await fetchFn(`${base}/avatar/${encodeURIComponent(machine.avatarFile)}`);
      if (img.ok) avatarBlob = await img.blob();
    } catch { /* sin avatar se dibuja la inicial, igual que el script original */ }
  }
  return { machine, avatarBlob };
}
