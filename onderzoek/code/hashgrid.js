// hashgrid.js — buren zoeken met een ruimtelijke hash (stap 2).
// Dezelfde opzet als op een GPU: tellen, prefix-som, sorteren op cel (een
// "counting sort"), daarna per deeltje de 27 buurcellen afzoeken. Er zijn
// geen pointers of dynamische lijsten, alleen platte arrays.
//
// Eis (ChatGPT r29): exact dezelfde contactset als brute kracht, ook bij
// negatieve coördinaten, celranden, grote bollen en overlap.
import { count, posX, posY, posZ, rad, touching } from './reference.js';

// Hash van een cel met gehele coördinaten (cx, cy, cz). De grote priemgetallen
// verspreiden buurcellen over de tabel (Teschner e.a. 2003). Math.imul geeft
// 32-bit-vermenigvuldiging, net als u32 op een GPU; ">>> 0" maakt het positief.
function hashCell(cx, cy, cz, mask) {
  return ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) >>> 0) & mask;
}

export function buildGrid(s) {
  const n = s.n;
  // Celgrootte = de grootste deeltjesdiameter: dan liggen alle
  // deeltje–deeltje-contacten binnen de 27 buurcellen. Grote lichamen gaan
  // apart (hieronder), anders zou één grote bol de cellen voor iedereen
  // groot maken (GPU Gems 3, §32.1: uniforme cellen vragen gelijke stralen).
  let rmax = 0;
  for (let i = 0; i < n; i++) if (s.radius[i] > rmax) rmax = s.radius[i];
  const h = 2 * rmax;
  let size = 1; while (size < 2 * n) size <<= 1; // tabel ≥ 2n, macht van 2
  const mask = size - 1;

  const cellOf = new Int32Array(n);
  const cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n);
  const countPer = new Int32Array(size + 1);
  for (let i = 0; i < n; i++) {
    // Math.floor en niet afkappen: −0,3 hoort in cel −1, niet in cel 0.
    cx[i] = Math.floor(s.x[i] / h); cy[i] = Math.floor(s.y[i] / h); cz[i] = Math.floor(s.z[i] / h);
    cellOf[i] = hashCell(cx[i], cy[i], cz[i], mask);
    countPer[cellOf[i] + 1]++;
  }
  // Prefix-som: start[c] = eerste plek van hashcel c in de gesorteerde lijst.
  const start = countPer;
  for (let c = 0; c < size; c++) start[c + 1] += start[c];
  const sorted = new Int32Array(n), fill = start.slice(0, size);
  for (let i = 0; i < n; i++) sorted[fill[cellOf[i]]++] = i; // stabiel: oplopende i per cel
  return { h, mask, start, sorted, cx, cy, cz, rmax };
}

// Alle deeltjes in hashcellen die een kubus van cellen [lo, hi] raken.
// `seen` voorkomt dat één hashcel twee keer wordt bezocht: twee verschillende
// cellen kunnen op dezelfde hash uitkomen, en dan zouden paren dubbel tellen.
// `seen` is een array (≤ 27 cellen, lineair zoeken is dan goedkoop) of een
// Set (grote zoekkubus rond een lichaam).
function forCells(g, lo, hi, seen, visit) {
  if (Array.isArray(seen)) seen.length = 0;
  const has = c => (Array.isArray(seen) ? seen.includes(c) : seen.has(c));
  const add = c => (Array.isArray(seen) ? seen.push(c) : seen.add(c));
  for (let x = lo[0]; x <= hi[0]; x++)
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let z = lo[2]; z <= hi[2]; z++) {
        const c = hashCell(x, y, z, g.mask);
        if (has(c)) continue;
        add(c);
        for (let k = g.start[c]; k < g.start[c + 1]; k++) visit(g.sorted[k]);
      }
}

// Unieke paren (a < b) in dezelfde volgorde als bruteForcePairs, zodat de
// krachtstap in dezelfde volgorde optelt en het resultaat bitgelijk is.
export function gridPairs(s, g) {
  const n = s.n, N = count(s);
  // Zonder deeltjes is h = 0 en zou de cellenlus nooit eindigen (ChatGPT r30).
  if (n > 0 && !g) g = buildGrid(s);
  const lists = Array.from({ length: N }, () => []); // per a: alle b > a
  const seen = [];

  // 1) Deeltje–deeltje via de 27 buurcellen.
  for (let i = 0; n > 0 && i < n; i++) {
    forCells(g, [g.cx[i] - 1, g.cy[i] - 1, g.cz[i] - 1], [g.cx[i] + 1, g.cy[i] + 1, g.cz[i] + 1], seen, j => {
      if (j > i && touching(s, i, j)) lists[i].push(j);
    });
  }
  // 2) Lichaam–deeltje: zoekstraal per paar = straal lichaam + grootste
  //    deeltjesstraal, dus zoveel cellen als die bol raakt.
  //    Is die kubus groter dan het aantal deeltjes (een enorme bol, R/h groot),
  //    dan is alle deeltjes aflopen goedkoper dan (R/h)³ cellen bezoeken.
  for (let b = 0; n > 0 && b < s.nb; b++) {
    const id = n + b, R = rad(s, id) + g.rmax;
    const lo = [posX(s, id) - R, posY(s, id) - R, posZ(s, id) - R].map(v => Math.floor(v / g.h));
    const hi = [posX(s, id) + R, posY(s, id) + R, posZ(s, id) + R].map(v => Math.floor(v / g.h));
    const cells = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
    if (cells > n) { for (let i = 0; i < n; i++) if (touching(s, i, id)) lists[i].push(id); }
    else forCells(g, lo, hi, new Set(), i => { if (touching(s, i, id)) lists[i].push(id); });
  }
  // 3) Lichaam–lichaam: O(nb²). Prima bij tientallen lichamen; bij duizenden
  //    moet hier een eigen rooster of BVH komen (open punt, ChatGPT r30).
  for (let a = n; a < N; a++) for (let b = a + 1; b < N; b++) if (touching(s, a, b)) lists[a].push(b);

  let total = 0;
  for (const l of lists) total += l.length;
  const out = new Int32Array(2 * total);
  let p = 0;
  for (let a = 0; a < N; a++) {
    const l = lists[a].sort((u, v) => u - v);
    for (const b of l) { out[p++] = a; out[p++] = b; }
  }
  return out;
}
