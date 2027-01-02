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
| M&M-hoogte, absoluut (verbonden component) | 0,02–0,03 | 0,03–0,07 | r47–r49 |
| **M&M Z − 1, genormaliseerd zoals M&M** (ΔT ≈ 0,25) | **RMS 11,9%, max 16,2%** | 12,7% / 18,1% | r49 |
| s_corr k = 0,03: rust \|v\| / M&M genorm. Z − 1 | 0,14 m/s / 7,6% (ΔT 0,26) | 0,09 m/s / 8,0% (ΔT 0,35) | r49 |
| Rust 60 s: \|v\| gemiddeld | 0,15 m/s | 0,16 m/s | r46 |

## Open
- **Rustruis (r47–r49):** twee bronnen.
  - (1) Een substep-afhankelijke herschikking (trekinstabiliteit). **s_corr lost die op:** 8×2 gaat van 0,52 naar 0,055 m/s.
  - (2) Bij 2×2 een rest van ~0,14 m/s ≈ g·dt² per substep. Dat is onderconvergentie in een kolom van 16 lagen.
  - s_corr geeft een vroege sprong (ΔT groter) maar een betere frontvorm.
- **Het front loopt voor** (convergeert niet met de resolutie). **Grotendeels de tijdnul:** M&M normaliseerden zelf op Z = 1,44 bij T = 1,19. Met dezelfde normalisatie blijft 2×2 binnen 20% op elk punt (r49). Wandwrijving is nog niet getoetst.
- Een C¹-hoektabel (de exacte kwadratuur is traag, ~80 µs per hoekdeeltje).
