// Servidor de Cabras: sirve la app y sincroniza las salas (SSE + POST). Sin dependencias.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import path from 'node:path';
import { Game, GameError } from './public/game.js';

const PUBLIC = path.join(import.meta.dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', IDLE = 3 * 3600e3, HOST_GRACE = 25e3, MAX_ROOMS = 1000;
const rooms = new Map(); // código -> { game, tokens: token->id, streams: id->Set<res>, seen: id->ms, touched }

const online = (room) => (id) => !!room.streams.get(id)?.size;
function push(room) {
  for (const [id, set] of room.streams) {
    if (!room.game.player(id)) { for (const r of set) r.end('event: fuera\ndata: {}\n\n'); room.streams.delete(id); continue; }
    const msg = `data: ${JSON.stringify(room.game.view(id, online(room)))}\n\n`;
    for (const r of set) r.write(msg);
  }
  for (const [t, id] of room.tokens) if (!room.game.player(id)) room.tokens.delete(t);
}
function newCode() {
  for (;;) { const c = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (!rooms.has(c)) return c; }
}
async function body(req) {
  req.setEncoding('utf8');
  let s = '';
  for await (const c of req) { s += c; if (s.length > 60000) throw new GameError('Demasiado texto.'); }
  try { return JSON.parse(s) ?? {}; } catch { throw new GameError('Petición no válida.'); }
}
const json = (res, code, data) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));

function enter(code, room, name) {
  const id = randomBytes(6).toString('hex'), token = randomBytes(18).toString('base64url');
  room.game.join(id, name);
  room.tokens.set(token, id); room.seen.set(id, Date.now()); room.touched = Date.now();
  return { code, token };
}

async function api(req, res, url) {
  // La app de Android llama desde fuera de la web. No hay cookies: cada petición lleva su propia clave de sala.
  res.setHeader('access-control-allow-origin', '*');
  if (req.method === 'OPTIONS') return res.writeHead(204, { 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400' }).end();
  if (url.pathname === '/api/eventos') {
    const room = rooms.get(url.searchParams.get('sala')), id = room?.tokens.get(url.searchParams.get('token'));
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    if (!id) return res.end('event: fuera\ndata: {}\n\n');
    if (!room.streams.has(id)) room.streams.set(id, new Set());
    room.streams.get(id).add(res);
    res.on('close', () => { room.streams.get(id)?.delete(res); room.seen.set(id, Date.now()); push(room); });
    res.write('retry: 1000\n\n');
    return push(room);
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido.' });
  const b = await body(req);
  if (url.pathname === '/api/crear') {
    if (rooms.size >= MAX_ROOMS) throw new GameError('Hay demasiadas salas abiertas. Prueba en un rato.');
    const code = newCode(), room = { game: new Game(), tokens: new Map(), streams: new Map(), seen: new Map() };
    const r = enter(code, room, b.name);
    rooms.set(code, room);
    return json(res, 200, r);
  }
  const code = String(b.code ?? '').toUpperCase(), room = rooms.get(code);
  if (!room) return json(res, 404, { error: 'No existe ninguna sala con ese código.' });
  if (url.pathname === '/api/entrar') { const r = enter(code, room, b.name); push(room); return json(res, 200, r); }
  if (url.pathname === '/api/accion') {
    const id = room.tokens.get(b.token);
    if (!id) return json(res, 403, { error: 'Ya no estás en esta sala.' });
    room.touched = Date.now();
    if (b.action?.type !== 'ping') {
      room.game.tick();
      try { room.game.act(id, b.action); } finally { push(room); }
      if (!room.game.players.length) rooms.delete(code);
    }
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'No encontrado.' });
}

async function file(res, pathname) {
  let p; try { p = path.normalize(decodeURIComponent(pathname)); } catch { return res.writeHead(400).end(); }
  const full = path.join(PUBLIC, p === '/' ? 'index.html' : p);
  if (!full.startsWith(PUBLIC + path.sep)) return res.writeHead(404).end();
  try {
    const data = await readFile(full);
    res.writeHead(200, { 'content-type': TYPES[path.extname(full)] ?? 'application/octet-stream', 'cache-control': full.endsWith('.woff2') ? 'public, max-age=31536000' : 'no-cache', 'x-content-type-options': 'nosniff' }).end(data);
  } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No encontrado'); }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/salud') return res.writeHead(200, { 'access-control-allow-origin': '*' }).end('ok');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    await file(res, url.pathname);
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof GameError) return json(res, 400, { error: e.message });
    console.error(e); json(res, 500, { error: 'Algo ha fallado en el servidor.' });
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const { game } = room, on = online(room);
    let changed = game.tick();
    // Si quien manda pierde la conexión un rato, pasa el mando a otro.
    if (game.host && !on(game.host) && now - (room.seen.get(game.host) ?? 0) > HOST_GRACE) {
      const next = game.players.find((p) => on(p.id));
      if (next) { game.host = next.id; changed = true; }
    }
    if (changed) push(room);
    if (now - room.touched > IDLE) { for (const s of room.streams.values()) for (const r of s) r.end('event: fuera\ndata: {}\n\n'); rooms.delete(code); }
  }
}, 100);
setInterval(() => { for (const room of rooms.values()) for (const s of room.streams.values()) for (const r of s) r.write(': vivo\n\n'); }, 15e3);

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Cabras en http://localhost:${port}`));
