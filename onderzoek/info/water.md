# Water (PBF): huidige stand en metingen

_Samenvatting van de code en de metingen r38–r47. Details per ronde: `info/rondes.md`. Code: `code/pbf.js`, `code/README.md`._

## Wat de code nu doet (`code/pbf.js`, `pbfStep`)
1. Voorspelling (zwaartekracht), **meteen klemmen tegen de wanden** (anders Δx ≈ C/|G| achter de wand, 285–1990 m/s gemeten, r44).
2. Burenlijst één keer per stap, binnen H = 2d (eigen kernelbuurlijst, nooit de contactlijst).
3. Exacte duplicaten scheiden (0,05H, zonder snelheid), daarna de lijst opnieuw.
4. Per iteratie één gather: dichtheid (Poly6), gradiënt (Spiky), wanden als **halfruimte met inclusie-exclusie** bij hoeken (exacte kwadratuur, analytische gradiënt, ghost-orakel 3·10⁻⁴).
5. λ alleen bij compressie (standaard). Optioneel `project` (getekende C) en `warm` (totale Λ): **beide weerlegd**, zie `info/weerlegd.md`.
6. Klemmen na elke iteratie; impuls van wanddruk en klemmen apart (`stats.Jwall`, `stats.Jclamp`, sluit tot 10⁻¹³).
7. Snelheid uit de verplaatsing; optioneel XSPH (`xsph`, symmetrisch). Helpt nauwelijks (r47).

## Keuze voor optie B
**Koud PBF 2 substeps × 2 iteraties** (4 gathers). 3×2 alleen als dichtheid telt.

## Metingen (CPU, alleen relatief)
| Test | 2×2 | 3×2 | Bron |
|---|---|---|---|
| Dambreak, overcompressie p95 (512 deeltjes) | 4,7% | 1,6% | r44–r45 |
| M&M-front, RMS op Z (a/d = 8/12/16) | 6,4 / 7,3 / 7,1% | 7,9 / 8,8 / 9,2% | r47 |
| M&M-front, RMS op Z − 1 (max) | 16% (43%) | 20% (52%) | r47 |
| M&M-hoogte, absoluut | 0,02–0,04 | 0,03–0,07 | r47 |
| Rust 60 s: \|v\| gemiddeld | 0,15 m/s | 0,16 m/s | r46 |

## Open
- **Rustruis:** ~1 mm positieruis per stap, erger bij meer substeps, in de bulk en horizontaal. Vermoedelijk trekinstabiliteit. Volgende toets: s_corr (PBF 2013) of één consistente kernel.
- **Het front loopt systematisch voor** (convergeert niet met de resolutie). Nog te scheiden: de tijdnul van M&M, wandwrijving.
- Een C¹-hoektabel (de exacte kwadratuur is traag, ~80 µs per hoekdeeltje).
