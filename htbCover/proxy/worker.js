/**
 * Proxy opcional para HTB Cover Generator (Cloudflare Workers).
 *
 * La API de HackTheBox no envía cabeceras CORS a otras webs. Este worker reenvía solo dos rutas
 * de lectura y no guarda ni registra el token:
 *   GET /machine/<nombre o id>   (cabecera Authorization: Bearer <token>)
 *   GET /avatar/<fichero>
 */

// Orígenes que pueden usar el proxy: el de tu GitHub Pages, sin ruta ni barra final.
const ALLOWED_ORIGINS = [
  'https://elcybercurioso.github.io',
];

const API = 'https://labs.hackthebox.com/api/v4/machine/profile/';
const AVATARS = 'https://htb-mp-prod-public-storage.s3.eu-central-1.amazonaws.com/avatars/';

const json = (status, error, headers) => Response.json({ error }, { status, headers });

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    if (!ALLOWED_ORIGINS.includes(origin)) return json(403, 'Origen no permitido');

    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return json(405, 'Método no permitido', cors);

    const { pathname } = new URL(request.url);
    const machine = /^\/machine\/([^/]{1,200})$/.exec(pathname);
    const avatar = /^\/avatar\/([\w-]+\.(png|jpe?g|webp|gif))$/i.exec(pathname);

    if (machine) {
      const token = request.headers.get('Authorization');
      if (!token) return json(401, 'Falta el token', cors);
      // «..» cambiaría la ruta de la API a la que se envía el token.
      let name;
      try { name = decodeURIComponent(machine[1]); } catch { return json(400, 'Nombre no válido', cors); }
      if (/^\.+$|[/\\]/.test(name)) return json(400, 'Nombre no válido', cors);
      const res = await fetch(API + encodeURIComponent(name), {
        headers: { Authorization: token, Accept: 'application/json', 'User-Agent': 'HTB-Cover-Generator/1.0' },
        redirect: 'manual',
      });
      return new Response(res.body, { status: res.status >= 300 && res.status < 400 ? 401 : res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    if (avatar) {
      const res = await fetch(AVATARS + avatar[1]);
      if (!res.ok) return json(404, 'Avatar no encontrado', cors);
      // El tipo sale de la extensión: el bucket puede servirlo como application/octet-stream.
      const type = `image/${avatar[2].toLowerCase().replace('jpg', 'jpeg')}`;
      return new Response(res.body, { headers: { ...cors, 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' } });
    }
    return json(404, 'Ruta no encontrada', cors);
  },
};
