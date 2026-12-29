import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCommand, encodeMachine, fetchMachine, formatDate, formatStars, normalizeProxy, osKey, parseMachine, slug, starsValue } from '../js/machine.js';
import worker from '../proxy/worker.js';

const INFO = { name: 'Blue', os: 'Windows', difficultyText: 'Easy', release: '2017-07-28T17:00:00.000000Z', stars: '4.5', static_points: 20, avatar: '/storage/avatars/abc.png' };

test('la fecha sale como en el script original, sin depender de la zona horaria', () => {
  assert.equal(formatDate(INFO.release), '28 Jul 2017');
  assert.equal(formatDate('2025-12-13', 'es'), '13 dic 2025');
  assert.equal(formatDate('2025-12-13', 'num'), '13/12/2025');
  assert.equal(formatDate('2025-12-13', 'iso'), '2025-12-13');
  assert.equal(formatDate(''), 'Desconocida');
  assert.equal(formatDate('2025-13-01'), '2025-13-01');
});

test('la valoración se acota y redondea como en Python', () => {
  assert.equal(starsValue('N/A'), 0);
  assert.equal(starsValue(9), 5);
  assert.deepEqual([4.25, 4.75, 0.25, 4.35, 4.5, 0, 5].map(formatStars), ['4.2', '4.8', '0.2', '4.3', '4.5', '0.0', '5.0']);
});

test('reconoce los sistemas del script original', () => {
  assert.deepEqual(['Windows', 'Linux', 'FreeBSD', 'OpenBSD', 'Darwin', 'Solaris', null].map(osKey), ['windows', 'linux', 'freebsd', 'openbsd', 'mac', 'other', 'other']);
});

test('acepta la respuesta de la API y los ficheros de los comandos', () => {
  const expected = { name: 'Blue', os: 'Windows', difficulty: 'Easy', release: '2017-07-28', stars: '4.5', points: '20' };
  for (const data of [INFO, { info: INFO }, { response: { info: INFO }, avatar_data: '' }]) {
    const { avatar, avatarFile, ...rest } = parseMachine('\uFEFF' + JSON.stringify(data));
    assert.deepEqual(rest, expected);
    assert.equal(avatar, null);
    assert.equal(avatarFile, 'abc.png');
  }
  assert.equal(parseMachine({ info: INFO, avatar_data: 'iVBORw0KGgoAAA==' }).avatar, 'data:image/png;base64,iVBORw0KGgoAAA==');
  assert.equal(parseMachine({ info: INFO, avatar_data: 'PHN2Zz4=' }).avatar, null);
});

test('rechaza JSON sin datos de máquina con un mensaje útil', () => {
  assert.throws(() => parseMachine('{'), /JSON válido/);
  for (const bad of ['{}', 'null', '[]', '{"error":"Unauthenticated."}']) assert.throws(() => parseMachine(bad), /falta el campo/);
});

test('el nombre no puede salirse de las comillas del comando ni de la carpeta', () => {
  const evil = `x'; rm -rf ~ #$(id)\`"/../`;
  assert.match(encodeMachine(evil), /^[\w.~%-]+$/);
  assert.match(slug(evil), /^[\w.-]+$/);
  assert.equal(slug('../..'), 'maquina');
  for (const shell of ['bash', 'powershell']) assert.ok(!buildCommand(shell, evil).includes('rm -rf'));
});

test('el proxy exige HTTPS salvo en local', () => {
  assert.equal(normalizeProxy(' https://a.workers.dev/ '), 'https://a.workers.dev');
  assert.equal(normalizeProxy('http://localhost:8787'), 'http://localhost:8787');
  assert.throws(() => normalizeProxy('http://a.com'), /https/);
  assert.throws(() => normalizeProxy('hola'), /no es válida/);
});

// ── Página → worker → HTB simulado ──
const ORIGIN = 'https://elcybercurioso.github.io';
function throughWorker(upstream, origin = ORIGIN) {
  const real = globalThis.fetch;
  const calls = [];
  return {
    calls,
    async run(fn) {
      globalThis.fetch = async (url, init) => { calls.push([String(url), init]); return upstream(String(url), init); };
      try {
        return await fn((url, init = {}) => worker.fetch(new Request(url, { ...init, headers: { ...init.headers, Origin: origin } })));
      } finally { globalThis.fetch = real; }
    },
  };
}

test('trae máquina y avatar a través del worker', async () => {
  const w = throughWorker((url) => (url.includes('amazonaws')
    ? new Response('png', { headers: { 'Content-Type': 'image/png' } }) : Response.json({ info: INFO })));
  const { machine, avatarBlob } = await w.run((f) => fetchMachine('https://p.dev', 'Blue', 'T', f));
  assert.equal(machine.name, 'Blue');
  assert.equal(await avatarBlob.text(), 'png');
  assert.equal(w.calls[0][1].headers.Authorization, 'Bearer T');
  assert.equal(w.calls[1][1]?.headers?.Authorization, undefined, 'el token no se envía a S3');
});

test('explica los errores de token, máquina y origen', async () => {
  const run = (status, origin) => throughWorker(() => new Response('{}', { status }), origin).run((f) => fetchMachine('https://p.dev', 'Blue', 'T', f));
  await assert.rejects(run(401), /token/);
  await assert.rejects(run(302), /token/);
  await assert.rejects(run(404), /no encuentra/);
  await assert.rejects(run(500), /500/);
  await assert.rejects(run(200, 'https://otra.web'), /ALLOWED_ORIGINS/);
});

test('el worker no reenvía rutas ajenas', async () => {
  const w = throughWorker(() => Response.json({}));
  for (const path of ['/machine/..%2Fuser', '/machine/%2e%2e%2fuser', '/avatar/..%2Fx.png', '/user/info', '/machine/']) {
    const res = await w.run((f) => f('https://p.dev' + path, { headers: { Authorization: 'x' } }));
    assert.ok(res.status >= 400, path);
  }
  assert.equal(w.calls.length, 0);
});
