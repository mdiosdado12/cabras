// Reglas del juego, sin red. El tiempo y el azar se inyectan para poder probarlas.

export const GOATS = 20, TEAM = 3, MAX_PLAYERS = 12, MAX_NAMES = 500;
export const T = { spin: 5200, bid: 20000, sold: 4000 };

export class GameError extends Error {}
const no = (m) => { throw new GameError(m); };
const clean = (s, n) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, n).trim();
const key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const same = (a, b) => key(a) === key(b);

// Lee una lista pegada. Si viene enumerada respeta sus números; si no, numera por orden.
export function parseList(text) {
  text = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  const mark = /^\s*(?:n?[º°]\s*)?(\d{1,4})\s*[.)\-–:ºª°]+(?!\d)\s*(\S.*)$/i, loose = /^\s*(\d{1,4})\s+(\S.*)$/;
  if (!text.includes('\n') && mark.test(text)) text = text.replace(/[\s,;]+(?=\d{1,4}\s*[.)](?!\d)\s*\S)/g, '\n');
  let lines = text.split('\n').filter((l) => l.trim());
  let hits = lines.map((l) => mark.exec(l));
  if (hits.filter(Boolean).length < lines.length / 2) {
    // «1 Silla» sin punto solo cuenta como número si van seguidos.
    const l2 = lines.map((l) => loose.exec(l));
    hits = lines.length > 1 && l2.every((h, i) => h && +h[1] === +l2[0][1] + i) ? l2 : [];
  }
  const numbered = hits.length > 0;
  if (!numbered) lines = text.split(/[\n,;]+/);
  const items = [], late = [], seen = new Set(), used = new Set(), repeated = [], skipped = [];
  lines.forEach((l, i) => {
    if (numbered && !hits[i]) { skipped.push(clean(l, 60)); return; }
    const name = clean(numbered ? hits[i][2] : l, 60), n = numbered ? +hits[i][1] : 0;
    if (!name) return;
    if (seen.has(key(name))) { repeated.push(name); return; }
    seen.add(key(name));
    const it = { n, name };
    if (!n || used.has(n)) late.push(it); else used.add(n);
    items.push(it);
  });
  let next = numbered ? Math.max(0, ...used) : 0;
  for (const it of late) it.n = ++next;
  items.sort((a, b) => a.n - b.n);
  return { items, repeated, skipped };
}

export class Game {
  // local: un solo móvil para todos, sin reloj; cada paso se confirma a mano y se puede deshacer.
  constructor(now = Date.now, rnd = Math.random, local = false) {
    Object.assign(this, { now, rnd, local, undo: [], passed: [], said: {}, speaker: null, raiser: null, votes: {}, players: [], host: null, phase: 'lobby', names: [], round: 0, paused: null, log: [], nextColor: 0 });
  }
  pick(list) { return list[Math.floor(this.rnd() * list.length)]; }
  player(id) { return this.players.find((p) => p.id === id); }
  open(p) { return TEAM - p.team.length; }
  slots() { return this.players.reduce((n, p) => n + this.open(p), 0); }
  // Se puede gastar todo de golpe: sin cabras ya no se puja y solo queda comerse lo que toque.
  max(p) { return this.open(p) ? p.goats : 0; }
  // ¿Le queda algo que decir? El dueño puede igualar; los demás tienen que subir.
  canTalk(p) { return p.id !== this.bid?.id && !this.passed.includes(p.id) && this.open(p) > 0 && (p.id === this.turn ? p.goats >= (this.bid?.amount ?? 0) : p.goats > (this.bid?.amount ?? 0)); }

  join(id, rawName) {
    if (this.phase !== 'lobby') no('La partida ya ha empezado. Espera a la siguiente.');
    if (this.players.length >= MAX_PLAYERS) no('La sala está llena.');
    const name = clean(rawName, 14);
    if (!name) no('Escribe tu nombre.');
    if (this.players.some((p) => same(p.name, name))) no('Ya hay alguien con ese nombre.');
    this.players.push({ id, name, color: this.nextColor++ % MAX_PLAYERS, goats: GOATS, team: [] });
    this.host ??= id;
  }

  needHost(id) { if (id !== this.host) no('Solo puede hacerlo quien creó la sala.'); }
  needPhase(...f) { if (!f.includes(this.phase)) no('Eso ya no se puede hacer.'); }

  act(id, a) {
    if (!this.player(id)) no('Ya no estás en esta sala.');
    switch (a?.type) {
      case 'clearList':
        this.needHost(id); this.needPhase('lobby');
        this.names = []; return;
      case 'addNames': {
        this.needPhase('lobby');
        const list = parseList(a.names).items, have = new Set(this.names.map((x) => key(x.name)));
        let last = Math.max(0, ...this.names.map((x) => x.n));
        const before = this.names.length;
        for (const { name } of list) if (this.names.length < MAX_NAMES && !have.has(key(name))) this.names.push({ n: ++last, name });
        if (this.names.length === before) no(list.length ? 'Ese nombre ya está en la lista.' : 'Escribe un nombre.');
        return;
      }
      case 'setList': {
        this.needHost(id); this.needPhase('lobby');
        const { items } = parseList(a.names);
        if (!items.length) no('Pega antes la lista.');
        if (items.length > MAX_NAMES) no(`Como mucho caben ${MAX_NAMES}.`);
        this.names = items;
        return;
      }
      case 'removeName':
        this.needHost(id); this.needPhase('lobby');
        this.names = this.names.filter((x) => x.n !== a.n);
        return;
      case 'start': return this.start(id);
      // Se habla por turnos, como en una mesa de póker.
      case 'bid': return this.placeBid(id, a.amount, a);
      case 'match':
        this.needWord(id, a);
        if (id !== this.turn || !this.bid) no('Solo puede igualar quien tiene el objeto.');
        this.bid = { id, amount: this.bid.amount, matched: true }; this.said[id] = 'iguala';
        return this.nextWord();
      case 'pass':
        this.needWord(id, a);
        if (!this.bid) no('El objeto es tuyo: di en cuántas cabras empieza.');
        this.pass(id); return;
      case 'pause':
        this.needHost(id); this.needPhase('spin', 'bid', 'sold');
        if (this.paused === null) this.paused = Math.max(0, this.deadline - this.now());
        else { this.deadline = this.now() + this.paused; this.paused = null; }
        return;
      // Cada uno con su móvil: se vota en secreto quién pierde y, si se quiere, el mejor trío.
      case 'vote': {
        this.needPhase('compare');
        const ok = (x) => this.player(x) && x !== id;
        if (!ok(a.worst)) no('Elige quién pierde. A ti no te puedes votar.');
        if (a.best && (!ok(a.best) || a.best === a.worst)) no('El mejor y el peor no pueden ser el mismo.');
        this.votes[id] = { worst: a.worst, best: a.best || null };
        return this.maybeCount();
      }
      case 'closeVote':
        this.needHost(id); this.needPhase('compare');
        if (!Object.keys(this.votes).length) no('Todavía no ha votado nadie.');
        return this.count();
      // En un solo móvil se vota en persona y aquí solo se apunta el resultado.
      case 'decide':
        this.needHost(id); this.needPhase('compare');
        if (!this.local) no('Aquí vota cada uno desde su móvil.');
        if (!this.player(a.loser)) no('Elige quién pierde.');
        if (a.winner && (!this.player(a.winner) || a.winner === a.loser)) no('El mejor y el peor no pueden ser el mismo.');
        this.result = { losers: [a.loser], winners: a.winner ? [a.winner] : [] }; this.phase = 'result';
        return;
      case 'fix':
        this.needHost(id); this.needPhase('result');
        this.phase = 'compare'; this.votes = {}; return;
      case 'again':
        this.needHost(id); this.needPhase('result');
        return this.toLobby();
      case 'kick':
        if (a.id !== id) this.needHost(id);
        return this.remove(a.id);
      default: no('Acción desconocida.');
    }
  }

  // Órdenes de quien lleva el móvil en el modo local; `as` dice por quién actúa.
  table(a) {
    const keep = () => this.undo.push(JSON.stringify([this.phase, this.bid, this.sale, this.players.map((p) => [p.goats, p.team]), this.log.length]));
    switch (a.type) {
      case 'join': return this.join(a.id, a.name);
      // La puja es en persona: aquí se apunta quién se lo lleva y por cuánto (0 = gratis, solo para quien le toca).
      case 'assign': {
        this.needPhase('bid');
        const p = this.player(a.id);
        if (!p || !this.open(p)) no('Esa persona ya tiene su trío.');
        if (!Number.isInteger(a.price) || a.price < 0) no('Cantidad no válida.');
        if (a.price > p.goats) no(`Solo le quedan ${p.goats}.`);
        if (!a.price && p.id !== this.turn) no('Solo se la puede comer quien le toca.');
        keep(); return this.sell(p.id, a.price, a.price ? 'puja' : 'tragado');
      }
      case 'next': this.needPhase('sold'); return this.spin();
      case 'undo': {
        if (!this.undo.length) no('No hay nada que deshacer.');
        const [phase, bid, sale, ps, log] = JSON.parse(this.undo.pop());
        Object.assign(this, { phase, bid, sale }); this.log.length = log;
        ps.forEach(([goats, team], i) => Object.assign(this.players[i], { goats, team }));
        return;
      }
      default: return this.act(this.host, a);
    }
  }
  save() { const { now, rnd, deadline, ...s } = this; return { ...s, deadline: this.phase === 'spin' ? deadline : null }; }
  static load(s) { const g = new Game(Date.now, Math.random, true); if (s.phase === 'vote' || s.result?.rows) s = { ...s, phase: 'compare', result: null };
    if (s.phase === 'match') s = { ...s, phase: 'bid' };
    if (s.phase === 'bid') s = { ...s, bid: null, undo: [] };
    if (s.result?.loser) s = { ...s, result: { losers: [s.result.loser], winners: s.result.winner ? [s.result.winner] : [] } };
    Object.assign(g, s, { deadline: s.deadline ?? Infinity }); return g; }

  toLobby() {
    this.phase = 'lobby'; this.votes = {}; this.undo = []; this.paused = null; this.result = null;
    this.current = this.bid = this.sale = null;
    for (const p of this.players) { p.goats = GOATS; p.team = []; }
  }

  start(id) {
    this.needHost(id); this.needPhase('lobby');
    if (this.players.length < 2) no('Hacen falta al menos 2 jugadores.');
    const need = this.players.length * TEAM;
    if (this.names.length < need) no(`Hacen falta al menos ${need} nombres en la ruleta.`);
    this.toLobby();
    this.pool = [...this.names]; this.log = [];
    this.turnAt = Math.floor(this.rnd() * this.players.length);
    this.spin();
  }

  spin() {
    if (!this.slots()) { this.phase = 'compare'; this.votes = {}; this.paused = null; return; }
    this.round++; this.undo = []; this.nextTurn();
    // La rueda lleva todos los que quedan; se sortea uno con la misma probabilidad para todos.
    // Los números van salteados en la rueda, y se barajan en cada tirada.
    for (let i = this.pool.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.pool[i], this.pool[j]] = [this.pool[j], this.pool[i]]; }
    const wheel = this.pool.map((x) => x.n);
    this.wheelIndex = Math.floor(this.rnd() * this.pool.length);
    [this.current] = this.pool.splice(this.wheelIndex, 1);
    Object.assign(this, { wheel, phase: 'spin', bid: null, passed: [], said: {}, speaker: null, sale: null });
    this.timer(T.spin);
  }

  needWord(id, a) {
    if (this.phase !== 'bid' || a.round !== this.round) no('Esta subasta ya se ha cerrado.');
    if (this.paused !== null) no('La partida está en pausa.');
    if (this.speaker !== id) no('Todavía no es tu turno.');
    if (this.now() >= this.deadline) no('¡Tarde! Se acabó el tiempo.');
  }
  placeBid(id, n, a) {
    this.needWord(id, a);
    const p = this.player(id);
    if (!Number.isInteger(n) || n < 0) no('Puja no válida.');
    if (this.bid && id === this.turn) no('El objeto es tuyo: iguala o pasa.');
    if (this.bid && n <= this.bid.amount) no(`Tienes que subir de ${this.bid.amount}.`);
    if (n > this.max(p)) no(`Como mucho puedes pujar ${this.max(p)}.`);
    this.say(id, n);
  }
  say(id, n) { this.bid = { id, amount: n }; this.raiser = id; this.said[id] = n; this.nextWord(); }
  pass(id) { this.passed.push(id); this.said[id] = 'pasa'; this.nextWord(); }

  // Pasa la palabra al siguiente de la mesa. Cuando vuelve a quien subió el último, se cierra.
  nextWord(from = this.players.findIndex((p) => p.id === this.speaker)) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const p = this.players[(from + k) % n];
      if (p.id === this.raiser) break;
      if (this.canTalk(p)) { this.speaker = p.id; this.timer(T.bid); return; }
    }
    const { id, amount, matched } = this.bid;
    this.sell(id, amount, !amount ? 'tragado' : matched ? 'igualado' : 'puja');
  }

  sell(id, price, how) {
    const p = this.player(id);
    p.goats -= price; p.team.push({ ...this.current, price });
    this.sale = { ...this.current, id, price, how };
    this.log.push(this.sale);
    this.phase = 'sold'; this.timer(T.sold);
  }

  timer(ms) {
    if (this.local && this.phase !== 'spin') { this.deadline = Infinity; return; }
    this.deadline = this.now() + ms; if (this.paused !== null) this.paused = ms; }

  maybeCount() { if (this.players.every((p) => this.votes[p.id])) this.count(); }
  // Pierde quien tenga más votos; si hay empate, beben todos los empatados.
  count() {
    const tally = {}; for (const p of this.players) tally[p.id] = { worst: 0, best: 0 };
    for (const v of Object.values(this.votes)) { tally[v.worst].worst++; if (v.best) tally[v.best].best++; }
    const top = (k) => { const m = Math.max(...this.players.map((p) => tally[p.id][k])); return m ? this.players.filter((p) => tally[p.id][k] === m).map((p) => p.id) : []; };
    const losers = top('worst');
    this.result = { losers, winners: top('best').filter((x) => !losers.includes(x)), tally }; this.phase = 'result';
  }

  // El turno rota entre quienes todavía tienen huecos.
  nextTurn() {
    do this.turnAt = (this.turnAt + 1) % this.players.length; while (!this.open(this.players[this.turnAt]));
    this.turn = this.players[this.turnAt].id;
  }
  startBid() {
    Object.assign(this, { phase: 'bid', bid: null, passed: [], said: {}, raiser: null, speaker: this.turn });
    // Si nadie más puede pujar (trío completo o sin cabras), se la come sin preguntar.
    if (!this.players.some((p) => p.id !== this.turn && this.open(p) && p.goats > 0)) return this.sell(this.turn, 0, 'tragado');
    this.timer(T.bid);
    if (!this.local && !this.player(this.turn).goats) this.say(this.turn, 0);
  }

  // Avanza de fase cuando vence el tiempo. Devuelve true si algo cambió.
  tick() {
    if (!['spin', 'bid', 'sold'].includes(this.phase) || this.paused !== null || this.now() < this.deadline) return false;
    if (this.phase === 'spin') this.startBid();
    // Si se acaba el tiempo, el dueño empieza en 0 y los demás pasan.
    else if (this.phase === 'bid') this.bid ? this.pass(this.speaker) : this.say(this.speaker, 0);
    else this.spin();
    return true;
  }

  remove(id) {
    if (!this.player(id)) no('Ese jugador ya no está.');
    const at = this.players.findIndex((p) => p.id === id);
    if (at <= this.turnAt) this.turnAt--;
    this.players = this.players.filter((p) => p.id !== id);
    if (this.host === id) this.host = this.players[0]?.id ?? null;
    if (this.phase === 'lobby' || !this.players.length) return;
    if (this.players.length < 2) return this.toLobby();
    if (this.phase === 'result') { if ([...this.result.losers, ...this.result.winners].includes(id)) this.toLobby(); return; }
    if (this.phase === 'compare') {
      // Los votos de quien se va, y los que le habían puesto, ya no cuentan.
      delete this.votes[id];
      for (const [k, v] of Object.entries(this.votes)) if (v.worst === id) delete this.votes[k]; else if (v.best === id) v.best = null;
      return this.local ? undefined : this.maybeCount();
    }
    if (this.phase === 'sold') return;
    if (!this.slots()) return this.spin();
    // Si se va quien tenía el turno o la mejor puja, se repite la puja de ese nombre.
    const lostTurn = this.turn === id;
    if (lostTurn) this.nextTurn();
    if (this.phase === 'spin') return;
    if (lostTurn || this.bid?.id === id || this.raiser === id) this.startBid();
    else if (this.speaker === id) this.nextWord(at - 1 + this.players.length);
  }

  // Lo que ve un jugador. El nombre elegido viaja durante el giro porque hace falta para animarlo.
  view(id, online = () => true) {
    const playing = ['spin', 'bid', 'sold'].includes(this.phase);
    return {
      me: id, host: this.host, phase: this.phase, round: this.round,
      names: this.phase === 'lobby' ? this.names : [],
      players: this.players.map((p) => ({ ...p, max: this.max(p), can: playing && this.canTalk(p), online: online(p.id), passed: playing && this.passed.includes(p.id), voted: this.phase === 'compare' && !!this.votes[p.id] })),
      ...(playing && { left: this.pool.length, ...(this.phase === 'spin' && { wheel: this.wheel, wheelIndex: this.wheelIndex }), current: this.current, undo: this.undo.length > 0, bid: this.bid, turn: this.turn, speaker: this.speaker, said: this.said, sale: this.sale,
        paused: this.paused !== null, ms: this.paused ?? Math.max(0, this.deadline - this.now()) }),
      ...(this.phase === 'compare' && { vote: this.votes[id] ?? null }),
      ...(this.phase === 'result' && { result: this.result }),
    };
  }
}
