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
  - De SPlisHSPlasH-tijd bevat ook het uitlezen van de posities per frame in Python (14,7k × getPosition); gemeten overhead nog niet apart.
  - Onze tijd meet alleen het stappen; dat de twee verschillend zijn afgebakend is nog niet gecorrigeerd.
- **Gevolg voor de onderzoeksvraag:** op de CPU is B niet sneller dan een klassieke solver. Een eventuele winst moet van de GPU komen (gpu.js). Daarvoor is een SPHERIC-scène op de GPU en echte hardware nodig.
- Nog niet gedaan: druk in SPlisHSPlasH, meer resoluties, DualSPHysics, en het gelijktrekken van het deeltjesaantal.
