// Código QR mínimo: texto corto (hasta 106 bytes), corrección L, versiones 1 a 5. Devuelve una matriz de 0 y 1.
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)], DATA = [19, 34, 55, 80, 108], ECC = [7, 10, 15, 20, 26];
  const v = DATA.findIndex((d) => bytes.length + 2 <= d); if (v < 0) return null;
  const nd = DATA[v], ne = ECC[v], n = 21 + v * 4;
  // datos: modo byte, longitud, texto, cierre y relleno
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('') + '0000';
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2)); for (let i = 0; data.length < nd; i++) data.push(i % 2 ? 17 : 236);
  // Reed-Solomon
  const exp = [], log = []; for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; }
  const mul = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);
  let gen = [1]; for (let i = 0; i < ne; i++) { const g = [...gen, 0]; gen.forEach((c, k) => (g[k + 1] ^= mul(c, exp[i]))); gen = g; }
  const rem = [...data, ...Array(ne).fill(0)]; for (let i = 0; i < nd; i++) { const f = rem[i]; if (f) gen.forEach((c, k) => (rem[i + k] ^= mul(c, f))); }
  bits = [...data, ...rem.slice(nd)].map((b) => b.toString(2).padStart(8, '0')).join('') + '0000000';
  // dibujos fijos
  const m = Array.from({ length: n }, () => Array(n).fill(null)), put = (r, c, x) => { if (m[r]?.[c] !== undefined) m[r][c] = x ? 1 : 0; };
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) { const d = Math.max(Math.abs(i - 3), Math.abs(j - 3)); put(r + i, c + j, d < 2 || d === 3); }
  if (v) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) put(n - 7 + i, n - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  for (let i = 8; i < n - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  const format = (mask) => {
    let f = (1 << 3) | mask, d = f << 10; for (let i = 4; i >= 0; i--) if (d & (1 << (i + 10))) d ^= 1335 << i;
    f = ((f << 10) | d) ^ 21522;
    for (let i = 0; i < 15; i++) {
      const b = (f >> i) & 1;
      if (i < 6) put(i, 8, b); else if (i < 8) put(i + 1, 8, b); else put(n - 15 + i, 8, b);
      if (i < 8) put(8, n - 1 - i, b); else if (i < 9) put(8, 7, b); else put(8, 14 - i, b);
    }
    put(n - 8, 8, 1);
  };
  format(0);
  const free = m.map((r) => r.map((x) => x === null)); let k = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) for (const cc of [c, c - 1]) { const r = up ? n - 1 - i : i; if (free[r][cc]) m[r][cc] = +(bits[k++] ?? 0); } }
  // Máscara con menos bloques lisos y rachas largas.
  const M = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];
  const flip = (f) => m.forEach((row, r) => row.forEach((_, c) => { if (free[r][c] && f(r, c) === 0) row[c] ^= 1; }));
  const score = () => {
    let s = 0;
    for (let r = 0; r < n; r++) for (const get of [(c) => m[r][c], (c) => m[c][r]]) { let run = 1; for (let c = 1; c <= n; c++) if (c < n && get(c) === get(c - 1)) run++; else { if (run > 4) s += run - 2; run = 1; } }
    for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) if (m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) s += 3;
    return s;
  };
  let best = 0, low = Infinity; M.forEach((f, i) => { flip(f); const s = score(); if (s < low) { low = s; best = i; } flip(f); });
  flip(M[best]); format(best);
  return m;
}
export const qrSvg = (text) => { const m = qr(text); if (!m) return ''; const n = m.length; return `<svg class="qr" viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="Código QR para entrar en la sala" shape-rendering="crispEdges"><path d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z" fill="#fff"/><path d="${m.map((r, y) => r.map((x, i) => (x ? `M${i} ${y}h1v1h-1z` : '')).join('')).join('')}" fill="#1d1a2b"/></svg>`; };
