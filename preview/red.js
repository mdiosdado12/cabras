globalThis.CABRAS_RED = (() => {
  let n = 0, got, out; const wait = {};
  addEventListener('message', (e) => {
    const d = e.data; if (e.source !== parent || !d?.cabras) return;
    if (d.re) { const [ok, ko] = wait[d.re] ?? []; delete wait[d.re]; d.error ? ko?.(new Error(d.error)) : ok?.(d.data); }
    if (d.vista) got?.(d.vista);
    if (d.fuera) out?.(d.callado ? '' : 'Ya no estás en la sala.');
    if (d.entra) globalThis.CABRAS_ENTRA(d.entra);
  });
  return { id: name + '-', post: (path, data) => new Promise((ok, ko) => { wait[++n] = [ok, ko]; parent.postMessage({ cabras: 1, id: n, path, data }, '*'); }), listen: (s, g, o) => { got = g; out = o; parent.postMessage({ cabras: 1, path: 'oye', data: s }, '*'); return { close() { got = out = null; } }; } };
})();
