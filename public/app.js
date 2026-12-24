import { Game, parseList } from './game.js';
import { qrSvg } from './qr.js';

// La versión de un solo archivo (APK y página suelta) no tiene servidor.
const SOLO = !!globalThis.CABRAS_SOLO;
// La app de Android lleva la página dentro y habla con el servidor por su dirección; en la web es el mismo sitio.
const SERVER = globalThis.CABRAS_SERVIDOR ?? '';
// La página de pruebas con varios móviles sustituye la red por mensajes entre ventanas.
const RED = globalThis.CABRAS_RED;
let L = null; // partida en este móvil; null si se juega en línea

const $ = (id) => document.getElementById(id), app = $('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const goat = '<svg class="goat" aria-hidden="true"><use href="#head"/></svg>';
const goats = (n) => `<span class="n">${n} ${n === 1 ? 'cabra' : 'cabras'}</span>`;
const COLORS = ['#dc3022', '#1f6fd6', '#7a3fb5', '#0f8a7a', '#e8730c', '#c2267a', '#5b4636', '#3a3f9e', '#96700a', '#247d3a', '#6b7280', '#0b7fa8'];
const SPIN = 5200;
const num = (x) => `<span class="num">${x.n}</span>`;

// ---------- memoria del móvil y conexión ----------
const store = { get(k) { try { return JSON.parse(localStorage.getItem((RED?.id ?? '') + k)); } catch { return null; } }, set(k, v) { k = (RED?.id ?? '') + k; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let session = store.get('cabras-sala'), S = null, es = null, endsAt = 0, screen = '', choice = {}, wake = null, install = null, toastTimer;

function toast(m, ms = 2800) { const t = $('toast'); t.textContent = m; t.className = 'on'; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), ms); }
async function post(path, data) {
  if (RED) return RED.post(path, data);
  let r, j;
  // El servidor gratuito se duerme: si tarda, se avisa.
  const slow = path === 'accion' ? 0 : setTimeout(() => toast('Despertando el servidor. Puede tardar un minuto…', 60e3), 2500);
  try { r = await fetch(SERVER + '/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }); j = await r.json(); }
  catch { throw new Error('Sin conexión. Inténtalo otra vez.'); }
  finally { if (slow) { clearTimeout(slow); $('toast').className = ''; } }
  if (!r.ok) throw new Error(j.error);
  return j;
}
function sync() {
  const old = S;
  S = JSON.parse(JSON.stringify(L.view(null)));
  S.ms = Math.max(0, L.deadline - Date.now()); store.set('cabras-local', L.save()); render(old);
}
const act = (type, extra = {}) => L ? (() => { try { L.table({ type, ...extra }); sync(); return true; } catch (e) { toast(e.message); return false; } })() : post('accion', { ...session, action: { type, round: S?.round, ...extra } }).then(() => true, (e) => { toast(e.message); return false; });

function connect() {
  es?.close();
  const got = (v) => { const old = S; S = v; endsAt = performance.now() + (S.ms ?? 0); render(old); };
  if (RED) { es = RED.listen(session, got, leave); return; }
  es = new EventSource(`${SERVER}/api/eventos?sala=${session.code}&token=${session.token}`);
  es.onmessage = (e) => got(JSON.parse(e.data));
  es.addEventListener('fuera', () => leave('Ya no estás en la sala.'));
  es.onerror = () => { if (es.readyState === 2) setTimeout(() => session && connect(), 1500); };
}
const setHash = (h) => { if (!RED && !SERVER) history.replaceState(null, '', h || '/'); };
function leave(msg) {
  es?.close(); es = S = session = null; screen = ''; store.set('cabras-sala', null);
  setHash(''); wake?.release?.().catch(() => {}); wake = null;
  home(); if (msg) toast(msg);
}
setInterval(() => { if (L?.tick()) sync(); }, 100);
function local(saved) {
  L = saved ? Game.load(saved) : new Game(Date.now, Math.random, true);
  const last = store.get('cabras-grupo');
  if (!saved && last) last.slice(0, 12).forEach((n) => { try { L.join(newId(), n); } catch {} });
  // Se vuelve a cargar la última lista usada en este móvil.
  if (!saved) try { L.table({ type: 'setList', names: store.get('cabras-lista') ?? '' }); } catch {}
  screen = ''; sync(); keepAwake();
}
const newId = () => Math.random().toString(36).slice(2, 10);
const keepAwake = async () => { try { if ((session || L) && document.visibilityState === 'visible') wake = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (session && document.visibilityState === 'visible') { connect(); keepAwake(); } else if (L) keepAwake(); });
setInterval(() => { if (session && document.visibilityState === 'visible') post('accion', { ...session, action: { type: 'ping' } }).catch(() => {}); }, 60e3);

// ---------- piezas ----------
const html = new WeakMap();
// Al redibujar un trozo se conserva el foco; si el botón ya no existe, pasa al siguiente que toque usar.
function set(id, h) {
  const e = $(id); if (!e || html.get(e) === h) return;
  const f = e.contains(document.activeElement) ? document.activeElement : null, mark = f && JSON.stringify({ ...f.dataset, armed: undefined, n: undefined });
  e.innerHTML = h; html.set(e, h);
  if (f) ([...e.querySelectorAll('button')].find((b) => JSON.stringify({ ...b.dataset, n: undefined }) === mark && !b.disabled) ?? app).focus({ preventScroll: true });
}
// Para lectores de pantalla: cuenta en voz alta lo que cambia.
const say = (m) => { const l = $('live'); if (l.textContent !== m) l.textContent = m; };

// ---------- ajustes: sonido y letra grande ----------
const pref = { sonido: true, grande: true, ...store.get('cabras-ajustes-2') };
const prefs = () => `<div class="prefs" role="group" aria-label="Ajustes">${[['sonido', 'Sonido'], ['grande', 'Letra grande']].map(([k, t]) => `<button data-do="pref" data-k="${k}" aria-pressed="${pref[k]}">${t}</button>`).join('')}</div>`;
const applyPrefs = () => document.documentElement.classList.toggle('grande', pref.grande);
applyPrefs();
let audio = null;
for (const ev of ['pointerdown', 'click']) document.addEventListener(ev, () => { if (!pref.sonido) return; try { audio ??= new AudioContext(); if (audio.state !== 'running') audio.resume(); } catch {} }, true);
function beep(freq, len, vol = 0.12, type = 'triangle', wait = 0) {
  if (!pref.sonido || audio?.state !== 'running') return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + wait;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
}
// Grito de cabra. Se prepara al abrir para que suene en el primer toque; en la versión de un archivo va incrustado.
let cry = null;
(async () => {
  const b64 = globalThis.CABRAS_GRITO, data = b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer : await (await fetch('/grito.mp3')).arrayBuffer();
  cry = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
})().catch(() => {});
const scream = () => {
  if (pref.sonido && cry) audio?.resume().then(() => { const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = cry; g.gain.value = 0.75; s.connect(g).connect(audio.destination); s.start(); }).catch(() => {});
};
// El mazo suena cuando el sello toca la tarjeta; al comérsela, bocados.
const hammer = () => { beep(180, 0.16, 0.4, 'square', 0.28); beep(120, 0.3, 0.4, 'square', 0.3); };
const munch = () => { for (let i = 0; i < 6; i++) { beep(150 + (i % 2) * 45, 0.07, 0.22, 'sawtooth', 0.45 + i * 0.26); beep(95, 0.09, 0.2, 'square', 0.5 + i * 0.26); } };

const P = (id) => S.players.find((p) => p.id === id);
const name = (p) => (p.id === S.me ? 'Tú' : esc(p.name));
const face = (p) => `<svg class="face" style="background:${COLORS[p.color]}" aria-hidden="true"><use href="#head"/></svg>`;
const trio = (p) => `<div class="trio">${[0, 1, 2].map((i) => (p.team[i] ? `<div><span class="small">${p.team[i].n}</span>${esc(p.team[i].name)}<span class="cost">${p.team[i].price ? `${p.team[i].price} ${goat}` : 'Se la come'}</span></div>` : '<div class="hole" aria-label="Hueco libre">?</div>')).join('')}</div>`;

// Trío en tres líneas, para que durante la puja quepan todos a la vista.
const lines = (p, ul, li) => `<${ul} class="lines">${[0, 1, 2].map((i) => { const x = p.team[i]; return x ? `<${li} class="li"><span>${esc(x.name)}</span><span class="n" aria-label="${x.price ? goats(x.price).replace(/<[^>]+>/g, '') : 'se la come'}">${x.price}</span></${li}>` : `<${li} class="li free">Libre</${li}>`; }).join('')}</${ul}>`;
const mini = (p, tags = '') => `<div class="mini ${p.id === (S.sale ?? S.bid)?.id ? 'lead' : ''} ${L || p.online ? '' : 'off'}"><div class="row">${face(p)}<b style="flex:1">${esc(p.name)}</b><b class="n">${p.goats} ${goat}</b></div>${tags}${lines(p, 'ul', 'li')}</div>`;
// La misma ficha, pero se toca para decir quién se lo lleva.
const buyCard = (p) => {
  const full = p.team.length === 3, broke = !p.goats, mine = p.id === S.turn, tag = full ? 'Completo' : broke ? (mine ? 'Se la come' : 'Sin cabras') : '';
  return `<button class="mini ${mine ? 'turn' : ''}" data-do="buyer" data-id="${p.id}" ${full || (broke && !mine) ? 'disabled' : ''}><span class="row">${face(p)}<b style="flex:1">${esc(p.name)}</b><b class="n">${p.goats} ${goat}</b></span>${tag ? `<span class="state">${tag}</span>` : ''}${lines(p, 'span', 'span')}</button>`;
};

const HERO = `<svg viewBox="0 4 390 632" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Una cabra subastadora con esmoquin y un mazo, delante de un telón rojo">
<path d="M-455 172H845V646H-455z" fill="#dc3022"/><path d="M-382 176h15l-4 470h-9zM-343 176h15l-4 470h-9zM-304 176h15l-4 470h-9zM-265 176h15l-4 470h-9zM-226 176h15l-4 470h-9zM-187 176h15l-4 470h-9zM-148 176h15l-4 470h-9zM-109 176h15l-4 470h-9zM-70 176h15l-4 470h-9zM-31 176h15l-4 470h-9zM8 176h15l-4 470h-9zM47 176h15l-4 470h-9zM86 176h15l-4 470h-9zM125 176h15l-4 470h-9zM164 176h15l-4 470h-9zM203 176h15l-4 470h-9zM242 176h15l-4 470h-9zM281 176h15l-4 470h-9zM320 176h15l-4 470h-9zM359 176h15l-4 470h-9zM398 176h15l-4 470h-9zM437 176h15l-4 470h-9zM476 176h15l-4 470h-9zM515 176h15l-4 470h-9zM554 176h15l-4 470h-9zM593 176h15l-4 470h-9zM632 176h15l-4 470h-9zM671 176h15l-4 470h-9zM710 176h15l-4 470h-9zM749 176h15l-4 470h-9zM788 176h15l-4 470h-9z" fill="#b32117"/><path d="M845 196Q812.5 236 780 196Q747.5 236 715 196Q682.5 236 650 196Q617.5 236 585 196Q552.5 236 520 196Q487.5 236 455 196Q422.5 236 390 196Q357.5 236 325 196Q292.5 236 260 196Q227.5 236 195 196Q162.5 236 130 196Q97.5 236 65 196Q32.5 236 0 196Q-32.5 236 -65 196Q-97.5 236 -130 196Q-162.5 236 -195 196Q-227.5 236 -260 196Q-292.5 236 -325 196Q-357.5 236 -390 196Q-422.5 236 -455 196V170H845z" fill="#b32117"/><path d="M845 196Q812.5 236 780 196Q747.5 236 715 196Q682.5 236 650 196Q617.5 236 585 196Q552.5 236 520 196Q487.5 236 455 196Q422.5 236 390 196Q357.5 236 325 196Q292.5 236 260 196Q227.5 236 195 196Q162.5 236 130 196Q97.5 236 65 196Q32.5 236 0 196Q-32.5 236 -65 196Q-97.5 236 -130 196Q-162.5 236 -195 196Q-227.5 236 -260 196Q-292.5 236 -325 196Q-357.5 236 -390 196Q-422.5 236 -455 196" fill="none" stroke="#1d1a2b" stroke-width="5"/><path d="M-455 168H845v10H-455z" fill="#1d1a2b"/>
<path d="M34 640C36 524 84 486 158 466H232C306 486 354 524 356 640Z" fill="#1d1a2b"/>
<path d="M150 462L195 590L240 462Z" fill="#fff6e3"/><path d="M160 398H230L236 474Q195 500 154 474Z" fill="#e6d8bf"/>
<path d="M154 464L132 482L150 510L136 520L190 600L195 590Z" fill="#3a3550"/><path d="M236 464L258 482L240 510L254 520L200 600L195 590Z" fill="#3a3550"/>

<g class="cab"><path d="M184 246C178 196 146 158 84 152C112 172 128 204 142 258Z" fill="#1d1a2b"/><path d="M108 163l12-7M126 181l17-12M138 204l22-13M146 228l27-12" stroke="#ffc62b" stroke-width="4" stroke-linecap="round"/><g transform="translate(390 0) scale(-1 1)"><path d="M184 246C178 196 146 158 84 152C112 172 128 204 142 258Z" fill="#1d1a2b"/><path d="M108 163l12-7M126 181l17-12M138 204l22-13M146 228l27-12" stroke="#ffc62b" stroke-width="4" stroke-linecap="round"/></g><path d="M140 276C112 256 74 262 46 296C78 322 116 320 142 308Z" fill="#fff6e3"/><path d="M132 284C110 272 84 276 66 295C88 309 112 309 134 301Z" fill="#f0a893"/><g transform="translate(390 0) scale(-1 1)"><path d="M140 276C112 256 74 262 46 296C78 322 116 320 142 308Z" fill="#fff6e3"/><path d="M132 284C110 272 84 276 66 295C88 309 112 309 134 301Z" fill="#f0a893"/></g>
<path d="M195 236C150 236 126 262 130 306C133 346 152 372 159 402C164 434 177 448 195 448C213 448 226 434 231 402C238 372 257 346 260 306C264 262 240 236 195 236Z" fill="#fff6e3"/><clipPath id="hf"><path d="M195 200h100v300h-100z"/></clipPath><path d="M195 236C150 236 126 262 130 306C133 346 152 372 159 402C164 434 177 448 195 448C213 448 226 434 231 402C238 372 257 346 260 306C264 262 240 236 195 236Z" fill="#e6d8bf" clip-path="url(#hf)"/>
<path d="M160 250Q166 222 186 226Q196 208 206 226Q226 222 230 250Q218 246 212 262Q203 250 195 272Q187 250 178 262Q172 246 160 250Z" fill="#fff6e3"/><path d="M195 215Q201 212 206 226Q226 222 230 250Q218 246 212 262Q203 250 195 272Z" fill="#e6d8bf"/>

<g class="shut"><circle cx="162" cy="314" r="14" fill="#ffc62b"/><rect x="151" y="311" width="22" height="8" rx="4" fill="#1d1a2b"/><path d="M144 312Q160 292 179 306L179 300Q160 282 143 303Z" fill="#1d1a2b"/><g transform="translate(390 0) scale(-1 1)"><circle cx="162" cy="314" r="14" fill="#ffc62b"/><rect x="151" y="311" width="22" height="8" rx="4" fill="#1d1a2b"/><path d="M144 312Q160 292 179 306L179 300Q160 282 143 303Z" fill="#1d1a2b"/></g><path d="M180 402Q195 396 210 402Q206 414 195 416Q184 414 180 402Z" fill="#1d1a2b"/><path d="M195 414V424M172 422Q184 434 195 424Q208 436 222 416" stroke="#1d1a2b" stroke-width="4.5" stroke-linecap="round" fill="none"/>
<path d="M176 442Q195 454 214 442Q214 476 192 504Q176 476 176 442Z" fill="#cdbb9c"/>
</g><g class="open"><circle cx="160" cy="312" r="21" fill="#fff" stroke="#1d1a2b" stroke-width="4"/><circle cx="160" cy="312" r="17" fill="#ffc62b"/><rect x="152" y="308.5" width="16" height="7" rx="3.5" fill="#1d1a2b"/><path d="M138 282Q156 268 178 280" stroke="#1d1a2b" stroke-width="6" stroke-linecap="round" fill="none"/><g transform="translate(390 0) scale(-1 1)"><circle cx="160" cy="312" r="21" fill="#fff" stroke="#1d1a2b" stroke-width="4"/><circle cx="160" cy="312" r="17" fill="#ffc62b"/><rect x="152" y="308.5" width="16" height="7" rx="3.5" fill="#1d1a2b"/><path d="M138 282Q156 268 178 280" stroke="#1d1a2b" stroke-width="6" stroke-linecap="round" fill="none"/></g><path d="M174 490Q195 500 216 490Q214 520 194 540Q176 520 174 490Z" fill="#cdbb9c"/><path d="M158 404C152 470 164 506 195 506C226 506 238 470 232 404Z" fill="#fff6e3"/><path d="M195 404H232C238 470 226 506 195 506Z" fill="#e6d8bf"/>
<path d="M168 426Q195 408 222 426C226 466 218 494 195 494C172 494 164 466 168 426Z" fill="#1d1a2b"/><path d="M177 474Q195 456 213 474Q209 490 195 490Q181 490 177 474Z" fill="#dc3022"/><path d="M176 424Q195 414 214 424V433H176Z" fill="#fff"/>
<path d="M180 394Q195 388 210 394Q206 406 195 408Q184 406 180 394Z" fill="#1d1a2b"/></g></g>
<path d="M192 512L156 494V534ZM198 512L234 494V534Z" fill="#dc3022"/><rect x="185" y="502" width="20" height="20" rx="5" fill="#b32117"/>

<g class="up"><g transform="translate(318 318) rotate(18) scale(0.95)" ><rect x="-6" y="10" width="12" height="104" rx="6" fill="#7a4a20"/><rect x="-42" y="-22" width="84" height="42" rx="5" fill="#7a4a20"/><rect x="-50" y="-27" width="20" height="52" rx="6" fill="#ffc62b"/><rect x="30" y="-27" width="20" height="52" rx="6" fill="#ffc62b"/><path d="M-30 4h60v16h-60z" fill="#5a3414"/></g>
<path d="M262 560C276 500 270 470 282 424L318 432C326 480 336 520 330 600Z" fill="#1d1a2b"/><path d="M278 432L284 408L322 416L320 442Z" fill="#fff6e3"/><path d="M280 412C276 392 284 380 302 380C320 382 328 396 324 420Z" fill="#4a3a35"/><path d="M301 381L303 400" stroke="#1d1a2b" stroke-width="3.500"/>
</g>
<path d="M20 566H370V586H20Z" fill="#5a3414"/><path d="M31 586H359V646H31Z" fill="#7a4a20"/><text x="195" y="619" font-family="Lilita,Impact,sans-serif" font-size="30" letter-spacing="1" text-anchor="middle" fill="#fff6e3">¿Quién da más?</text>
<g class="down"><path d="M300 566C296 520 306 480 336 484C366 492 380 536 366 566Z" fill="#1d1a2b"/><g transform="translate(258 525) rotate(-90) scale(.82)"><rect x="-6" y="10" width="12" height="80" rx="6" fill="#7a4a20"/><rect x="-42" y="-22" width="84" height="42" rx="5" fill="#7a4a20"/><path d="M-30 4h60v16h-60z" fill="#5a3414"/><rect x="-50" y="-27" width="20" height="52" rx="6" fill="#ffc62b"/><rect x="30" y="-27" width="20" height="52" rx="6" fill="#ffc62b"/></g><path d="M334 506L352 510L350 546L332 544Z" fill="#fff6e3"/><path d="M336 506C316 502 304 512 304 526C304 540 316 548 334 545Z" fill="#6a564e"/><path d="M304 526h16" stroke="#1d1a2b" stroke-width="3.5"/><g stroke="#fff6e3" stroke-width="6" stroke-linecap="round"><path d="M222 548l-14-8M226 526l-12-14"/></g></g><g class="open"><g transform="translate(72 396) rotate(-8)"><path d="M-62-32L-40-26-30-46-10-30 10-48 20-28 46-36 44-14 66-4 46 10 54 30 28 24 14 42-4 26-28 40-32 20-60 24-48 4-70-8-50-16Z" fill="#fff6e3" stroke="#1d1a2b" stroke-width="5" stroke-linejoin="round"/><text y="8" font-family="Lilita,Impact,sans-serif" font-size="25" text-anchor="middle" fill="#dc3022">¡BEEE!</text></g></g>
</svg>`;

// Rótulo dibujado: se estira hasta llenar el hueco que deja la cabra en cada móvil.
const LOGO = `<h1 class="logo" aria-label="Cabras"><svg viewBox="-3 -74 380 78" aria-hidden="true" font-family="Lilita,Impact,sans-serif" font-size="100" text-anchor="middle" fill="#1d1a2b"><text class="l" style="--i:0" x="28.1" y="0">C</text><text class="l" style="--i:1" x="91.8" y="0">A</text><text class="l" style="--i:2" x="157.3" y="0">B</text><text class="l" style="--i:3" x="219.5" y="0">R</text><text class="l" style="--i:4" x="284.8" y="0">A</text><text class="l" style="--i:5" x="347.1" y="0">S</text></svg></h1>`;

// ---------- inicio ----------
const RULES_LOCAL = `<ol>
      <li>Cada uno empieza con 20 cabras y tiene que conseguir tres.</li>
      <li>La ruleta saca un nombre de vuestra lista. Los que salen no se repiten.</li>
      <li>Cada nombre le toca a uno, por turnos. Pujáis en persona: puede igualar la puja más alta, y si nadie puja se la come sin gastar cabras.</li>
      <li>En la app tocas quién se lo lleva y cuántas cabras le ha costado. «Se la come» solo sale para quien le toca. Sin cabras no se puede pujar.</li>
      <li>Con todos los tríos completos, votáis en persona y apuntáis quién pierde.</li>
      <li>El peor trío se hace un hidalgo: la copa entera de un trago. Vale con agua o refresco.</li></ol>`;
const RULES = `<ol>
      <li>Cada uno empieza con 20 cabras y tiene que conseguir tres.</li>
      <li>La ruleta saca un nombre de la lista. Los que salen no se repiten.</li>
      <li>Cada nombre le toca a uno, por turnos. Esa persona habla primero y dice en cuántas cabras empieza. Puede empezar en 0.</li>
      <li>Los demás hablan por orden, uno a uno: o suben la puja o pasan. Quien pasa ya no vuelve en ese nombre.</li>
      <li>Cuando le vuelve el turno, el dueño puede igualar la puja o pasar.</li>
      <li>Se cierra cuando nadie más sube, y paga quien se lo lleva. Si empezó en 0 y nadie pujó, el dueño se la come.</li>
      <li>Sin cabras no se puede pujar: solo te quedas lo que te toque.</li>
      <li>Con todos los tríos completos, cada uno vota en secreto quién pierde. Si hay empate, beben todos los empatados.</li>
      <li>El peor trío se hace un hidalgo: la copa entera de un trago. Vale con agua o refresco.</li></ol>`;
// Partida a medias guardada en este móvil.
const pending = () => { const g = store.get('cabras-local'); return g && !['lobby', 'result'].includes(g.phase) ? g : null; };
function home() {
  screen = 'home';
  if (SOLO) {
    app.innerHTML = `<div class="poster">${HERO}${LOGO}</div><div class="stack">${pending() ? '<button class="main" data-do="resume">Seguir la partida</button><button data-do="local" data-sure="¿Seguro? Se cierra la empezada">Cerrarla y empezar otra</button>' : '<button class="main" data-do="local">Empezar partida</button>'}${prefs()}<details><summary>Cómo se juega</summary>${RULES_LOCAL}</details></div>`;
    return;
  }
  const invited = /^#[a-z]{4}$/i.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = SERVER || navigator.standalone || matchMedia('(display-mode:standalone)').matches;
  app.innerHTML = `<div class="poster">${HERO}${LOGO}</div>
  <div class="stack">
    <div><label for="name">Tu nombre</label><input id="name" maxlength="14" autocomplete="nickname" enterkeyhint="done" value="${esc(store.get('cabras-nombre') ?? '')}"></div>
    ${invited ? '' : '<button class="main" data-do="create">Crear una sala</button>'}
    <form id="joinForm" class="row"><input id="code" class="grow code" maxlength="4" autocomplete="off" autocapitalize="characters" aria-label="Código de la sala" placeholder="Código" value="${invited}"><button class="${invited ? 'main' : ''}">Entrar</button></form>
    ${pending() ? '<button data-do="resume">Seguir la partida de este móvil</button>' : ''}<button class="main solo" data-do="local" ${pending() ? 'data-sure="¿Seguro? Se cierra la empezada"' : ''}><svg viewBox="0 0 28 44" aria-hidden="true"><rect x="2" y="2" width="24" height="40" rx="6" fill="#ffc62b"/><rect x="5" y="7" width="18" height="27" rx="2" fill="#1d1a2b"/><circle cx="14" cy="38" r="2" fill="#1d1a2b"/><svg x="6" y="12" width="16" height="17"><use href="#head"/></svg></svg><span>Jugar en un solo móvil<small>Sin conexión a internet</small></span></button>
    ${invited ? '<button class="link" data-do="nohash">Prefiero crear otra sala</button>' : ''}
    ${standalone ? '' : `<button id="install" data-do="install" ${install || ios ? '' : 'hidden'}>Instalar en el móvil</button><p id="iosHelp" class="small" hidden>En Safari, toca Compartir y luego «Añadir a pantalla de inicio».</p>`}
    ${prefs()}<details><summary>Cómo se juega</summary>${RULES}</details>
  </div>`;
  $('joinForm').onsubmit = (e) => { e.preventDefault(); enter('entrar', { code: $('code').value.trim() }); };
}
// La subastadora pierde la compostura: grita y da mazazos antes de cambiar de pantalla.
async function shout() {
  const poster = document.querySelector('.poster');
  scream(); say('¡Beeee!');
  if (pref.sonido) audio?.resume().then(() => [0, 0.56, 1.12].forEach((t) => { beep(170, 0.12, 0.35, 'square', t); beep(110, 0.2, 0.35, 'square', t + 0.02); })).catch(() => {});
  if (poster && !matchMedia('(prefers-reduced-motion:reduce)').matches) { poster.classList.add('shout'); await new Promise((r) => setTimeout(r, 1700)); }
}
async function enter(path, data) {
  const n = $('name').value.trim();
  if (!n) { $('name').focus(); return toast('Escribe tu nombre.'); }
  store.set('cabras-nombre', n);
  try {
    session = await post(path, { ...data, name: n });
    store.set('cabras-sala', session); await shout(); setHash('#' + session.code); connect(); keepAwake();
  } catch (e) { toast(e.message); }
}

// ---------- pantallas ----------
const inviteUrl = () => `${RED ? 'https://cabras.example' : SERVER || location.origin}/#${session.code}`;
const SHELL = {
  lobby: () => `<div class="stack">
    ${L ? '<h1 style="font-size:2.5rem">Preparar partida</h1>' : `<h1 class="sr">Sala</h1><div class="ticket"><div><p>Código de la sala</p><div class="big">${esc(session.code)}</div></div><button data-do="share">Invitar</button></div>${S.host === S.me ? `<div class="scan">${qrSvg(inviteUrl())}<p>${RED ? 'Este código es de muestra: en la prueba, entra escribiendo las letras.' : 'Que lo escaneen con la cámara del móvil. También vale entrar en la web y escribir el código.'}</p></div>` : ''}`}
    <h2 id="count"></h2><div id="people" class="people"></div>
    ${L ? '<form id="joinLocal" class="row"><input id="who" class="grow" maxlength="14" autocomplete="off" aria-label="Nombre del jugador" placeholder="Nombre del jugador"><button>Añadir</button></form>' : ''}
    <h2 id="listTitle"></h2>
    <div id="pasteBox" class="stack" ${L || S.host === S.me ? '' : 'hidden'}><label for="paste" style="margin:0">Escribe o pega tu lista</label>
    <textarea id="paste" rows="7" placeholder="1. Primer nombre&#10;2. Segundo nombre&#10;3. Tercer nombre"></textarea><p id="preview" class="small" role="status"></p><button data-do="useList" id="useList">Usar esta lista</button></div>
    <form id="addForm" class="row"><input id="add" class="grow" maxlength="400" autocomplete="off" aria-label="Añadir uno suelto" placeholder="Añadir uno suelto"><button>Añadir</button></form>
    <details id="listBox"><summary><span id="listSum"></span></summary><div id="chips" class="chips"></div><div id="listTools" class="stack"></div></details></div>
    <div class="foot" id="foot"></div>`,
  game: () => `<div class="top"><span id="left" class="left"></span><span id="pauseBox"></span></div>
    <div id="stage" class="stage"></div><ol id="seats" class="seats" aria-label="Orden de la mesa"></ol><div id="controls"></div><div id="mine" class="mine"></div><div id="rivals" class="minis"></div>
    <div class="foot"><button class="link" data-do="quit" data-sure="¿Seguro? Pierdes tu sitio">Salir de la partida</button></div>`,
  table: () => `<div class="top"><span id="left" class="left"></span><span id="undoBox"></span></div><div id="stage" class="stage"></div><div id="controls"></div><div id="rivals" class="minis"></div><div class="foot"><button class="link" data-do="stopLocal" data-sure="¿Seguro? Se pierde la partida">Terminar la partida</button></div>`,
  compare: () => `<h1 style="font-size:2.5rem;margin:8px 0">¿Quién pierde?</h1><p id="decideHint"></p><div id="ballot" class="people" style="margin-top:16px"></div><div class="foot" id="foot"></div>`,
  result: () => `<div id="end" class="end"></div><div id="table" class="people"></div><div class="foot" id="foot"></div>`,
};
const kind = (p) => (['spin', 'bid', 'sold'].includes(p) ? (L ? 'table' : 'game') : p);

function render(old) {
  const k = kind(S.phase);
  if (screen !== k) {
    screen = k; choice = {}; app.innerHTML = SHELL[k](); scrollTo(0, 0); app.focus({ preventScroll: true });
    if (k === 'result') { say(`${S.result.losers.map((id) => P(id).name).join(' y ')}: hidalgo.`); scream(); }
    if (k === 'lobby') {
      $('paste').value = store.get('cabras-lista') ?? ''; preview(); $('paste').oninput = preview;
      if (L) $('joinLocal').onsubmit = async (e) => { e.preventDefault(); if (await act('join', { id: newId(), name: $('who').value })) { $('who').value = ''; $('who').focus(); store.set('cabras-grupo', S.players.map((p) => p.name)); } };
    }
    if (k === 'lobby') $('addForm').onsubmit = async (e) => { e.preventDefault(); const v = $('add').value; if (await act('addNames', { names: v })) $('add').value = ''; };
  }
  ({ lobby, game, table, compare, result })[k](old);
}

function preview() {
  const v = $('paste').value, { items, repeated, skipped } = parseList(v), some = (a) => a.slice(0, 3).map((x) => `«${x}»`).join(', ') + (a.length > 3 ? ' y más' : '');
  store.set('cabras-lista', v);
  $('useList').disabled = !items.length;
  $('preview').textContent = !v.trim() ? 'Uno por línea, con número o sin él. Vale copiada de WhatsApp, Notas o Excel.'
    : `${items.length} nombres, del ${items[0]?.n ?? 0} al ${items.at(-1)?.n ?? 0}.` + (repeated.length ? ` Repetidos que no entran: ${some(repeated)}.` : '') + (skipped.length ? ` Líneas sin número que no entran: ${some(skipped)}.` : '');
}

function lobby() {
  const host = !!L || S.host === S.me, need = S.players.length * 3, ok = S.players.length > 1 && S.names.length >= need;
  set('count', L ? `${S.players.length} jugadores` : `${S.players.length} en la sala`);
  set('people', S.players.map((p) => `<div class="who ${L || p.online ? '' : 'off'}">${face(p)}<b class="grow" style="flex:1">${esc(p.name)}${p.id === S.me ? ' (tú)' : ''}</b>${!L && p.id === S.host ? '<span class="tag">Manda</span>' : ''}${host && p.id !== S.me ? `<button data-do="kick" data-id="${p.id}" data-sure="¿Seguro?">${L ? 'Quitar' : 'Echar'}</button>` : ''}</div>`).join(''));
  set('listTitle', S.names.length ? `${S.names.length} en la ruleta` : 'Tu lista');
  set('chips', S.names.map((n) => (host ? `<button data-do="removeName" data-n="${n.n}" data-sure="¿Quitar?">${num(n)} ${esc(n.name)}</button>` : `<span>${num(n)} ${esc(n.name)}</span>`)).join(''));
  const why = S.players.length < 2 ? L ? 'Añade al menos dos jugadores.' : 'Falta gente: invita al menos a otra persona.' : S.names.length < need ? S.names.length ? `Faltan nombres en la lista: hacen falta ${need}.` : `Añade tu lista: hacen falta al menos ${need} nombres.` : '';
  $('listBox').hidden = !S.names.length; set('listSum', `Ver la lista (${S.names.length})`);
  set('listTools', S.names.length && host ? '<p class="small">Toca uno dos veces para quitarlo.</p><button data-do="clearList" data-sure="¿Seguro? Se vacía la ruleta">Vaciar la ruleta</button>' : '');
  set('foot', `${host ? `<button class="main" data-do="start" ${ok ? '' : 'disabled'}>Empezar la subasta</button>` : `<p class="note">Empieza ${esc(P(S.host).name)} cuando estéis todos.</p>`}${host && why ? `<p style="text-align:center">${why}</p>` : ''}<button class="link" data-do="${L ? 'stopLocal' : 'quit'}">${L ? 'Volver al inicio' : 'Salir de la sala'}</button>`);
}

function wheel() {
  const n = S.wheel.length, a = 360 / n, xy = (d, r) => { const t = ((d - 90) * Math.PI) / 180; return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`; };
  const fill = ['#dc3022', '#fff', '#1d1a2b', '#ffe08a'], ink = ['#fff', '#1d1a2b', '#fff', '#1d1a2b'], size = Math.min(15, 560 / n);
  const seg = S.wheel.map((w, i) => {
    const c = n % 4 === 1 && i === n - 1 && n > 1 ? 1 : i % 4;
    return `${n === 1 ? `<circle r="96" fill="${fill[0]}"/>` : `<path d="M0 0L${xy(i * a, 96)}A96 96 0 0 1 ${xy((i + 1) * a, 96)}Z" fill="${fill[c]}"/>`}<text transform="rotate(${((i + 0.5) * a - 90).toFixed(2)})" x="${n > 40 ? 93 : 84}" dy=".35em" text-anchor="end" font-size="${size.toFixed(2)}" fill="${ink[c]}">${w}</text>`;
  }).join('');
  return `<h1 class="sr">Gira la ruleta</h1><div class="wheel"><svg class="pin" viewBox="0 0 34 40" aria-hidden="true"><path d="M2 2h30L17 38z" fill="#1d1a2b"/></svg><div class="rim"></div><svg id="rot" viewBox="-104 -104 208 208" role="img" aria-label="Ruleta con ${n} números">${seg}</svg><div id="hub" class="hub" aria-hidden="true"></div></div>`;
}

let spun = 0;
function spinWheel() {
  set('stage', wheel());
  if (spun === S.round) return;
  spun = S.round;
  const n = S.wheel.length, nums = S.wheel, last = nums[S.wheelIndex], to = 360 * 6 - ((S.wheelIndex + 0.5) * 360) / n, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const hub = $('hub'), an = $('rot').animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${to}deg)` }], { duration: calm ? 1 : 4400, easing: 'cubic-bezier(.12,.7,.1,1)', fill: 'forwards' });
  an.currentTime = calm ? 1 : Math.max(0, SPIN - S.ms - 100);
  // El centro enseña en grande el número que pasa bajo el puntero, con un clic (sin pasar de unos 20 por segundo).
  let at = -1, beat = 0;
  (function tick() {
    if (!hub.isConnected) return;
    if (an.playState !== 'running') { hub.textContent = last; hub.classList.add('on'); return; }
    const deg = (360 - ((an.effect.getComputedTiming().progress * to) % 360)) % 360, k = Math.min(n - 1, Math.floor((deg * n) / 360));
    if (k !== at) { at = k; hub.textContent = nums[k]; const t = performance.now(); if (t - beat > 48) { beat = t; beep(900, 0.03, 0.06, 'square'); } }
    requestAnimationFrame(tick);
  })();
}
// Cuenta los objetos ya repartidos: es lo que falta para acabar, no lo que queda en la ruleta.
function progress() {
  const all = S.players.length * 3, done = S.players.reduce((n, p) => n + p.team.length, 0), at = S.phase === 'sold' ? done : done + 1;
  return `<b>Objeto ${at} de ${all}</b><span class="bar" aria-hidden="true"><i style="width:${(done / all) * 100}%"></i></span>`;
}
function announce(old) {
  const bid = S.bid && P(S.bid.id), turn = P(S.turn), w = S.sale && P(S.sale.id), who = (p) => (p.id === S.me ? 'Tú' : p.name);
  if (old && old.round === S.round && old.phase === S.phase && old.bid?.amount === S.bid?.amount && old.bid?.id === S.bid?.id && old.speaker === S.speaker) return;
  if (S.phase === 'spin') say(`Gira la ruleta. Turno: ${who(turn)}.`);
  if (S.phase === 'bid') say((bid ? `${who(bid)}: ${S.bid.amount}.` : `Sale el ${S.current.n}, ${S.current.name}. Turno: ${who(turn)}.`) + (bid && !L ? ` Habla: ${who(P(S.speaker))}.` : ''));
  if (S.phase === 'sold' && w) say(`${S.sale.name}, para ${w.id === S.me ? 'ti' : w.name}, ${S.sale.price ? 'por ' + S.sale.price : 'gratis'}.`);
  if (!old) return;
  if (S.phase === 'sold' && old.phase !== 'sold') { hammer(); if (!S.sale.price) munch(); }
  else if (S.phase === 'bid' && old.phase === 'spin') { beep(523, 0.15); beep(784, 0.3, 0.14, 'triangle', 0.13); }
  else if (S.phase === 'bid' && (S.bid?.amount ?? 0) > (old.bid?.amount ?? 0)) beep(440 + 25 * S.bid.amount, 0.14);
}
// Manda el nombre, tan grande como quepa; el número solo sirve para situarse en la ruleta.
const title = (x) => { const n = x.name.length; return `<div class="plate"><h1 style="--w:${Math.max(4, ...x.name.split(/[\s-]+/).map((w) => w.length))};--top:${n > 40 ? 1.75 : n > 28 ? 2.125 : n > 16 ? 2.75 : 4.25}rem">${esc(x.name)}</h1><small>Número ${x.n}</small></div>`; };

// ---------- adjudicado ----------
// La cabra se zampa el papel con el número: se cuela por la boca mientras mastica.
const eater = (n) => `<svg class="eater" viewBox="-4 4 108 100" aria-hidden="true"><defs><clipPath id="maw"><path d="M0 68h100v60H0z"/></clipPath></defs>
<path d="M37 32C35 16 24 7 10 9c10 5 14 14 16 27zM63 32C65 16 76 7 90 9c-10 5-14 14-16 27z" fill="#6d4118"/><path d="M30 40C18 33 8 36 3 45c9 7 19 8 28 5zM70 40c12-7 22-4 27 5-9 7-19 8-28 5z" fill="#f3b6a4"/>
<path d="M50 22c-16 0-24 10-23 24 1 16 6 30 23 30s22-14 23-30c1-14-7-24-23-24z" fill="#fff"/><path d="M50 22c16 0 24 10 23 24-1 16-6 30-23 30z" fill="#1d1a2b" opacity=".1"/>
<circle cx="39" cy="45" r="5.5" fill="#1d1a2b"/><circle cx="61" cy="45" r="5.5" fill="#1d1a2b"/><circle cx="40.5" cy="43.5" r="1.7" fill="#fff"/><circle cx="62.5" cy="43.5" r="1.7" fill="#fff"/><path d="M46 57h1M53 57h1" stroke="#1d1a2b" stroke-width="3" stroke-linecap="round"/>
<g class="jaw"><path d="M43 80h14l-7 18z" fill="#d9cdbf"/><ellipse cx="50" cy="71" rx="17" ry="12" fill="#fff"/><path d="M39 68q11 5 22 0" stroke="#1d1a2b" stroke-width="3" stroke-linecap="round" fill="none"/></g>
<g clip-path="url(#maw)"><g class="paper"><path d="M33 64h34v32l-5.7-4-5.7 4-5.600-4-5.600 4-5.7-4-5.7 4z" fill="#ffc62b" stroke="#1d1a2b" stroke-width="2.5" stroke-linejoin="round"/><text x="50" y="86" text-anchor="middle" font-family="Lilita,Impact,sans-serif" font-size="${n > 99 ? 16 : 19}" fill="#1d1a2b">${n}</text></g></g></svg>`;
function soldCard(w, s) {
  const ate = !s.price, step = payStep(s.price);
  return `<div class="lot sold ${ate ? 'ate' : ''}" style="--who:${COLORS[w.color]}"><p>${ate ? '¡Ñam, ñam!' : '¡Adjudicado!'}</p>${ate ? eater(S.current.n) : ''}${title(S.current)}<div class="now"><div class="to">${face(w)}<span>${esc(w.name)}${w.id === S.me ? ' (tú)' : ''} ${ate ? 'se la come' : `${s.how === 'igualado' ? 'iguala y se lo lleva' : 'se lo lleva'} por ${goats(s.price)}`}</span></div>${ate ? '' : `<div class="pay" aria-hidden="true"><div class="herd">${Array.from({ length: 20 }, (_, i) => `<svg class="goat ${i < w.goats ? '' : i < w.goats + s.price ? 'paid' : 'gone'}" ${i >= w.goats && i < w.goats + s.price ? `style="animation-delay:${PAY + (w.goats + s.price - 1 - i) * step}ms"` : ''}><use href="#head"/></svg>`).join('')}</div><b id="purse">${w.goats}</b></div>`}</div></div>`;
}
// Las cabras se van de una en una, con su cuenta atrás; entre todas nunca más de segundo y medio.
const PAY = 700, payStep = (n) => Math.min(170, 1500 / n);
function payOut(left, price) {
  const e = $('purse'); if (!e || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  e.textContent = left + price;
  for (let i = 1; i <= price; i++) setTimeout(() => { if (!e.isConnected) return; e.textContent = left + price - i; beep(620 - i * 14, 0.07, 0.14); }, PAY + (i - 1) * payStep(price));
}

// Un solo móvil: la puja es en persona. Se toca quién se lo lleva y después cuánto ha costado.
let buyer = null;
function table(old) {
  announce(old);
  const turn = P(S.turn), s = S.sale;
  if (S.phase !== 'bid' || !P(buyer)) buyer = null;
  set('left', progress());
  set('undoBox', S.undo ? '<button data-do="undo">Deshacer</button>' : '');
  if (S.phase === 'spin') spinWheel();
  else {
    set('stage', S.phase === 'sold' ? soldCard(P(s.id), s) : `<div class="lot bid"><p>Le toca a ${esc(turn.name)}</p>${title(S.current)}</div>`);
  }
  let c = '';
  if (S.phase === 'spin') c = `<p class="note">Este le toca a ${esc(turn.name)}</p>`;
  if (S.phase === 'sold') c = `<div class="bids two"><button class="main" data-do="next">${S.players.every((p) => p.team.length === 3) ? 'Comparar los tríos' : 'Girar la ruleta'}</button></div>`;
  if (S.phase === 'bid' && !buyer) c = `<h2 class="ask">¿Quién se lo lleva?</h2><div class="buyers">${S.players.map(buyCard).join('')}</div>`;
  if (buyer) { const p = P(buyer); c = `<div class="chosen">${face(p)}<h2>¿Cuántas cabras le ha costado a ${esc(p.name)}?</h2></div><div class="prices">${p.id === S.turn ? '<button class="free" data-do="assign" data-n="0">Se la come</button>' : ''}${Array.from({ length: p.goats }, (_, i) => `<button data-do="assign" data-n="${i + 1}" aria-label="${i + 1} ${i ? 'cabras' : 'cabra'}">${i + 1}</button>`).join('')}</div><button class="back" data-do="buyer">Elegir a otra persona</button>`; }
  set('controls', c);
  // Mientras se elige, las fichas ya son los botones: no se repiten debajo.
  set('rivals', S.phase === 'bid' ? '' : S.players.map((p) => mini(p)).join(''));
  if (old && old.phase !== S.phase) scrollTo(0, 0);
  if (old && S.phase === 'sold' && old.phase !== 'sold' && s.price) payOut(P(s.id).goats, s.price);
}

function game(old) {
  announce(old);
  const me = P(S.me), host = S.host === S.me, lead = S.bid && P(S.bid.id), full = me.team.length === 3, turn = P(S.turn), myTurn = S.turn === S.me;
  set('left', progress());
  set('pauseBox', host ? `<button data-do="pause">${S.paused ? 'Seguir' : 'Pausa'}</button>` : S.paused ? '<b>En pausa</b>' : '');

  if (S.phase === 'spin') spinWheel();
  else {
    const amt = S.bid?.amount, now = !lead ? `${face(turn)}<span>${myTurn ? 'Di en cuántas empieza' : esc(turn.name) + ' dice en cuántas empieza'}</span>`
      : !amt ? `${face(lead)}<span>${myTurn ? 'Te la comes' : esc(lead.name) + ' se la come'} si nadie puja</span>`
      : `${face(lead)}<span>${lead.id === S.me ? 'Vas ganando' : 'Gana ' + esc(lead.name)}</span><span class="big n">${amt} ${goat}</span>`;
    set('stage', S.phase === 'sold' && P(S.sale.id) ? soldCard(P(S.sale.id), S.sale) : `<div class="lot ${S.phase}"><p>${myTurn ? 'Te toca a ti' : 'Le toca a ' + esc(turn?.name ?? '')}</p>${title(S.current)}<div class="now">${now}</div><div class="time" id="time"><i></i></div></div>`);
  }

  const cur = S.bid?.amount ?? 0, talk = P(S.speaker), mine = S.phase === 'bid' && S.speaker === S.me;
  const nums = (from) => Array.from({ length: Math.max(0, me.goats - from + 1) }, (_, i) => from + i).map((n) => `<button data-do="bid" data-n="${n}" aria-label="${n} ${n === 1 ? 'cabra' : 'cabras'}" ${n === me.goats && n > 1 ? 'data-sure="¿Sí?"' : ''}>${n}</button>`).join('');
  let c;
  if (S.phase === 'spin') c = `<p class="note">${myTurn ? 'Este te toca a ti' : 'Este le toca a ' + esc(turn.name)}</p>`;
  else if (S.phase === 'sold') c = '';
  else if (S.paused) c = '<p class="note">Partida en pausa</p>';
  else if (mine && !lead) c = `<h2 class="ask">¿En cuántas empiezas?</h2><div class="prices"><button class="free" data-do="bid" data-n="0">Me la como</button>${nums(1)}</div>`;
  else if (mine && myTurn) c = `<h2 class="ask">Te toca hablar</h2><div class="bids two"><button class="main" data-do="match">Igualar con ${goats(cur)}</button><button class="pass" data-do="pass">Paso</button></div>`;
  else if (mine) c = `<h2 class="ask">Te toca hablar: sube o pasa</h2><div class="prices">${nums(cur + 1)}</div><div class="bids two"><button class="pass" data-do="pass">Paso</button></div>`;
  else c = `<p class="note">${full ? 'Ya tienes tu trío.' : lead?.id === S.me ? 'Vas ganando.' : me.passed ? 'Has pasado.' : !me.can ? 'No te llega para seguir.' : 'Espera tu turno.'} Habla ${esc(talk.name)}.</p>`;
  // La mesa, en el orden en que se habla: primero quien tiene el objeto.
  const at = S.players.findIndex((p) => p.id === S.turn), seats = [...S.players.slice(at), ...S.players.slice(0, at)];
  const word = (p) => { const w = S.said[p.id]; return p.id === S.speaker ? 'Habla' : p.team.length === 3 ? 'Trío hecho' : w === 'pasa' ? 'Pasa' : p.id !== S.bid?.id && lead && !p.can ? 'No le llega' : w === 'iguala' ? `Iguala ${cur}` : w === undefined ? 'Espera' : p.id === S.turn ? `Abre en ${w}` : `Sube a ${w}`; };
  set('seats', S.phase === 'bid' ? seats.map((p) => { const w = word(p); return `<li class="${p.id === S.speaker ? 'talk' : ['Pasa', 'No le llega', 'Trío hecho'].includes(w) ? 'done' : ''}" ${p.id === S.speaker ? 'aria-current="true"' : ''}><span class="row">${face(p)}<b>${name(p)}</b></span><span>${w}</span></li>`; }).join('') : '');
  set('controls', c);
  set('mine', `<div class="row"><h2 style="flex:1">Tus cabras</h2><span class="big n" style="font-size:1.625rem">${me.goats}</span></div><div class="herd" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => `<svg class="${i < me.goats ? '' : 'gone'}"><use href="#head"/></svg>`).join('')}</div>${trio(me)}`);
  set('rivals', S.players.filter((p) => p.id !== S.me).map((p) => mini(p, (!p.online ? '<span class="tag">Sin conexión</span>' : p.id === S.turn && S.phase !== 'bid' ? '<span class="tag">Le toca</span>' : '')
    + (host && !p.online ? `<button data-do="kick" data-id="${p.id}" data-sure="¿Seguro?">Echar</button>` : ''))).join(''));

  if (old && old.phase !== S.phase) scrollTo(0, 0);
  if (old && S.phase === 'sold' && old.phase !== 'sold' && S.sale.price) payOut(P(S.sale.id)?.goats ?? 0, S.sale.price);
  if (mine && !(old?.phase === 'bid' && old.speaker === S.me)) { navigator.vibrate?.([200, 80, 200]); if (old) { beep(660, 0.12, 0.18, 'triangle', 0.25); beep(880, 0.2, 0.18, 'triangle', 0.38); scrollTo(0, 0); } }
}
(function clock() {
  const t = screen === 'game' && S?.phase === 'bid' && $('time');
  if (t) { const ms = S.paused ? S.ms : Math.max(0, endsAt - performance.now()); t.firstChild.style.transform = `scaleX(${Math.min(1, ms / 20000)})`; t.classList.toggle('hurry', ms < 5000); }
  requestAnimationFrame(clock);
})();

const spent = (p) => p.team.reduce((n, x) => n + x.price, 0);
const both = (ids) => ids.map((id) => esc(P(id).name)).join(', ').replace(/, ([^,]*)$/, ' y $1');
// En un solo móvil se apunta lo que se ha votado en persona; en línea vota cada uno, en secreto.
function compare(old) {
  const host = S.host === S.me, voted = !!S.vote, wait = S.players.filter((p) => !p.voted);
  if (!L && voted && !old?.vote) choice = { worst: S.vote.worst, ...(S.vote.best && { best: S.vote.best }) };
  for (const k of ['best', 'worst']) if (!P(choice[k] ?? '')) delete choice[k];
  set('decideHint', L ? 'Votadlo entre todos y apunta aquí el resultado.' : 'Vota en secreto: quién tiene el peor trío y, si quieres, quién tiene el mejor.');
  set('ballot', S.players.map((p) => `<div class="rival ${choice.worst === p.id ? 'lead' : ''}"><div class="row">${face(p)}<b style="flex:1">${name(p)}</b><span class="n">Gastó ${goats(spent(p))}</span></div>${trio(p)}${L || p.id !== S.me ? `<div class="pickers"><button class="worst" data-do="choose" data-k="worst" data-id="${p.id}" aria-pressed="${choice.worst === p.id}" aria-label="Pierde ${esc(p.name)}">Pierde</button><button class="best" data-do="choose" data-k="best" data-id="${p.id}" aria-pressed="${choice.best === p.id}" aria-label="El mejor trío es de ${esc(p.name)}">El mejor</button></div>` : ''}</div>`).join(''));
  if (L) return set('foot', `<button class="main" data-do="decide" ${choice.worst ? '' : 'disabled'}>${choice.worst ? `Apuntar: bebe ${esc(P(choice.worst).name)}` : 'Elige quién pierde'}</button><p style="text-align:center">Marcar el mejor es opcional.</p>`);
  const sent = voted && S.vote.worst === choice.worst && (S.vote.best ?? undefined) === choice.best;
  set('foot', `${sent ? `<p class="note" role="status">Voto enviado. Falta${wait.length > 1 ? 'n' : ''} ${both(wait.map((p) => p.id))}.</p>` : `<button class="main" data-do="vote" ${choice.worst ? '' : 'disabled'}>${choice.worst ? `${voted ? 'Cambiar mi voto' : 'Votar'}: pierde ${esc(P(choice.worst).name)}` : 'Elige quién pierde'}</button><p style="text-align:center">${S.players.length - wait.length} de ${S.players.length} han votado.</p>`}${host && voted ? `<button data-do="closeVote" data-sure="¿Seguro? Falta gente por votar">Cerrar la votación ya</button>` : ''}<button class="link" data-do="quit" data-sure="¿Seguro? Pierdes tu sitio">Salir de la partida</button>`);
}

function result() {
  const r = S.result, host = !!L || S.host === S.me, out = (p) => r.losers.includes(p.id), top = (p) => r.winners.includes(p.id), mine = r.losers.includes(S.me), many = r.losers.length > 1;
  const order = [...S.players].sort((a, b) => top(b) - top(a) || out(a) - out(b)), votes = (p) => { const n = r.tally?.[p.id].worst; return n ? `, ${n} ${n === 1 ? 'voto' : 'votos'} en contra` : ''; };
  const confetti = Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#ffc62b', '#fff', '#1d1a2b', '#f3b6a4'][i % 4]};width:${7 + (i % 3) * 3}px;animation-delay:${((i * 13) % 24) / 10}s;animation-duration:${2.6 + ((i * 7) % 10) / 6}s"></i>`).join('');
  set('end', `<div class="confetti" aria-hidden="true">${confetti}</div><svg viewBox="0 0 310 215" role="img" aria-label="Una cabra muerta de risa junto a una copa que se vacía"><defs><clipPath id="cup"><path d="M34 14h92q8 96-46 104-54-8-46-104z"/></clipPath></defs>
    <g transform="translate(196 34) scale(.84)"><path d="M28 8h104q10 106-46 115v62h34q8 0 8 14H32q0-14 8-14h34v-62Q18 114 28 8z" fill="#fff" opacity=".3"/><g clip-path="url(#cup)"><g class="drain"><path d="M20 34q30-9 60 0t60 0v100H20z" fill="#ffc62b"/><path d="M80 34q30 9 60 0v100H80z" fill="#e5a314"/></g></g><path d="M44 24q-4 54 18 78" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".8"/></g>
    <g class="laugh"><g transform="translate(-4 0) scale(2.1)"><path d="M37 32C35 16 24 7 10 9c10 5 14 14 16 27zM63 32C65 16 76 7 90 9c-10 5-14 14-16 27z" fill="#6d4118"/><path d="M30 40C18 33 8 36 3 45c9 7 19 8 28 5zM70 40c12-7 22-4 27 5-9 7-19 8-28 5z" fill="#f3b6a4"/>
    <path d="M42 82h16l-8 18z" fill="#d9cdbf"/><path d="M50 22c-16 0-24 10-23 24 1 18 6 40 23 40s22-22 23-40c1-14-7-24-23-24z" fill="#fff"/><path d="M50 22c16 0 24 10 23 24-1 18-6 40-23 40z" fill="#1d1a2b" opacity=".1"/>
    <path d="M33 47q5-7 11 0M56 47q6-7 11 0" stroke="#1d1a2b" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M39 62h22q0 18-11 18T39 62z" fill="#1d1a2b"/><path d="M43 74q7-6 14 0-2 6-7 6t-7-6z" fill="#dc3022"/><path d="M42 62h16v4H42z" fill="#fff"/><path d="M46 56h1M53 56h1" stroke="#1d1a2b" stroke-width="3" stroke-linecap="round"/>
    <path class="tear" d="M30 51q-5 7-1 9 5 1 4-4zM70 51q5 7 1 9-5 1-4-4z" fill="#7cc7f2"/></g></g></svg>
    <h1>${mine && !many ? 'Te toca hidalgo' : `${both(r.losers)}, hidalgo`}</h1><p>${many ? `Empate: ${mine ? 'bebéis' : 'beben'} ${r.losers.length === 2 ? 'los dos' : `los ${r.losers.length}`}. De un trago y sin dejar gota.` : 'El peor trío de la noche. De un trago y sin dejar gota.'}</p>`);
  set('table', order.map((p) => { return `<div class="rival ${out(p) ? 'lead' : ''}"><div class="row">${face(p)}<b style="flex:1">${name(p)}</b>${top(p) ? '<span class="tag top1">Mejor trío</span>' : out(p) ? '<span class="tag">Bebe</span>' : ''}</div>${trio(p)}<p class="small">Gastó ${goats(spent(p))}, le sobraron ${p.goats}${votes(p)}</p></div>`; }).join(''));
  set('foot', (host ? `<button class="main" data-do="again">Jugar otra vez</button><button data-do="fix" ${L ? '' : 'data-sure="¿Seguro? Se vota otra vez"'}>${L ? 'Corregir el resultado' : 'Repetir la votación'}</button>` : `<p class="note">${esc(P(S.host).name)} puede empezar otra partida.</p>`) + `<button class="link" data-do="${L ? 'stopLocal' : 'quit'}">${L ? 'Volver al inicio' : 'Salir de la sala'}</button>`);
}

// ---------- acciones ----------
const DO = {
  clearList: async () => { if (await act('clearList')) { $('paste').value = ''; preview(); } },
  local: async () => {
    await shout();
    const g = store.get('cabras-local'); local(g?.phase === 'lobby' ? g : null);
  },
  resume: () => local(pending()),
  pref: (d) => { pref[d.k] = !pref[d.k]; store.set('cabras-ajustes-2', pref); applyPrefs(); document.querySelectorAll(`[data-do=pref][data-k=${d.k}]`).forEach((b) => b.setAttribute('aria-pressed', pref[d.k])); },
  stopLocal: () => { L = S = null; store.set('cabras-local', null); wake?.release?.().catch(() => {}); home(); scrollTo(0, 0); },
  useList: async () => { if (await act('setList', { names: $('paste').value })) toast('Lista cargada en la ruleta.'); },
  // A quien le toca y no tiene cabras solo le puede salir gratis: no hace falta preguntar.
  buyer: (d) => { buyer = d.id ?? null; if (buyer && buyer === S.turn && !P(buyer).goats) return act('assign', { id: buyer, price: 0 }); table(S); scrollTo(0, 0); },
  assign: (d) => act('assign', { id: buyer, price: +d.n }),
  create: () => enter('crear', {}),
  forget: () => leave(),
  nohash: () => { setHash(''); home(); },
  install: async () => { if (install) { install.prompt(); install = null; $('install').hidden = true; } else $('iosHelp').hidden = false; },
  share: async () => {
    const url = inviteUrl(), text = `Entra en mi sala de Cabras. Código: ${session.code}`;
    if (globalThis.Movil) return globalThis.Movil.compartir(`${text}\n${url}`);
    if (navigator.share) return navigator.share({ title: 'Cabras', text, url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch { toast(url); }
  },
  quit: async () => { const id = S.me; es?.close(); await post('accion', { ...session, action: { type: 'kick', id } }).catch(() => {}); leave(); },
  kick: async (d) => { await act('kick', { id: d.id }); if (L) store.set('cabras-grupo', S.players.map((p) => p.name)); },
  removeName: (d) => act('removeName', { n: +d.n }),
  bid: (d) => act('bid', { amount: +d.n }),
  choose: (d) => { const other = d.k === 'best' ? 'worst' : 'best'; if (choice[d.k] === d.id) delete choice[d.k]; else choice[d.k] = d.id; if (choice[other] === d.id) delete choice[other]; compare(S); },
  decide: () => act('decide', { loser: choice.worst, winner: choice.best }),
  vote: () => act('vote', { worst: choice.worst, best: choice.best }),
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  // Lo que no tiene vuelta atrás pide un segundo toque.
  if (b.dataset.sure && !b.dataset.armed) { const was = b.innerHTML; b.dataset.armed = 1; b.textContent = b.dataset.sure; say(`${b.dataset.sure} Toca otra vez para confirmar.`); setTimeout(() => { delete b.dataset.armed; b.innerHTML = was; }, 2500); return; }
  const f = DO[b.dataset.do]; b.disabled = true;
  try { await (f ? f(b.dataset) : act(b.dataset.do)); } finally { b.disabled = false; if (!document.activeElement || document.activeElement === document.body) app.focus({ preventScroll: true }); }
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; if ($('install')) $('install').hidden = false; });
if (!SOLO && !RED) fetch(SERVER + '/salud').catch(() => {});
if (!SOLO && !RED && !SERVER) { addEventListener('hashchange', () => { if (!session && !L) home(); }); navigator.serviceWorker?.register('/sw.js').catch(() => {}); }

if (SOLO || RED) session = null;
if (RED) { document.documentElement.style.scrollbarWidth = 'none'; pref.sonido &&= RED.id === 'movil1-'; globalThis.CABRAS_ENTRA = (x) => { session = x; L = S = null; screen = ''; connect(); }; }
if (session && location.hash && location.hash.slice(1).toUpperCase() !== session.code) { session = null; }
if (session) {
  // Al volver a abrirla con una sala a medias, se ve algo hasta que conteste el servidor.
  app.innerHTML = '<div class="end"><h1>Volviendo a tu sala</h1><p role="status">Si el servidor estaba dormido, puede tardar un minuto.</p></div><div class="foot"><button data-do="forget">Ir al inicio</button></div>';
  connect(); keepAwake();
} else home();
