// Un móvil de verdad no enseña la barra de desplazamiento.
document.documentElement.style.scrollbarWidth = 'none';
// Solo en la vista previa: salta a una pantalla con datos de ejemplo.
addEventListener('message', (e) => {
  const k = e.source === parent && e.data?.pantalla; if (!k) return;
  L = S = null; screen = ''; choice = {}; store.set('cabras-local', null);
  if (k === 'inicio') return home();
  L = new Game(Date.now, Math.random, true);
  ['Ana', 'Lucía', 'Pablo', 'Sara'].forEach((n) => L.join(newId(), n));
  if (!store.get('cabras-lista')) store.set('cabras-lista', 'Tortilla con cebolla\nCroquetas\nJamón ibérico\nPaella\nPizza\nHamburguesa\nKebab\nSushi\nTacos\nPatatas bravas\nCalamares\nGazpacho\nSalmorejo\nCocido\nFabada\nMacarrones con chorizo\nLasaña\nCachopo\nPollo asado\nAlitas\nChurros\nTorrijas\nTarta de queso\nHelado');
  try { L.table({ type: 'setList', names: store.get('cabras-lista') }); } catch {}
  if (L.names.length < 12) L.table({ type: 'setList', names: Array.from({ length: 24 }, (_, i) => `Ejemplo ${i + 1}`).join('\n') });
  const spinNow = () => { L.deadline = 0; L.tick(); };
  const sell = () => { const p = L.players.find((x) => x.id === L.turn), q = Math.random() < 0.3 ? p : L.pick(L.players.filter((x) => L.open(x))); L.table({ type: 'assign', id: q.id, price: q === p ? 0 : 1 + Math.floor(Math.random() * Math.min(7, L.max(q))) }); };
  if (k !== 'preparar') L.table({ type: 'start' });
  if (['puja', 'precio', 'adjudicado'].includes(k)) spinNow();
  if (k === 'adjudicado') sell();
  if (['comparar', 'final'].includes(k)) while (L.phase !== 'compare') { spinNow(); if (L.phase === 'bid') sell(); L.table({ type: 'next' }); }
  if (k === 'final') L.table({ type: 'decide', loser: L.players[2].id, winner: L.players[1].id });
  sync();
  if (k === 'precio') { buyer = L.players[1].id; table(S); }
});
