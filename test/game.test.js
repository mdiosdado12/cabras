import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError, parseList, T, GOATS, TEAM } from '../public/game.js';

function setup(n, names) {
  let t = 0, s = 7;
  const g = new Game(() => t, () => (s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) g.join('p' + i, 'J' + i);
  g.names = names ?? list(44);
  g.go = (ms) => { t += ms; return g.tick(); };
  g.toBid = () => { while (g.phase !== 'bid' && g.phase !== 'compare') g.go(T.spin); };
  g.do = (i, type, x = {}) => g.act('p' + i, { type, round: g.round, ...x });
  return g;
}
const list = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1, name: 'N' + i }));

// Empieza una partida con el turno en p0.
function begin(n, names) {
  const g = setup(n, names), r = g.rnd;
  g.rnd = () => 0.9999; g.do(0, 'start'); g.rnd = r; g.toBid();
  assert.equal(g.turn, 'p0'); return g;
}

test('por turnos: abre el dueño, los demás suben o pasan por orden y gana quien subió el último', () => {
  const g = begin(3); assert.equal(g.speaker, 'p0');
  assert.throws(() => g.do(1, 'bid', { amount: 1 }), /no es tu turno/); assert.throws(() => g.do(0, 'pass'), /en cuántas/);
  assert.throws(() => g.do(0, 'bid', { amount: 21 }), /Como mucho puedes pujar 20/);
  g.do(0, 'bid', { amount: 2 }); assert.equal(g.speaker, 'p1');
  assert.throws(() => g.do(2, 'bid', { amount: 9 }), /no es tu turno/); assert.throws(() => g.do(1, 'bid', { amount: 2 }), /subir de 2/); assert.throws(() => g.do(1, 'match'), /Solo puede igualar/);
  g.do(1, 'bid', { amount: 4 }); g.do(2, 'bid', { amount: 6 }); assert.equal(g.speaker, 'p0');
  assert.throws(() => g.do(0, 'bid', { amount: 9 }), /iguala o pasa/);
  g.do(0, 'pass'); assert.equal(g.speaker, 'p1'); g.do(1, 'pass');
  assert.equal(g.sale.id, 'p2'); assert.equal(g.sale.how, 'puja'); assert.equal(g.player('p2').goats, GOATS - 6); assert.equal(g.player('p0').goats, GOATS);
  g.toBid(); assert.equal(g.turn, 'p1'); assert.equal(g.speaker, 'p1');
});

test('el dueño iguala cuando le vuelve el turno; quien queda por hablar aún puede subir', () => {
  const g = begin(3); g.do(0, 'bid', { amount: 0 }); g.do(1, 'bid', { amount: 3 }); g.do(2, 'bid', { amount: 5 });
  g.do(0, 'match'); assert.equal(g.speaker, 'p1'); assert.deepEqual(g.bid, { id: 'p0', amount: 5, matched: true });
  g.do(1, 'bid', { amount: 7 }); assert.equal(g.speaker, 'p2'); g.do(2, 'pass'); assert.equal(g.speaker, 'p0'); g.do(0, 'match');
  assert.equal(g.sale.id, 'p0'); assert.equal(g.sale.how, 'igualado'); assert.equal(g.player('p0').goats, GOATS - 7);
  const h = begin(2); h.do(0, 'bid', { amount: 0 }); h.do(1, 'bid', { amount: 7 }); h.do(0, 'match'); assert.equal(h.sale.id, 'p0'); assert.equal(h.player('p1').goats, GOATS);
});

test('si nadie sube, el dueño paga lo que dijo; si dijo 0, se la come', () => {
  const g = begin(3); g.do(0, 'bid', { amount: 4 }); g.do(1, 'pass'); g.do(2, 'pass'); assert.equal(g.sale.id, 'p0'); assert.equal(g.player('p0').goats, GOATS - 4); assert.equal(g.sale.how, 'puja');
  const h = begin(3); h.do(0, 'bid', { amount: 0 }); h.do(1, 'pass'); h.do(2, 'pass'); assert.equal(h.sale.how, 'tragado'); assert.equal(h.player('p0').goats, GOATS);
});

test('se salta a quien no le llega, y al dueño si no puede igualar', () => {
  const g = begin(4); g.player('p0').goats = 3; g.player('p2').goats = 4;
  g.do(0, 'bid', { amount: 1 }); g.do(1, 'bid', { amount: 4 }); assert.equal(g.speaker, 'p3'); g.do(3, 'pass'); assert.equal(g.sale.id, 'p1');
  const h = begin(2); h.do(0, 'bid', { amount: 20 }); assert.equal(h.sale.id, 'p0'); assert.equal(h.sale.price, 20);
});

test('si se acaba el tiempo, el dueño empieza en 0 y los demás pasan', () => {
  const g = begin(3); g.go(T.bid - 1); assert.equal(g.bid, null); g.go(1); assert.deepEqual(g.bid, { id: 'p0', amount: 0 }); assert.equal(g.speaker, 'p1');
  g.go(T.bid - 1); g.do(1, 'bid', { amount: 1 }); g.go(T.bid - 1); assert.equal(g.speaker, 'p2'); g.go(1); assert.equal(g.speaker, 'p0'); g.go(T.bid); assert.equal(g.sale.id, 'p1');
  g.toBid(); assert.throws(() => g.act('p1', { type: 'bid', round: 1, amount: 2 }), /cerrado/);
});

test('la pausa congela el reloj', () => {
  const g = begin(2); assert.throws(() => g.do(1, 'pause'), /Solo/);
  g.do(0, 'pause'); g.go(1e6); assert.equal(g.phase, 'bid');
  assert.throws(() => g.do(0, 'bid', { amount: 1 }), /pausa/);
  g.do(0, 'pause'); g.go(T.bid - 1); assert.equal(g.phase, 'bid');
});

test('1500 partidas al azar: siempre acaban, sin repetir nombres ni deber cabras', () => {
  for (let k = 0; k < 1500; k++) {
    const n = 2 + (k % 7), g = setup(n, list(n * 3 + (k % 5) * 6));
    for (let i = 0; i < k; i++) g.rnd();
    g.do(0, 'start');
    let steps = 0;
    while (g.phase !== 'compare') {
      assert.ok(++steps < 20000);
      if (k % 3 === 0 && g.players.length > 2 && g.rnd() < 0.01) { g.act(g.host, { type: 'kick', id: g.pick(g.players).id }); continue; }
      if (g.phase !== 'bid') { g.go(T.spin); continue; }
      const i = Math.floor(g.rnd() * n);
      try {
        const id = g.rnd() < 0.9 ? g.speaker : 'p' + i, x = g.rnd(); assert.ok(g.player(g.speaker));
        g.act(id, { type: x < 0.4 ? 'pass' : x < 0.6 ? 'match' : 'bid', round: g.round, amount: (g.bid?.amount ?? -1) + 1 + Math.floor(g.rnd() * 4) });
      } catch (e) { if (!(e instanceof GameError)) throw e; }
      if (g.rnd() < 0.1) g.go(T.bid);
    }
    if (g.players.length === n) assert.equal(g.log.length, n * TEAM);
    const out = g.log.map((s) => s.name);
    assert.equal(new Set(out).size, out.length);
    for (const p of g.players) {
      assert.equal(p.team.length, TEAM); assert.ok(p.goats >= 0);
      assert.equal(p.goats + p.team.reduce((a, x) => a + x.price, 0), GOATS);
    }
  }
});

test('el resultado se apunta a mano, solo quien manda, y se puede corregir', () => {
  const g = setup(3); g.phase = 'compare'; assert.throws(() => g.do(0, 'decide', { loser: 'p2' }), /cada uno/); g.local = true;
  assert.throws(() => g.do(1, 'decide', { loser: 'p2' }), /Solo/);
  assert.throws(() => g.do(0, 'decide', { loser: 'p2', winner: 'p2' }), /mismo/);
  assert.throws(() => g.do(0, 'decide', {}), /Elige/);
  g.do(0, 'decide', { loser: 'p2' }); assert.deepEqual(g.result, { losers: ['p2'], winners: [] });
  g.do(0, 'fix'); g.do(0, 'decide', { loser: 'p1', winner: 'p0' }); assert.deepEqual(g.result, { losers: ['p1'], winners: ['p0'] });
});

test('si se va quien iba ganando o quien tenía el turno, se repite la puja', () => {
  const g = begin(4); g.do(0, 'bid', { amount: 0 }); g.do(1, 'bid', { amount: 5 }); g.do(0, 'kick', { id: 'p1' });
  assert.equal(g.speaker, 'p0'); g.do(0, 'bid', { amount: 1 });
  assert.equal(g.phase, 'bid');
  g.do(2, 'bid', { amount: 5 }); g.do(0, 'kick', { id: 'p0' });
  assert.equal(g.turn, 'p2'); assert.equal(g.bid, null); assert.equal(g.host, 'p2');
  g.do(2, 'kick', { id: 'p3' }); assert.equal(g.phase, 'lobby');
});

test('lista numerada: respeta números, avisa de repetidos y líneas sueltas', () => {
  const r = parseList('Objetos para hoy\n1. Silla\n2) Mesa, con patas\n3 - Lámpara\n5: 2.5 litros de sangría\n6. silla\n');
  assert.deepEqual(r.items, [{ n: 1, name: 'Silla' }, { n: 2, name: 'Mesa, con patas' }, { n: 3, name: 'Lámpara' }, { n: 5, name: '2.5 litros de sangría' }]);
  assert.deepEqual(r.repeated, ['silla']); assert.deepEqual(r.skipped, ['Objetos para hoy']);
  assert.deepEqual(parseList('1. Uno 2. Dos 3. Tres').items.map((x) => x.name), ['Uno', 'Dos', 'Tres']);
  assert.deepEqual(parseList('7 vidas\nGato, Perro').items.map((x) => x.name), ['7 vidas', 'Gato', 'Perro']);
  assert.deepEqual(parseList('1\tUno\n2\tDos').items, [{ n: 1, name: 'Uno' }, { n: 2, name: 'Dos' }]);
  assert.equal(parseList(Array.from({ length: 200 }, (_, i) => `${i + 1}. Objeto ${i + 1}`).join('\n')).items.at(-1).n, 200);
});

test('un solo móvil: sin reloj, con deshacer, y se recupera al recargar', () => {
  let t = 0, g = new Game(() => t, () => 0.9999, true);
  for (const p of ['a', 'b', 'c']) g.table({ type: 'join', id: p, name: p });
  g.table({ type: 'setList', names: Array.from({ length: 200 }, (_, i) => `${i + 1}. Cosa ${i + 1}`).join('\n') });
  g.table({ type: 'start' }); t += T.spin; g.tick();
  assert.equal(g.turn, 'a'); t += 1e9; assert.equal(g.tick(), false);
  assert.throws(() => g.table({ type: 'assign', id: 'b', price: 21 }), /quedan 20/);
  assert.throws(() => g.table({ type: 'assign', id: 'b', price: -1 }), /válida/); assert.equal(g.undo.length, 0);
  g.table({ type: 'assign', id: 'b', price: 20 }); assert.equal(g.player('b').goats, 0);
  g.table({ type: 'undo' }); assert.equal(g.phase, 'bid'); assert.equal(g.player('b').goats, 20); assert.equal(g.player('b').team.length, 0);
  g = Game.load(JSON.parse(JSON.stringify(g.save())));
  g.table({ type: 'assign', id: 'a', price: 0 }); assert.equal(g.sale.how, 'tragado'); assert.equal(g.player('a').goats, 20);
  g.table({ type: 'next' }); assert.equal(g.phase, 'spin'); assert.equal(g.pool.length, 198); assert.equal(g.turn, 'b');
});

test('la sala se puede mostrar antes de empezar', () => {
  const g = setup(2); assert.equal(g.view('p0').players.length, 2); assert.equal(g.view('p0').names[0].n, 1);
});

test('la rueda lleva todos los que quedan y cualquiera puede salir', () => {
  const seen = new Set(); let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 3000; k++) {
    const g = new Game(() => 0, rnd, true); g.join('a', 'A'); g.join('b', 'B'); g.names = list(100); g.start('a');
    assert.equal(g.wheel.length, 100); assert.equal(g.wheel[g.wheelIndex], g.current.n); assert.equal(g.pool.length, 99); seen.add(g.current.n);
  }
  assert.equal(seen.size, 100);
});

test('sin lista no se puede empezar, y se puede vaciar', () => {
  const g = new Game(() => 0, Math.random); g.join('a', 'A'); g.join('b', 'B');
  assert.equal(g.names.length, 0); assert.throws(() => g.act('a', { type: 'start' }), /al menos 6/);
  g.act('a', { type: 'setList', names: 'uno\ndos\ntres' }); assert.equal(g.names.length, 3);
  assert.throws(() => g.act('b', { type: 'clearList' }), /Solo/);
  g.act('a', { type: 'clearList' }); assert.equal(g.names.length, 0);
});

test('un solo móvil: a la última persona que falta se le da gratis sin preguntar', () => {
  let t = 0; const g = new Game(() => t, Math.random, true); g.join('a', 'A'); g.join('b', 'B'); g.names = list(50); g.start('a');
  const spin = () => { t += T.spin; g.tick(); };
  for (let i = 0; i < 3; i++) { spin(); assert.equal(g.phase, 'bid'); g.table({ type: 'assign', id: 'a', price: 2 }); g.table({ type: 'next' }); }
  for (let i = 0; i < 3; i++) { spin(); assert.equal(g.phase, 'sold'); assert.equal(g.sale.id, 'b'); assert.equal(g.sale.price, 0); g.table({ type: 'next' }); }
  assert.equal(g.phase, 'compare'); assert.equal(g.player('b').goats, 20);
});

test('un solo móvil: si los demás no tienen cabras, se lo queda quien le toca sin preguntar', () => {
  let t = 0; const g = new Game(() => t, Math.random, true); g.join('a', 'A'); g.join('b', 'B'); g.names = list(50); g.start('a');
  const spin = () => { t += T.spin; g.tick(); };
  const first = g.turn, other = first === 'a' ? 'b' : 'a';
  spin(); g.table({ type: 'assign', id: other, price: 20 }); g.table({ type: 'next' });
  assert.equal(g.turn, other); spin(); assert.equal(g.phase, 'bid', 'el rival aún tiene cabras: se pregunta');
  g.table({ type: 'assign', id: first, price: 20 }); g.table({ type: 'next' });
  for (let i = 0; i < 4; i++) { const who = g.turn; spin(); assert.equal(g.phase, 'sold'); assert.equal(g.sale.id, who); assert.equal(g.sale.price, 0); g.table({ type: 'next' }); }
  assert.equal(g.phase, 'compare');
});

test('un solo móvil: gratis solo para quien le toca; sin cabras no se puja', () => {
  let t = 0; const g = new Game(() => t, Math.random, true); for (const x of ['a', 'b', 'c']) g.join(x, x.toUpperCase()); g.names = list(50); g.start('a');
  const spin = () => { t += T.spin; g.tick(); };
  spin(); const paul = g.players.find((p) => p.id !== g.turn).id;
  assert.throws(() => g.table({ type: 'assign', id: paul, price: 0 }), /quien le toca/); assert.equal(g.undo.length, 0);
  g.table({ type: 'assign', id: paul, price: 20 }); g.table({ type: 'next' });
  for (let i = 0; i < 3; i++) {
    spin(); assert.equal(g.phase, 'bid');
    if (g.turn === paul) { g.table({ type: 'assign', id: paul, price: 0 }); assert.equal(g.sale.how, 'tragado'); }
    else { for (const price of [0, 1]) assert.throws(() => g.table({ type: 'assign', id: paul, price })); g.table({ type: 'assign', id: g.turn, price: 1 }); }
    g.table({ type: 'next' });
  }
  assert.equal(g.player(paul).team.length, 2);
});

test('la rueda lleva todos los números, salteados y sin repetir', () => {
  let t = 0; const g = new Game(() => t, Math.random, true); g.join('a', 'A'); g.join('b', 'B'); g.names = list(100); g.start('a');
  const sorted = [...g.wheel].sort((x, y) => x - y);
  assert.notDeepEqual(g.wheel, sorted); assert.equal(new Set(g.wheel).size, 100); assert.equal(g.wheel[g.wheelIndex], g.current.n);
  assert.ok(g.wheel.filter((n, i) => i && n === g.wheel[i - 1] + 1).length < 15);
});

test('votación en línea: secreta, sin votarse a uno mismo, y se cierra con el último voto', () => {
  const g = setup(4); g.phase = 'compare';
  assert.throws(() => g.do(0, 'vote', { worst: 'p0' }), /ti no te/); assert.throws(() => g.do(0, 'vote', {}), /Elige/);
  assert.throws(() => g.do(0, 'vote', { worst: 'p1', best: 'p1' }), /mismo/); assert.throws(() => g.do(0, 'closeVote'), /nadie/);
  g.do(0, 'vote', { worst: 'p1' }); g.do(0, 'vote', { worst: 'p3', best: 'p1' });
  const v = g.view('p2'); assert.equal(v.vote, null); assert.equal(v.players[0].voted, true); assert.ok(!JSON.stringify(v).includes('worst'));
  assert.deepEqual(g.view('p0').vote, { worst: 'p3', best: 'p1' });
  g.do(1, 'vote', { worst: 'p3' }); g.do(2, 'vote', { worst: 'p3', best: 'p1' }); assert.equal(g.phase, 'compare'); g.do(3, 'vote', { worst: 'p0' });
  assert.equal(g.phase, 'result'); assert.deepEqual(g.result.losers, ['p3']); assert.deepEqual(g.result.winners, ['p1']); assert.equal(g.result.tally.p3.worst, 3);
  g.do(0, 'fix'); assert.equal(g.view('p0').vote, null);
});

test('votación en línea: en empate beben los empatados; quien manda puede cerrar; si alguien se va no se atasca', () => {
  const g = setup(4); g.phase = 'compare';
  g.do(0, 'vote', { worst: 'p1' }); g.do(1, 'vote', { worst: 'p0' }); assert.throws(() => g.do(1, 'closeVote'), /Solo/);
  g.do(0, 'closeVote'); assert.deepEqual(g.result.losers, ['p0', 'p1']);
  g.do(0, 'fix'); g.do(0, 'vote', { worst: 'p1' }); g.do(1, 'vote', { worst: 'p3', best: 'p2' }); g.do(2, 'vote', { worst: 'p1' });
  g.do(3, 'kick', { id: 'p3' }); assert.equal(g.phase, 'compare'); assert.equal(g.view('p1').vote, null);
  g.do(1, 'vote', { worst: 'p2' }); assert.equal(g.phase, 'result'); assert.deepEqual(g.result.losers, ['p1']);
});

test('en línea también: sin cabras el dueño empieza en 0, y si nadie puede pujar se la come', () => {
  const g = begin(2); g.do(0, 'bid', { amount: 0 }); g.do(1, 'bid', { amount: 20 }); g.do(0, 'pass'); assert.equal(g.player('p1').goats, 0);
  g.go(T.sold); assert.equal(g.turn, 'p1'); g.go(T.spin); assert.deepEqual(g.bid, { id: 'p1', amount: 0 }); assert.equal(g.speaker, 'p0'); g.do(0, 'pass'); assert.equal(g.sale.how, 'tragado');
  g.go(T.sold); assert.equal(g.turn, 'p0'); g.go(T.spin); assert.equal(g.phase, 'sold'); assert.equal(g.sale.id, 'p0'); assert.equal(g.sale.price, 0);
});

test('si se va quien está hablando, la palabra pasa al siguiente', () => {
  const g = begin(4); g.do(0, 'bid', { amount: 1 }); g.do(1, 'pass'); g.do(0, 'kick', { id: 'p2' }); assert.equal(g.speaker, 'p3'); assert.equal(g.bid.amount, 1);
  g.do(0, 'kick', { id: 'p3' }); assert.equal(g.sale.id, 'p0');
});
