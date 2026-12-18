// Kleiner QR-Code-Erzeuger (Byte-Modus, Fehlerkorrektur M, Version 1–10) nach ISO/IEC 18004.
// Eigene Umsetzung ohne Fremdbibliothek. lotseQr(text) liefert ein SVG-Element als Text.
(function () {
  // [Blöcke, Fehlerkorrektur-Codewörter je Block, Codewörter gesamt] für Stufe M
  const M = [null, [1, 10, 26], [1, 16, 44], [1, 26, 70], [2, 18, 100], [2, 24, 134], [4, 16, 172], [4, 18, 196], [4, 22, 242], [5, 22, 292], [5, 26, 346]];
  const AUSRICHTUNG = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const REST = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

  const mal = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  function teiler(grad) {
    const r = new Array(grad).fill(0); r[grad - 1] = 1; let w = 1;
    for (let i = 0; i < grad; i++) { for (let j = 0; j < grad; j++) { r[j] = mal(r[j], w); if (j + 1 < grad) r[j] ^= r[j + 1]; } w = mal(w, 2); }
    return r;
  }
  function rest(daten, t) {
    const r = new Array(t.length).fill(0);
    for (const b of daten) { const f = b ^ r.shift(); r.push(0); t.forEach((k, i) => { r[i] ^= mal(k, f); }); }
    return r;
  }

  function codewoerter(bytes) {
    let v = 1;
    for (; v <= 10; v++) { const [n, e, g] = M[v]; if (4 + 8 + bytes.length * 8 <= (g - n * e) * 8) break; }
    if (v > 10) throw new Error("Text zu lang für den QR-Code");
    const [n, e, g] = M[v], kapazitaet = (g - n * e) * 8;
    const bits = [];
    const schreib = (wert, laenge) => { for (let i = laenge - 1; i >= 0; i--) bits.push((wert >>> i) & 1); };
    schreib(4, 4); schreib(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => schreib(b, 8));
    schreib(0, Math.min(4, kapazitaet - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let p = 0xec; bits.length < kapazitaet; p ^= 0xec ^ 0x11) schreib(p, 8);
    const daten = []; for (let i = 0; i < bits.length; i += 8) daten.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    const kurz = n - (g % n), kurzLen = Math.floor(g / n), t = teiler(e), bloecke = [];
    for (let i = 0, k = 0; i < n; i++) {
      const d = daten.slice(k, k + kurzLen - e + (i < kurz ? 0 : 1)); k += d.length;
      const ecc = rest(d, t); if (i < kurz) d.push(0); bloecke.push(d.concat(ecc));
    }
    const aus = [];
    for (let i = 0; i < bloecke[0].length; i++) bloecke.forEach((b, j) => { if (i !== kurzLen - e || j >= kurz) aus.push(b[i]); });
    return { v, aus };
  }

  function matrix(text) {
    const { v, aus } = codewoerter([...new TextEncoder().encode(text)]);
    const s = v * 4 + 17;
    const feld = Array.from({ length: s }, () => new Array(s).fill(false));
    const fest = Array.from({ length: s }, () => new Array(s).fill(false));
    const setz = (x, y, an) => { feld[y][x] = an; fest[y][x] = true; };
    for (let i = 0; i < s; i++) { setz(6, i, i % 2 === 0); setz(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [s - 4, 3], [3, s - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < s && y >= 0 && y < s) setz(x, y, d !== 2 && d !== 4);
    }
    const a = AUSRICHTUNG[v], l = a.length;
    for (let i = 0; i < l; i++) for (let j = 0; j < l; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === l - 1) || (i === l - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setz(a[i] + dx, a[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const format = (maske) => {
      const d = (0 << 3) | maske; let r = d; // Stufe M = 00
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) setz(8, i, bit(i));
      setz(8, 7, bit(6)); setz(8, 8, bit(7)); setz(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setz(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setz(s - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setz(8, s - 15 + i, bit(i));
      setz(8, s - 8, true);
    };
    format(0);
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const an = ((b >>> i) & 1) === 1, x = s - 11 + (i % 3), y = Math.floor(i / 3); setz(x, y, an); setz(y, x, an); }
    }
    const bits = aus.length * 8 + REST[v];
    let i = 0;
    for (let rechts = s - 1; rechts >= 1; rechts -= 2) {
      if (rechts === 6) rechts = 5;
      for (let senk = 0; senk < s; senk++) for (let j = 0; j < 2; j++) {
        const x = rechts - j, hoch = ((rechts + 1) & 2) === 0, y = hoch ? s - 1 - senk : senk;
        if (!fest[y][x] && i < bits) { feld[y][x] = i < aus.length * 8 && ((aus[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    const MASKEN = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
    const maskieren = (m) => { for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (!fest[y][x] && MASKEN[m](x, y)) feld[y][x] = !feld[y][x]; };
    const strafe = () => {
      let p = 0, dunkel = 0;
      for (let y = 0; y < s; y++) for (let r = 0; r < 2; r++) {
        let lauf = 1;
        for (let k = 1; k <= s; k++) {
          const gleich = k < s && (r ? feld[k][y] === feld[k - 1][y] : feld[y][k] === feld[y][k - 1]);
          if (gleich) lauf++; else { if (lauf >= 5) p += lauf - 2; lauf = 1; }
        }
      }
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        if (feld[y][x]) dunkel++;
        if (x < s - 1 && y < s - 1 && feld[y][x] === feld[y][x + 1] && feld[y][x] === feld[y + 1][x] && feld[y][x] === feld[y + 1][x + 1]) p += 3;
      }
      return p + Math.floor(Math.abs(dunkel * 20 - s * s * 10) / (s * s)) * 10;
    };
    let beste = 0, bestWert = Infinity;
    for (let m = 0; m < 8; m++) { maskieren(m); format(m); const w = strafe(); if (w < bestWert) { bestWert = w; beste = m; } maskieren(m); }
    maskieren(beste); format(beste);
    return feld;
  }

  window.lotseQr = function (text) {
    const f = matrix(text), s = f.length, rand = 4, g = s + rand * 2;
    let pfad = "";
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (f[y][x]) pfad += `M${x + rand} ${y + rand}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g} ${g}" shape-rendering="crispEdges" role="img" aria-label="QR-Code: ${text.replace(/[<>"&]/g, "")}"><rect width="${g}" height="${g}" fill="#fff"/><path d="${pfad}" fill="#131b42"/></svg>`;
  };
})();
