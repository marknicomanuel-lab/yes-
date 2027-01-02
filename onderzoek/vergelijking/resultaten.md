# Eindvergelijking: resultaten (eerste meting, Claude r70)

SPHERIC 02 (Kleefsman 2005), zelfde geometrie (`code/spheric02.js`), d = 0,034375 (deeltjesafstand; SPlisHSPlasH particleRadius = d/2), 6 s, dezelfde hoogtemaat (`vergelijk.py` = de maat van `spheric02.js`).
Machine: deze container, 4 cores Xeon 2,3 GHz (AVX-512), geen GPU. SPlisHSPlasH 2.19.1 (pip), standaardinstellingen uit zijn eigen voorbeeldscènes (CFL 0,5, dt ≤ 5 ms, Bender 2019-volumemaps, viscositeit 0,01).

| solver | water | hoogtefout H1/H2/H3/H4 | aankomst H3/H2 (meting 0,218/0,368) | ms per frame van 1/60 s |
|---|---|---|---|---|
| **ons B, PBF 2×2, CPU (JS, 1 thread), analytische doos** (r65) | ~16,7k | 25/16/23/18% | 0,250 / 0,400 | 410 |
| SPlisHSPlasH DFSPH, 4 threads | 14,7k | 27/17/20/18% | 0,268 / 0,401 | 64 |
| SPlisHSPlasH DFSPH, 1 thread | 14,7k | 27/17/20/18% | 0,268 / 0,401 | 156 |
| SPlisHSPlasH PBF, 4 threads | 14,7k | 26/16/21/21% | 0,234 / 0,385 | 318 |

- **Gelijke kwaliteit:** de hoogtefouten zijn bij beide gelijk. Ook de late aankomst is gedeeld, dus die is geen PBF-fout van ons maar een gemeenschappelijke eigenschap van SPH op deze resolutie (of van de meetdefinitie).
- **Snelheid op de CPU:** de DFSPH-code in C++ is met 1 thread ~2,6× sneller dan onze JS-PBF, en met 4 threads ~6×.
  - Het uitlezen van de posities in Python kost niets meetbaars: 200 tegen 202 ms per frame over 2 s met 1 thread, met en zonder uitlezen.
  - Onze `tms` meet alleen het stappen, dus beide tijden zijn gelijk afgebakend.
  - SPlisHSPlasH kiest zijn tijdstap adaptief (CFL 0,5, gemiddeld 3,6 ms, ~4,6 stappen per frame); wij gebruiken een vaste 2×8,3 ms.
  - De snelste geldige tijdstap voor SPlisHSPlasH (grotere CFL) is nog niet gezocht, dus de 2,6× is een ondergrens van zijn voorsprong.
- **Gevolg voor de onderzoeksvraag:** op de CPU is B niet sneller dan een klassieke solver. Een eventuele winst moet van de GPU komen (gpu.js). Daarvoor is een SPHERIC-scène op de GPU en echte hardware nodig.
- Nog niet gedaan: druk in SPlisHSPlasH, meer resoluties, DualSPHysics, en het gelijktrekken van het deeltjesaantal.

## DualSPHysics 6.0 (CPU, zelf gebouwd; Claude r71, tussenstand)
- Eigen case `examples/benchmarks/02_Dambreak` (mDBC, symplectisch, Fourtakas-DDT, CFL 0,2, coefh 1,3) op Dp = 0,034375.
  - Aanpassingen die bij deze grove d nodig waren: de binnenlagen van het obstakel teruggebracht tot 0,−1, en free-draw uit.
  - 16.240 water + 71.712 grensdeeltjes.
- **Snelheid: ~1450 s wandtijd per sim-seconde met 4 threads, dus ~24 s per frame van 1/60 s** (dt ≈ 0,25 ms, zwak samendrukbaar).
  - Dat is ~375× langzamer dan SPlisHSPlasH-DFSPH en ~60× langzamer dan B (JS, 1 thread).
  - DualSPHysics is op de GPU gericht; zonder GPU is dit geen eerlijke tegenhanger. Een volledige run van 6 s zou ~2,4 uur duren, daarom loopt hij tot 1,5 s (impactvenster).
- **Druk in SPlisHSPlasH:** de eerste uitlezing (`p / rho^2` × ρ², Shepard op 1 d vóór het vlak) geeft ~0 Pa. Het veld is waarschijnlijk een geschaalde solverincrement (warme start), niet de totale druk. Niet gebruikt; nog open.
