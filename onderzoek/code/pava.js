// pava.js — exacte referentie voor een GELEIDE 1D-stapel (idee ChatGPT r33/r36).
//
// Probleem: bollen i = 0..N−1 op één verticale lijn boven een vaste vloer op
// y = 0, met stralen r_i en massa's m_i. Gegeven voorspelde posities y*_i
// (bijvoorbeeld na x + h·v), zoek de posities y die het dichtst bij y* liggen
// in de massagewogen norm Σ m_i (y_i − y*_i)², onder de contactvoorwaarden
//   y_0 ≥ r_0                          (vloer)
//   y_i − y_{i−1} ≥ r_{i−1} + r_i      (geen overlap tussen buren)
// Dat is precies de projectie die XPBD met oneindig veel iteraties benadert:
// XPBD weegt correcties met de inverse massa, en dat is dezelfde norm.
//
// Truc: trek de "strakke" stapel eraf. c_i = minimale hoogte van bol i als
// alles precies op elkaar ligt: c_0 = r_0, c_i = c_{i−1} + r_{i−1} + r_i.
// Met z_i = y_i − c_i worden de voorwaarden 0 ≤ z_0 ≤ z_1 ≤ … ≤ z_{N−1}:
// een gewogen ISOTONE regressie van a_i = y*_i − c_i, met ondergrens 0.
// PAVA (pool-adjacent-violators) lost dat exact op in O(N): loop van onder
// naar boven, en voeg een blok samen met het blok eronder zolang het
// gemiddelde eronder groter is. Het gewogen gemiddelde van een blok is de
// positie waarop die bollen samen als één starre kolom komen te liggen.
// De ondergrens 0 (vloer) is daarna max(0, ·) per blok: bij een constante
// ondergrens is dat nog steeds de exacte oplossing.
//
// Geldig: exacte POSITIEprojectie, niet exacte elastische botsingsdynamica.

export function pavaStack(yStar, r, m) {
  const N = yStar.length;
  const c = new Float64Array(N);
  for (let i = 0; i < N; i++) c[i] = i === 0 ? r[0] : c[i - 1] + r[i - 1] + r[i];
  // Blokken als stapel: gewogen som, gewicht, aantal.
  const sum = [], wt = [], cnt = [];
  for (let i = 0; i < N; i++) {
    let S = m[i] * (yStar[i] - c[i]), W = m[i], K = 1;
    // Samenvoegen zolang het blok eronder een groter gemiddelde heeft
    // (dan zou de bovenste bol dieper liggen dan toegestaan).
    while (sum.length && sum[sum.length - 1] / wt[wt.length - 1] > S / W) {
      S += sum.pop(); W += wt.pop(); K += cnt.pop();
    }
    sum.push(S); wt.push(W); cnt.push(K);
  }
  const y = new Float64Array(N);
  let i = 0;
  for (let b = 0; b < sum.length; b++) {
    const z = Math.max(0, sum[b] / wt[b]); // vloer als ondergrens
    for (let k = 0; k < cnt[b]; k++, i++) y[i] = c[i] + z;
  }
  return y;
}

// Vloerimpuls uit de projectie: wat de vloer moest duwen om de stapel op
// zijn plek te houden, Σ m_i (y_i − y*_i) / h. De interne contacten dragen
// niets bij aan de totale impuls (actie = reactie).
export function floorImpulse(yStar, y, m, h) {
  let P = 0;
  for (let i = 0; i < y.length; i++) P += m[i] * (y[i] - yStar[i]);
  return P / h;
}
