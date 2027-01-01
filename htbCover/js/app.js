import { PROXY_URL } from './config.js';
import { DEFAULT_FOOTER, DESIGNS, HEIGHT, WIDTH, drawCover } from './cover.js';
import { DIFFICULTIES, buildCommand, fetchAvatar, fetchMachine, findMachine, osKey, parseMachine, slug, starsValue } from './machine.js';

const $ = (id) => document.getElementById(id);
const STORAGE = 'htb-cover:draft';
const PROXY = 'htb-cover:proxy';
const AVATAR_MAX = 640;
const OS_NAMES = { linux: 'Linux', windows: 'Windows', freebsd: 'FreeBSD', openbsd: 'OpenBSD', mac: 'macOS' };

const EMPTY = {
  name: '', os: 'Linux', difficulty: 'Easy', release: '', stars: '', points: '', maker: '', avatar: null,
  design: 'cards', lang: 'es', dateFormat: 'auto', footer: DEFAULT_FOOTER,
};
const SAMPLES = {
  dump: { name: 'Dump', os: 'Linux', difficulty: 'Hard', release: '2025-10-30', stars: '4.9', points: '40', maker: 'jkr', avatar: 'a030e799-f573-4500-9789-56b9d0f88e67' },
  bastard: { name: 'Bastard', os: 'Windows', difficulty: 'Medium', release: '2017-03-18', stars: '4.8', points: '30', maker: 'ch4p', avatar: '9e4d90d7-8ee7-407c-af36-2bc35724f00d' },
  blue: { name: 'Blue', os: 'Windows', difficulty: 'Easy', release: '2017-07-28', stars: '4.5', points: '20', maker: 'ch4p', avatar: '9e4d90d7-430a-45af-8f66-de5eab941ad9' },
  eloquia: { name: 'Eloquia', os: 'Windows', difficulty: 'Insane', release: '2025-12-13', stars: '4.3', points: '50', maker: 'Spectra199', avatar: 'a08b4611-3c78-4baa-9642-2b649f0892be' },
};
for (const sample of Object.values(SAMPLES)) sample.avatar = `data/avatars/${sample.avatar}.webp`;

const canvas = $('cover');
const icons = {};
let state = { ...EMPTY };
let avatarImage = null;
let undoState = null;

// ── Almacenamiento: puede estar bloqueado o lleno; la página funciona igual sin él ──
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* sin borrador */ } },
};

// ── Avisos ──
let toastTimer;
function toast(text, { undo = false } = {}) {
  $('toast-text').textContent = text;
  $('undo').hidden = !undo;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), undo ? 8000 : 3500);
}
function importError(message = '') {
  $('import-error').textContent = message;
  $('import-error').hidden = !message;
  if (message) $('import').open = true;
}

// ── Imágenes ──
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se puede leer la imagen. Prueba con un PNG, JPG o WebP.'));
    img.src = src;
  });
}

/** Recorta al centro y limita el tamaño para que el borrador quepa en localStorage. */
async function avatarFromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth || AVATAR_MAX;
    const h = img.naturalHeight || AVATAR_MAX;
    const side = Math.min(w, h);
    const size = Math.min(side, AVATAR_MAX);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
    return c.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── Estado ↔ formulario ──
function radio(name, value) {
  for (const input of document.getElementsByName(name)) input.checked = input.value === value;
}

/** Cada diseño propone su tamaño, igual que cada versión del script. Después se puede cambiar. */
let sizedFor = null;
function showDesign() {
  radio('design', state.design);
  $('maker-field').hidden = state.design === 'classic';
  if (sizedFor !== state.design) $('scale').value = String(DESIGNS[state.design].scale);
  sizedFor = state.design;
}

function fillForm() {
  if (!DESIGNS[state.design]) state.design = EMPTY.design;
  showDesign();
  $('name').value = state.name;
  $('maker').value = state.maker;
  $('release').value = state.release;
  $('points').value = state.points;
  $('stars').value = state.stars === '' ? '' : String(Math.round(starsValue(state.stars) * 10) / 10);
  $('lang').value = state.lang;
  $('date-format').value = state.dateFormat;
  $('footer').value = state.footer;
  radio('difficulty', state.difficulty);
  const key = osKey(state.os);
  radio('os', OS_NAMES[key] || 'other');
  $('os-other').value = OS_NAMES[key] ? '' : state.os;
  $('os-other-field').hidden = Boolean(OS_NAMES[key]);
}

let frame = 0;
function update() {
  storage.set(STORAGE, JSON.stringify(state));
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(render);
}

function render() {
  const scale = Number($('scale').value);
  drawCover(canvas, state, { avatar: avatarImage, icons, scale });
  document.documentElement.dataset.difficulty = DIFFICULTIES.includes(state.difficulty) ? state.difficulty : '';
  canvas.setAttribute('aria-label', `Portada de ${state.name || 'una máquina sin nombre'}: ${state.os}, dificultad ${state.difficulty}`);
  $('file-name').textContent = fileName();
  $('file-size').textContent = `${WIDTH * scale} × ${HEIGHT * scale} px`;
  $('avatar-thumb').hidden = !avatarImage;
  if (avatarImage) $('avatar-thumb').src = avatarImage.src;
  else $('avatar-thumb').removeAttribute('src');
  $('avatar-letter').textContent = avatarImage ? '' : ([...state.name.trim()][0] || '?').toUpperCase();
  $('avatar-pick').setAttribute('aria-label', avatarImage ? 'Cambiar avatar' : 'Elegir avatar');
  $('avatar-remove').disabled = !avatarImage;
}

let loadId = 0;
async function setState(next, message) {
  const id = ++loadId;
  const previous = state;
  let image = null;
  if (next.avatar) image = await loadImage(next.avatar).catch(() => null);
  if (id !== loadId) return;
  state = { ...EMPTY, ...next, avatar: image ? next.avatar : null };
  avatarImage = image;
  fillForm();
  update();
  if (message) {
    undoState = previous;
    toast(message, { undo: true });
  }
}
/** Al cambiar de máquina se conservan las preferencias del usuario (diseño, idioma, fecha y firma). */
const preferences = () => ({ design: state.design, lang: state.lang, dateFormat: state.dateFormat, footer: state.footer });

async function setAvatar(blob) {
  try {
    const avatar = await avatarFromBlob(blob);
    await setState({ ...state, avatar }, 'Avatar cambiado');
  } catch (error) {
    toast(error.message);
  }
}

async function applyMachine({ avatarFile, ...machine }) {
  const blob = await fetchAvatar(avatarFile);
  const avatar = blob && await avatarFromBlob(blob).catch(() => null);
  importError();
  const note = avatar ? '' : '. Falta el avatar: puedes añadirlo a mano';
  await setState({ ...preferences(), ...machine, avatar }, `Datos de ${machine.name} cargados${note}`);
}

async function importText(text) {
  try {
    await applyMachine(parseMachine(text));
  } catch (error) {
    importError(error.message);
  }
}

async function takeFile(file) {
  if (!file) return;
  if (file.type.startsWith('image/')) await setAvatar(file);
  else if (/json/.test(file.type) || /\.json$/i.test(file.name)) await importText(await file.text());
  else toast('Ese fichero no sirve aquí. Suelta una imagen o el JSON de la máquina.');
}

// ── Formulario ──
const bind = (id, key) => $(id).addEventListener('input', (e) => { state[key] = e.target.value; update(); });
bind('name', 'name');
bind('maker', 'maker');
bind('release', 'release');
bind('points', 'points');
bind('stars', 'stars');
bind('lang', 'lang');
bind('date-format', 'dateFormat');
bind('footer', 'footer');
bind('os-other', 'os');

$('editor').addEventListener('submit', (e) => e.preventDefault());
$('editor').addEventListener('change', (e) => {
  if (e.target.name === 'difficulty') { state.difficulty = e.target.value; update(); }
  if (e.target.name === 'os') {
    const other = e.target.value === 'other';
    $('os-other-field').hidden = !other;
    state.os = other ? $('os-other').value : e.target.value;
    update();
  }
  if (e.target.name === 'design') { state.design = e.target.value; showDesign(); update(); }
  if (e.target.name === 'shell') showCommand();
});
$('stars').addEventListener('blur', (e) => {
  if (e.target.value === '') return;
  state.stars = String(starsValue(e.target.value));
  e.target.value = state.stars;
  update();
});
$('scale').addEventListener('change', render);

for (const button of document.querySelectorAll('[data-sample]')) {
  button.addEventListener('click', () => {
    const sample = SAMPLES[button.dataset.sample];
    setState({ ...preferences(), ...sample }, `Ejemplo ${sample.name} cargado`);
  });
}
$('reset').addEventListener('click', () => setState({ ...preferences() }, 'Portada vaciada'));
$('undo').addEventListener('click', async () => {
  if (undoState) await setState(undoState);
  undoState = null;
  toast('Cambio deshecho');
});

// ── Avatar, arrastrar y pegar ──
for (const id of ['avatar-pick', 'avatar-choose']) $(id).addEventListener('click', () => $('avatar-file').click());
$('avatar-remove').addEventListener('click', () => setState({ ...state, avatar: null }, 'Avatar quitado'));
for (const id of ['avatar-file', 'json-file']) {
  $(id).addEventListener('change', async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    await takeFile(file);
  });
}
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
document.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.add('is-dropping');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('is-dropping');
});
document.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('is-dropping');
  takeFile(e.dataTransfer.files[0]);
});
document.addEventListener('paste', (e) => {
  const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
  if (image) {
    e.preventDefault();
    setAvatar(image);
    return;
  }
  const text = e.clipboardData.getData('text/plain').trim();
  if (text.startsWith('{') && !e.target.closest('input')) {
    e.preventDefault();
    importText(text);
  }
});

// ── Búsqueda ──
let catalog = [];
let searching = false;

function searchHint(text, failed = false) {
  $('search-hint').textContent = text;
  $('search-hint').classList.toggle('failed', failed);
}

async function loadCatalog() {
  try {
    const res = await fetch('data/machines.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    catalog = (await res.json()).machines;
    $('catalog').replaceChildren(...catalog.map((m) => {
      const option = document.createElement('option');
      option.value = m.name;
      option.label = `${m.os}, ${m.difficulty}`;
      return option;
    }));
    searchHint(`${catalog.length} máquinas en el catálogo.`);
  } catch {
    searchHint('No se ha podido cargar el catálogo. Conecta con HackTheBox o rellena los datos a mano.', true);
  }
}

const connection = () => ({ proxy: PROXY_URL || $('proxy').value.trim(), token: $('token').value.trim() });

/** Con token se consulta HTB al momento; sin él, o si HTB falla, se usa el catálogo. */
async function searchMachine() {
  const query = $('search').value.trim();
  if (!query) { $('search').focus(); return; }
  if (searching) return;
  const found = findMachine(catalog, query);
  const { proxy, token } = connection();
  let failure = '';
  if (token && !proxy) {
    $('connection').open = true;
    failure = 'Falta la dirección del proxy para consultar HackTheBox.';
  } else if (token) {
    searching = true;
    $('load').disabled = true;
    searchHint('Consultando HackTheBox…');
    try {
      await applyMachine(await fetchMachine(proxy, query, token));
      searchHint('Datos recién consultados en HackTheBox.');
      return;
    } catch (error) {
      failure = error.message;
    } finally {
      searching = false;
      $('load').disabled = false;
    }
  }
  if (found) {
    const { id, ...machine } = found;
    await setState({ ...preferences(), ...machine }, `${machine.name} cargada`);
    searchHint(failure ? `${failure} Se han usado los datos del catálogo.` : `${catalog.length} máquinas en el catálogo.`, Boolean(failure));
    return;
  }
  if (failure) { searchHint(failure, true); return; }
  searchHint(`«${query}» no está en el catálogo. Conecta con HackTheBox o usa el comando de aquí debajo.`, true);
  showCommand();
  $('import').open = true;
}
$('load').addEventListener('click', searchMachine);
for (const id of ['search', 'proxy', 'token']) {
  $(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); searchMachine(); }
  });
}
$('search').addEventListener('input', (e) => {
  showCommand();
  // Elegir una sugerencia no es teclear: se carga directamente.
  if (!e.inputType || e.inputType === 'insertReplacementText') searchMachine();
});
$('proxy').addEventListener('change', (e) => storage.set(PROXY, e.target.value.trim()));

function showConnection() {
  $('proxy-field').hidden = Boolean(PROXY_URL);
  $('proxy').value = storage.get(PROXY) || '';
  const target = PROXY_URL ? `al proxy de esta página (${new URL(PROXY_URL).host})` : 'a tu proxy';
  $('token-hint').textContent = `Se envía solo ${target}, que lo pasa a HackTheBox. No se guarda: al recargar la página desaparece.`;
}

// ── Comando ──
function showCommand() {
  const name = $('search').value.trim();
  const shell = document.querySelector('[name="shell"]:checked').value;
  $('command').parentElement.hidden = !name;
  $('command-empty').hidden = Boolean(name);
  $('copy-command').disabled = !name;
  $('json-name').textContent = name ? `${slug(name)}.json` : '';
  $('command').textContent = name ? buildCommand(shell, name) : '';
}
$('copy-command').addEventListener('click', () => copyText($('command').textContent, 'Comando copiado'));
$('pick-json').addEventListener('click', () => $('json-file').click());

// ── Salida ──
const fileName = () => `${slug(state.name)}_cover.png`;

function coverBlob() {
  cancelAnimationFrame(frame);
  render();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('El navegador no ha podido crear el PNG.'))), 'image/png');
  });
}
async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('El navegador no permite copiar. Selecciona el texto y cópialo a mano.');
  }
}
$('download').addEventListener('click', async () => {
  try {
    const url = URL.createObjectURL(await coverBlob());
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`Descargando ${fileName()}`);
  } catch (error) {
    toast(error.message);
  }
});
$('copy-image').addEventListener('click', async () => {
  try {
    // Safari exige recibir la promesa dentro del propio clic.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': coverBlob() })]);
    toast('Imagen copiada');
  } catch {
    toast('El navegador no permite copiar imágenes. Usa Descargar PNG.');
  }
});
$('copy-markdown').addEventListener('click', () => {
  const alt = (state.name || 'Portada').replace(/[[\]\\]/g, '\\$&');
  copyText(`![${alt}](${fileName()})`, 'Markdown copiado');
});

// ── Arranque ──
function savedDraft() {
  try {
    const draft = JSON.parse(storage.get(STORAGE));
    if (!draft || typeof draft !== 'object') return null;
    const clean = {};
    for (const key of Object.keys(EMPTY)) if (typeof draft[key] === 'string') clean[key] = draft[key];
    // Los borradores anteriores a los dos diseños llevaban fija la fecha del clásico.
    if (!clean.design && clean.dateFormat === 'en') delete clean.dateFormat;
    return clean;
  } catch {
    return null;
  }
}

radio('shell', /Windows/.test(navigator.userAgent) ? 'powershell' : 'bash');
showConnection();
showCommand();

await Promise.all([
  ...[300, 400, 500, 700].map((w) => document.fonts.load(`${w} 20px Poppins`, 'Aé')),
  ...Object.keys(OS_NAMES).map(async (key) => { icons[key] = await loadImage(`icons/${key}.png`).catch(() => null); }),
]).catch(() => toast('No se ha cargado la fuente Poppins: la portada puede verse distinta. Recarga la página.'));
loadCatalog();
await setState(savedDraft() || SAMPLES.dump);
