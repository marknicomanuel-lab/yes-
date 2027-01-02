// xpbd.js — contact als XPBD-constraint (stap 3b, recept van ChatGPT r30).
// XPBD = extended position-based dynamics (Macklin e.a. 2016): in plaats van
// een kracht uit te rekenen, verschuift de solver posities zodat bollen niet
// meer overlappen. Dat blijft stabiel bij grote stappen, waar expliciete DEM
// (reference.js) ~6 stappen per contact nodig had.
//
// Per substep met lengte h:
//   1. voorspel x* = x + h·v (met zwaartekracht);
//   2. kandidaatparen uit een "swept" zoekstap: elke bol wordt vergroot met
//      |v|·h, dus ook twee snel naderende bollen worden gevonden (ChatGPT r31:
//      beide bewegende bollen meenemen);
//   3. N iteraties Gauss-Seidel over de constraints C = d − (r_a + r_b) ≥ 0;
//   4. v = (x − x_oud)/h;
//   5. restitutie apart (Müller e.a. 2020, §3.5), zonder dubbele demping.
import { count, rad } from './reference.js';
import { gridPairs } from './hashgrid.js';
import { timeOfImpact } from './ccd.js';

// Toegang tot positie en snelheid in de uniforme indexruimte.
function views(s) {
  const n = s.n;
  const pick = (pa, ba) => id => (id < n ? [pa, id] : [ba, id - n]);
  return {
    X: pick(s.x, s.bx), Y: pick(s.y, s.by), Z: pick(s.z, s.bz),
    VX: pick(s.vx, s.bvx), VY: pick(s.vy, s.bvy), VZ: pick(s.vz, s.bvz),
    // Inverse massa; 0 voor een vast lichaam (s.bfixed[b] = 1), bijvoorbeeld de
    // vloer (ChatGPT r32: w = 0, geen zwaartekrachtintegratie voor de vloer).
    w: id => (id >= n && s.bfixed[id - n]) ? 0 : 1 / (id < n ? s.mass[id] : s.bmass[id - n]),
  };
}
const rd = ([a, i]) => a[i];
const wr = ([a, i], v) => { a[i] = v; };

// Swept kandidaten: een tijdelijke kopie met straal + |v|·h, zodat de bestaande
// hashgrid (die al bitgelijk is aan brute kracht) de zoekstap doet.
function sweptPairs(s, h) {
  const t = { ...s, radius: s.radius.slice(), bradius: s.bradius.slice() };
  for (let i = 0; i < s.n; i++) t.radius[i] += h * Math.hypot(s.vx[i], s.vy[i], s.vz[i]);
  for (let b = 0; b < s.nb; b++) t.bradius[b] += h * Math.hypot(s.bvx[b], s.bvy[b], s.bvz[b]);
  return gridPairs(t);
}

// Eén frame van lengte dt, verdeeld in `sub` substeps met elk `iters` iteraties.
// params: gravity, e (restitutie), compliance α (0 = hard contact).
export function xpbdStep(s, dt, sub, iters, params, stats = {}) {
  // normal (gemeten in test.js, r35):
  //  'recompute' = elke iteratie uit de huidige posities. Tunnelt bij 40 m/s
  //     en 1 substep: de voorspelde positie ligt al voorbij het middelpunt van
  //     de ander, en dan duwt de constraint de bol er juist doorheen.
  //  'fixed' = normaal uit het begin van de substep (halfruimte). Tunnelt niet,
  //     maar verzint contacten tussen bollen die elkaar rakelings passeren.
  //  'toi' (standaard) = normaal op het exacte botsmoment uit ccd.js als het
  //     paar binnen deze substep botst; anders 'recompute'. Beide problemen weg.
  const { gravity = 0, e = 0, compliance = 0, normal = 'toi' } = params;
  const V = views(s), N = count(s);
  stats.maxPen = stats.maxPen ?? 0;       // diepste overlap (m)
  stats.maxPenRel = stats.maxPenRel ?? 0; // diepste overlap / (r_a + r_b), per paar
  stats.pairs = 0;

  stats.splits = 0; stats.unresolved = 0; stats.maxDepth = 0;
  for (let k = 0; k < sub; k++) substep(s, V, N, dt / sub, iters, params, normal, stats, 0);
  return stats;
}

// Maximale splitsdiepte: een substep wordt hooguit 2^MAX_SPLIT keer kleiner.
const MAX_SPLIT = 6;

// Eén substep van lengte h. Als de resttijdstap (6) een bol door een ander
// paar heen schuift dat bij het begin nog niet aan het botsen was (driebol-
// tegenproef van ChatGPT r33), wordt de substep teruggedraaid en in twee
// helften opnieuw gedaan. Zo wordt de botsing met de derde bol in de tweede
// helft gewoon gevonden. Kosten: alleen waar echt een snelle keten zit.
function substep(s, V, N, h, iters, params, normal, stats, depth) {
  const { gravity = 0, e = 0, compliance = 0 } = params;
  const aTilde = compliance / (h * h); // α̃ = α/h²
  const x0 = new Float64Array(3 * N), v0 = new Float64Array(3 * N);
  const moved = new Uint8Array(N); // 1 = verschoven door de resttijdstap
  const tEv = new Float64Array(N).fill(Infinity); // botsmoment binnen de substep (de knik in de baan)
  if (depth > (stats.maxDepth ?? 0)) stats.maxDepth = depth;
  // 1) Zwaartekracht en voorspelling; bewaar x en v van vóór de solve.
  for (let id = 0; id < N; id++) {
    if (V.w(id) > 0) wr(V.VY(id), rd(V.VY(id)) + h * gravity);
    v0[3 * id] = rd(V.VX(id)); v0[3 * id + 1] = rd(V.VY(id)); v0[3 * id + 2] = rd(V.VZ(id));
    x0[3 * id] = rd(V.X(id)); x0[3 * id + 1] = rd(V.Y(id)); x0[3 * id + 2] = rd(V.Z(id));
  }
  // 2) Kandidaten vóór de voorspelling zoeken, met het hele traject erin.
  const pairs = sweptPairs(s, h);
  stats.pairs += pairs.length / 2;
  for (let id = 0; id < N; id++) {
    wr(V.X(id), rd(V.X(id)) + h * rd(V.VX(id)));
    wr(V.Y(id), rd(V.Y(id)) + h * rd(V.VY(id)));
    wr(V.Z(id), rd(V.Z(id)) + h * rd(V.VZ(id)));
  }
  // 3) Iteraties. λ per paar, bewaard over de iteraties van deze substep.
  const lambda = new Float64Array(pairs.length / 2);
  const nrm = new Float64Array(pairs.length * 1.5); // normaal per paar
  const mode = new Uint8Array(pairs.length / 2); // 1 = vaste normaal, 0 = opnieuw berekenen
  const toi = new Float64Array(pairs.length / 2).fill(Infinity);
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1], q = p / 2;
    let dx = x0[3 * a] - x0[3 * b], dy = x0[3 * a + 1] - x0[3 * b + 1], dz = x0[3 * a + 2] - x0[3 * b + 2];
    if (normal === 'toi') {
      const ux = v0[3 * a] - v0[3 * b], uy = v0[3 * a + 1] - v0[3 * b + 1], uz = v0[3 * a + 2] - v0[3 * b + 2];
      const t = timeOfImpact(dx, dy, dz, ux, uy, uz, rad(s, a) + rad(s, b));
      if (t > h) continue;               // geen botsing in deze substep: mode 0
      toi[q] = t;
      dx += t * ux; dy += t * uy; dz += t * uz; // relatieve positie op het botsmoment
    } else if (normal !== 'fixed') continue;
    const d = Math.hypot(dx, dy, dz);
    mode[q] = 1;
    nrm[3 * q] = d > 0 ? dx / d : 1; nrm[3 * q + 1] = d > 0 ? dy / d : 0; nrm[3 * q + 2] = d > 0 ? dz / d : 0;
  }
  for (let it = 0; it < iters; it++) {
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], b = pairs[p + 1], q = p / 2;
      const dx = rd(V.X(a)) - rd(V.X(b)), dy = rd(V.Y(a)) - rd(V.Y(b)), dz = rd(V.Z(a)) - rd(V.Z(b));
      let nx, ny, nz, C;
      if (!mode[q]) {
        // Samenvallend: vaste richting +x, zoals reference.js.
        const d = Math.hypot(dx, dy, dz);
        nx = d > 0 ? dx / d : 1; ny = d > 0 ? dy / d : 0; nz = d > 0 ? dz / d : 0;
        C = d - (rad(s, a) + rad(s, b));
      } else {
        // Afstand langs de vaste normaal: negatief zodra de bol te ver
        // doorschiet, OOK als hij al voorbij het middelpunt is.
        nx = nrm[3 * q]; ny = nrm[3 * q + 1]; nz = nrm[3 * q + 2];
        C = dx * nx + dy * ny + dz * nz - (rad(s, a) + rad(s, b));
      }
      const wa = V.w(a), wb = V.w(b);
      if (wa + wb === 0) continue;       // twee vaste lichamen
      // Δλ = (−C − α̃λ)/(w_a + w_b + α̃), dan de TOTALE λ begrenzen op ≥ 0
      // (unilateraal contact, zoals Box2D) en alleen het werkelijke verschil toepassen.
      const dl = (-C - aTilde * lambda[q]) / (wa + wb + aTilde);
      const lNew = Math.max(0, lambda[q] + dl), step = lNew - lambda[q];
      lambda[q] = lNew;
      if (!mode[q]) { nrm[3 * q] = nx; nrm[3 * q + 1] = ny; nrm[3 * q + 2] = nz; }
      if (step === 0) continue;
      // Massagewogen verschuiving: m_a·w_a·Δλ = Δλ = m_b·w_b·Δλ, dus actie = reactie.
      wr(V.X(a), rd(V.X(a)) + wa * step * nx); wr(V.Y(a), rd(V.Y(a)) + wa * step * ny); wr(V.Z(a), rd(V.Z(a)) + wa * step * nz);
      wr(V.X(b), rd(V.X(b)) - wb * step * nx); wr(V.Y(b), rd(V.Y(b)) - wb * step * ny); wr(V.Z(b), rd(V.Z(b)) - wb * step * nz);
    }
  }
  // 4) Snelheid uit de verplaatsing.
  for (let id = 0; id < N; id++) {
    wr(V.VX(id), (rd(V.X(id)) - x0[3 * id]) / h);
    wr(V.VY(id), (rd(V.Y(id)) - x0[3 * id + 1]) / h);
    wr(V.VZ(id), (rd(V.Z(id)) - x0[3 * id + 2]) / h);
  }
  // 5) Restitutie (Müller 2020, vgl. 34): zet de normaalsnelheid na de solve
  //    op −e × die van vóór de solve. Bij kleine inslagsnelheid e = 0, anders
  //    blijven rustende bollen trillen. Alleen voor paren die echt duwden.
  const eMin = 2 * Math.abs(gravity) * h;
  for (let p = 0; p < pairs.length; p += 2) {
    const q = p / 2;
    if (lambda[q] <= 0) continue;
    const a = pairs[p], b = pairs[p + 1];
    const nx = nrm[3 * q], ny = nrm[3 * q + 1], nz = nrm[3 * q + 2];
    const vnPre = (v0[3 * a] - v0[3 * b]) * nx + (v0[3 * a + 1] - v0[3 * b + 1]) * ny + (v0[3 * a + 2] - v0[3 * b + 2]) * nz;
    const vn = (rd(V.VX(a)) - rd(V.VX(b))) * nx + (rd(V.VY(a)) - rd(V.VY(b))) * ny + (rd(V.VZ(a)) - rd(V.VZ(b))) * nz;
    const ee = Math.abs(vnPre) <= eMin ? 0 : e;
    const dvn = -vn + Math.max(-ee * vnPre, 0);
    const wa = V.w(a), wb = V.w(b);
    if (wa + wb === 0) continue;
    const P = dvn / (wa + wb); // impuls, gelijk en tegengesteld
    wr(V.VX(a), rd(V.VX(a)) + wa * P * nx); wr(V.VY(a), rd(V.VY(a)) + wa * P * ny); wr(V.VZ(a), rd(V.VZ(a)) + wa * P * nz);
    wr(V.VX(b), rd(V.VX(b)) - wb * P * nx); wr(V.VY(b), rd(V.VY(b)) - wb * P * ny); wr(V.VZ(b), rd(V.VZ(b)) - wb * P * nz);
    // 6) Resttijd (ChatGPT r32): de projectie zet het paar op het contactvlak,
    //    maar na de botsing op tijdstip t bewegen ze nog (h − t) met de nieuwe
    //    snelheid uit elkaar. Zonder deze stap is de opening na een frame 0 m
    //    in plaats van 0,597 m bij 40 m/s. Massagewogen, dus impulsneutraal.
    //    Exact voor een losse botsing; in een cluster kan dit nieuwe overlap
    //    maken (lokaal opnieuw detecteren is een open punt).
    if (mode[q] && toi[q] <= h) {
      const vnPost = vn + dvn, gap = vnPost * (h - toi[q]);
      if (gap > 0) {
        const fa = wa / (wa + wb) * gap, fb = wb / (wa + wb) * gap;
        if (fa > 0) { moved[a] = 1; tEv[a] = Math.min(tEv[a], toi[q]); }
        if (fb > 0) { moved[b] = 1; tEv[b] = Math.min(tEv[b], toi[q]); }
        wr(V.X(a), rd(V.X(a)) + fa * nx); wr(V.Y(a), rd(V.Y(a)) + fa * ny); wr(V.Z(a), rd(V.Z(a)) + fa * nz);
        wr(V.X(b), rd(V.X(b)) - fb * nx); wr(V.Y(b), rd(V.Y(b)) - fb * ny); wr(V.Z(b), rd(V.Z(b)) - fb * nz);
      }
    }
  }
  // Meten: diepste overlap na deze substep.
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    const R = rad(s, a) + rad(s, b);
    const pen = R - Math.hypot(rd(V.X(a)) - rd(V.X(b)), rd(V.Y(a)) - rd(V.Y(b)), rd(V.Z(a)) - rd(V.Z(b)));
    if (pen > stats.maxPen) stats.maxPen = pen;
    if (pen / R > stats.maxPenRel) stats.maxPenRel = pen / R;
  }
  // Voor de stapeltoets: contactkracht ≈ λ/h² per paar in de laatste substep.
  stats.lastPairs = pairs; stats.lastLambda = lambda; stats.h = h;
  // 7) Controle: kruist een door de resttijd verschoven bol een ander paar
  //    dat in deze substep niet als botsing behandeld is? Drie toetsen:
  //    (a) eindoverlap: de resttijd duwt een bol IN een ander contact;
  //    (b) koorde: het rechte pad begin → eind raakt, eindpunt weer vrij
  //        (driebol, ChatGPT r33);
  //    (c) geknikte baan (ChatGPT r34): na de botsing op tEv beweegt de bol in
  //        een andere richting. Toets het stuk [tk, h] na de knik apart, met de
  //        snelheden van ná de botsing; de koorde mist dat stuk.
  //    (d) een bol die na de botsing sneller gaat dan zijn swept straal
  //        toeliet, kan paren buiten de kandidatenlijst raken.
  //    Faalt er één: terugdraaien en in twee helften opnieuw. Op de maximale
  //    diepte wordt het geval geteld als onopgelost (stats.unresolved), niet
  //    stilzwijgend geaccepteerd.
  let bad = false;
  // Markeer ALLE bollen die een botsingscorrectie kregen, niet alleen die met
  // positieve resttijd-verschuiving (ChatGPT r35: bij e = 0 is de resttijd 0,
  // maar de projectie verschuift de lichte bol wel, soms in een derde bol).
  for (let p = 0; p < pairs.length; p += 2) {
    const q = p / 2;
    // Alleen echte inslagen BINNEN de substep (toi > 0). Een paar dat al
    // overlapte (toi = 0, bijvoorbeeld een ingezakte stapel) is geen snelle
    // botsing; splitsen daarop maakt h klein en v = Δx/h groot, en dan
    // explodeerde de stapel van 40 bij 1×4 (gemeten, r39).
    if (!mode[q] || lambda[q] <= 0 || !(toi[q] > 0)) continue;
    for (const id of [pairs[p], pairs[p + 1]]) if (V.w(id) > 0) { moved[id] = 1; tEv[id] = Math.min(tEv[id], toi[q]); }
  }
  // Pair-test voor (a)–(c). q = index in de kandidatenlijst, of −1 als het
  // paar er niet in staat (dan alleen (a) en (c): het had niet hoeven botsen).
  const test = (a, b, q) => {
    const R = rad(s, a) + rad(s, b);
    const ex = rd(V.X(a)) - rd(V.X(b)), ey = rd(V.Y(a)) - rd(V.Y(b)), ez = rd(V.Z(a)) - rd(V.Z(b));
    const wx = rd(V.VX(a)) - rd(V.VX(b)), wy = rd(V.VY(a)) - rd(V.VY(b)), wz = rd(V.VZ(a)) - rd(V.VZ(b));
    if (q >= 0 && mode[q]) {
      // Al behandelde botsing: alleen fout als het paar aan het eind opnieuw
      // naar elkaar toe beweegt (een tweede botsing, ChatGPT r35). Naderen
      // langzamer dan de rustdrempel 2|g|h (dezelfde als bij de restitutie)
      // is een rustend contact dat de zwaartekracht aandrukt, geen botsing.
      const d = Math.hypot(ex, ey, ez), vn = d > 0 ? (ex * wx + ey * wy + ez * wz) / d : 0;
      const vRest = Math.max(2 * Math.abs(gravity) * h, 1e-9 * (Math.hypot(wx, wy, wz) + 1));
      return vn < -vRest && d - R < -vn * (h - toi[q]);
    }
    // (a) Eindoverlap bij een paar dat de solver NIET als contact behandelde
    // (niet in de lijst, of λ = 0). Restoverlap bij λ > 0 is solverfout, geen
    // gemist contact; die meten we apart (maxPen).
    if ((q < 0 || lambda[q] === 0) && R - Math.hypot(ex, ey, ez) > 1e-9 * R) return true;
    const rx = x0[3 * a] - x0[3 * b], ry = x0[3 * a + 1] - x0[3 * b + 1], rz = x0[3 * a + 2] - x0[3 * b + 2];
    if ((q < 0 || lambda[q] === 0) && timeOfImpact(rx, ry, rz, (ex - rx) / h, (ey - ry) / h, (ez - rz) / h, R) <= h) return true; // (b)
    // (c) Na de knik: beide bollen bewegen vanaf tk recht met hun eindsnelheid.
    const tk = Math.max(moved[a] ? tEv[a] : 0, moved[b] ? tEv[b] : 0), rest = h - tk;
    if (q >= 0 && lambda[q] > 0) return false; // actief contact: de solver heeft het al
    return timeOfImpact(ex - wx * rest, ey - wy * rest, ez - wz * rest, wx, wy, wz, R) < rest;
  };
  const inList = new Map();
  for (let p = 0; p < pairs.length && !bad; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    if (!(moved[a] || moved[b])) continue;
    inList.set(a * N + b, p / 2);
    if (test(a, b, p / 2)) bad = true;
  }
  // (d) Een bol die na de botsing sneller gaat dan zijn swept straal toeliet,
  //     kan objecten buiten de kandidatenlijst raken. Alleen voor die (zeldzame)
  //     bollen: toets alle andere objecten, O(N) per bol.
  for (let id = 0; id < N && !bad; id++) {
    if (!moved[id]) continue;
    if (Math.hypot(rd(V.VX(id)), rd(V.VY(id)), rd(V.VZ(id))) <= Math.hypot(v0[3 * id], v0[3 * id + 1], v0[3 * id + 2]) * (1 + 1e-9)) continue;
    stats.wideChecks = (stats.wideChecks ?? 0) + 1;
    for (let j = 0; j < N && !bad; j++) {
      if (j === id) continue;
      const a = Math.min(id, j), b = Math.max(id, j);
      if (inList.has(a * N + b)) continue;
      if (test(a, b, -1)) bad = true;
    }
  }
  if (!bad) return;
  if (depth >= MAX_SPLIT) { stats.unresolved = (stats.unresolved ?? 0) + 1; return; }
  // Terugdraaien naar het begin van de substep (vóór de zwaartekracht).
  for (let id = 0; id < N; id++) {
    wr(V.X(id), x0[3 * id]); wr(V.Y(id), x0[3 * id + 1]); wr(V.Z(id), x0[3 * id + 2]);
    wr(V.VX(id), v0[3 * id]); wr(V.VY(id), v0[3 * id + 1] - (V.w(id) > 0 ? h * gravity : 0)); wr(V.VZ(id), v0[3 * id + 2]);
  }
  stats.splits++;
  substep(s, V, N, h / 2, iters, params, normal, stats, depth + 1);
  substep(s, V, N, h / 2, iters, params, normal, stats, depth + 1);
}