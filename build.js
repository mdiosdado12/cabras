// Une toda la app en un solo HTML que funciona sin servidor: dist/cabras.html
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs';
const f = (p) => read(new URL('public/' + p, import.meta.url), 'utf8');
const data = (p, type) => `data:${type};base64,${read(new URL('public/' + p, import.meta.url)).toString('base64')}`;
const css = f('style.css').replace(/url\(\/fonts\/([^)]+)\)/g, (_, n) => `url(${data('fonts/' + n, 'font/woff2')})`);
const js = ['game.js', 'qr.js', 'app.js'].map((p) => f(p).replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n');
const search = '<meta name="claude:search" content="Juego de subastas para fiestas en un solo móvil. Cada cual añade su lista de nombres, una ruleta saca números y los jugadores pujan con 20 cabras hasta completar un trío; al final se votan en persona y se apunta quién pierde. Estética de cartel de feria, amarillo y rojo, con cabras dibujadas.">';
const html = f('index.html').replace('</title>', () => '</title>\n' + search).replace(/^<link .*\n/gm, '')
  .replace('</head>', () => `<style>${css}</style>\n</head>`)
  .replace(/<script type="module".*<\/script>/, () => `<script>globalThis.CABRAS_SOLO = true; globalThis.CABRAS_GRITO = '${read(new URL('public/grito.mp3', import.meta.url)).toString('base64')}';</script>\n<script type="module">\n${js}\n</script>`);
mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/cabras.html', import.meta.url), html);

// Vista previa para retocar: la misma app dentro de un móvil dibujado.
mkdirSync(new URL('dist/preview/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/preview/index.html', import.meta.url), read(new URL('preview/index.html', import.meta.url), 'utf8'));
writeFileSync(new URL('dist/preview/cabras.html', import.meta.url), html.replace(/<\/script>(?![\s\S]*<\/script>)/, () => read(new URL('preview/demo.js', import.meta.url), 'utf8') + '</script>'));

// Prueba del modo en línea: tres móviles en una página, con la sala simulada dentro de ella.
mkdirSync(new URL('dist/online/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/online/index.html', import.meta.url), read(new URL('preview/online.html', import.meta.url), 'utf8').replace('/*JUEGO*/', () => f('game.js').replace(/^export /gm, '')));
writeFileSync(new URL('dist/online/movil.html', import.meta.url), html.replace(search, '').replace('globalThis.CABRAS_SOLO = true;', () => read(new URL('preview/red.js', import.meta.url), 'utf8')));

// Para la app de Android: lo mismo, pero con salas en el servidor.
const server = process.env.CABRAS_SERVIDOR ?? 'https://cabras.onrender.com';
writeFileSync(new URL('dist/app.html', import.meta.url), html.replace('globalThis.CABRAS_SOLO = true;', () => `globalThis.CABRAS_SERVIDOR = ${JSON.stringify(server)};`));
