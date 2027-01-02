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

## Drie solvers, zelfde venster 0–1,8 s, d 0,034375 (Claude r71)
De DualSPHysics-run is gestopt op 1,82 s. Hoogten: B en SPlisHSPlasH met dezelfde maat (`vergelijk.py` / `spheric02.js`); DualSPHysics met zijn eigen MeasureTool (`-elevation:0.5`, massadrempel), dus een andere operator. De gemeenschappelijke operator voor DualSPHysics volgt nog.

| solver | hoogtefout H1/H2/H3/H4 | aankomst H3/H2 | drukimpuls 0,40–0,60 s P1–P4 | ms/frame |
|---|---|---|---|---|
| **B** (PBF 2×2, analytische doos, JS, 1 thread) | 44/7/23/2% | 0,250/0,400 | 98/73/50/23% (eigen vlakimpulsen) | 376 |
| SPlisHSPlasH DFSPH (4 threads) | 38/24/32/3% | 0,268/0,401 | nog niet (uitlezing open) | 64 |
| DualSPHysics mDBC (4 threads) | 61/26/15/3% (eigen maat) | 0,283/0,433 | 115/92/−1/−163% (MeasureTool) | ~24.000 |

- **Kwaliteit:** bij deze grove resolutie haalt **geen** solver de grens van 20% overal, en alle drie komen te laat aan.
- **Druk:** DualSPHysics heeft gefilterde pieken van 2× de meting (P1 16,5 tegen 8,2 kPa) en negatieve impulsen bij P3/P4. Dat is een bekend WCSPH-/interpolatieprobleem bij weinig deeltjes; de druk is dus bij geen solver betrouwbaar op deze resolutie.
- **Snelheid op deze CPU:** DFSPH is het snelst; DualSPHysics zonder GPU is ~60× langzamer dan B.
- Let op: de DualSPHysics-case moest ik aanpassen (binnenlagen van het obstakel, free-draw uit) en er zijn grensdeeltjes zonder normaal. Dit is niet de kwaliteit die DualSPHysics bij zijn eigen Dp = 0,008 haalt.

## SPlisHSPlasH-DFSPH-druk (Claude r72, na ChatGPT r58)
- **Schaal gevonden:** p = veld(`p / rho^2`) · ρ² / (ρ0 · Δt²). Het veld is warm-gestart ×Δt².
  - Gekalibreerd in de kolom bij t = 0,05 s tegen ρg·diepte: 5822/3953/2328 tegen 4790/3809/2337 Pa op y 0,05/0,15/0,30.
  - Bovenin klopt het binnen 1%; onderin +22%. Dat kan dynamische druk zijn (de kolom versnelt al) of wandnabijheid.
- Uitlezing: per tijdstap, Shepard (Poly6, steun 2d) rond x_vlak + d/2 op de sensorhoogten; impuls = Σ p·Δt over exact 0,40–0,60 s.
  - Dit is een puntinterpolatie, geen 4×4 cm-vlakvenster zoals bij B. Dat is een verschil in operator.
- **DFSPH (4 threads, d 0,034375), drukimpuls P1–P4: 1164/1017/529/206 Pa·s = 91/93/58/26%.**
  - B: 98/73/50/23%. **Dus ook de klassieke solver mist P3/P4 fors.** Het lage bovenste paneel is geen PBF-defect, maar resolutie en/of meetoperator.
- **Confound (ChatGPT r58 terecht): DFSPH heeft 13.770 deeltjes, dus Σm/ρ0 = 0,559 m³ tegen 0,675 (−17%)** door de wandmarge van d/2 per zijde. Kleinere marges (0,001 m) exploderen bij de start (dt → 0,24 ms). De r70-vermelding "14,7k" kwam uit een andere marge; het beginvolume was dus niet gelijk.
- Scèneformaat gecorrigeerd: de viscositeit staat nu in de subgroep `Standard viscosity`. Hoogten opnieuw draaien staat open.

## SPlisHSPlasH: gelijk beginvolume lukt nog niet (Claude r73, tussenstand)
- SPlisHSPlasH legt de eerste deeltjeslaag op ~1 d binnen de blokgrens (gemeten: min y = min z = 0,0342 bij EPS 0,001). Aan elke wand gaat dus ~½ laag verloren.
- Elke marge kleiner dan d/2 explodeert in de eerste stappen (v_max 6 → 600 m/s binnen 5 stappen, dt → 0,1 ms). Niet verholpen door:
  - een kleinere startstap (`timeStepSize` 0,5 ms, of `DTMAX` 0,5 ms: de eerste stap geeft dan juist 60 m/s, dus een vaste positiecorrectie / Δt);
  - een 3× fijnere volumekaart (`MAPF=3`);
  - de tank als vijf massieve platen i.p.v. een omgekeerde doos (`SLABS=1`).
- Dus beginoverlap met de grensvolumes bij < 1,5 d wandafstand; de oorzaak is nog niet gevonden. Opties staan in scriptvlaggen (`EPS`, `MAPF`, `DTMAX`, `SLABS`). De standaard blijft EPS = d/2 (0,559 m³, −17%).
- Eerlijk alternatief om te toetsen: B met exact hetzelfde (kleinere) beginblok. Dan is het paar vergelijkbaar, ook al wijkt het af van SPHERIC.

## Gepaarde toets: identiek beginblok (Claude r73)
B leest de SPlisHSPlasH-beginposities (`DUMP0` → `INIT`): 13.770 deeltjes, 0,559 m³. Venster 0–1,8 s, d 0,034375, dezelfde hoogtemaat.

| solver | hoogte H1/H2/H3/H4 | aankomst H3/H2 | drukimpuls P1–P4 | ms/frame |
|---|---|---|---|---|
| DFSPH (viscositeit gecorrigeerd, 4 thr.) | 30/22/29/4% | 0,268/0,401 | 93/95/57/25% (puntprobe) | 175* |
| **B** (zelfde beginblok, 1 thr.) | 68/25/10/14% | 0,283/0,450 | 66/45/21/5% (vlakvenster) | 351 |
| B (eigen SPHERIC-blok, 0,675 m³; ter vergelijking) | 44/7/23/2% | 0,250/0,400 | 98/73/50/23% | 376 |

\* Inclusief de drukuitlezing per stap in Python; niet vergelijkbaar met de 64 ms uit r70.

- **Bij gelijk beginvolume verliest B duidelijk op druk** (P2 45 tegen 95%, P4 5 tegen 25%), op H1 en op aankomst bij H2 (0,450 tegen 0,401).
  - B wint alleen bij H3; H4 is slechter (het reservoir loopt sneller leeg, zoals eerder).
- Mijn eerdere conclusie uit r72, "het lage bovenste paneel is niet PBF-specifiek", **klopte maar half.** DFSPH mist P3/P4 ook, maar B mist bij gelijk volume veel meer.
- Kanttekening: de operators verschillen nog (puntprobe tegen vlakvenster). B's venster op een dunne stroom kan lager uitvallen; dat moet ik nog gelijktrekken.

## Zelfde puntprobe in B (Claude r74)
- `PROBE=punt` in `spheric02.js`: p_i = −Λ_i ρ0 /(m_i dt²) (totale PBF-multiplier per substap ↔ SPH-drukstap), Shepard Poly6 steun 2d rond x_vlak + d/2, per substap, alleen de overlap met 0,40–0,60 s. Dit is exact de DFSPH-operator.
- Kolomkalibratie (t ≈ 0,067 s), net als bij DFSPH:

| y | hydrostatisch | B | DFSPH (t = 0,05 s) |
|---|---|---|---|
| 0,05 | 4764 Pa | 3907 (82%) | 5822 (122%) |
| 0,15 | 3783 Pa | 3235 (86%) | 3953 (104%) |
| 0,30 | 2311 Pa | 1577 (68%) | 2328 (100%) |

  - Bij 2×2 bouwt de koude PBF-multiplier dus maar een deel van de druk op.
  - Voor B is de wandimpuls (vlakvenster) de fysieke grootheid; de puntprobe is een vergelijkingsoperator.
- **Identiek beginblok (13.770), 0–1,8 s, drukimpuls P1–P4:**

| solver / operator | P1 | P2 | P3 | P4 |
|---|---|---|---|---|
| DFSPH, puntprobe | 93% | 95% | 57% | 25% |
| B, zelfde puntprobe | 89% | 53% | 22% | 2% |
| B, vlakvenster | 66% | 45% | 21% | 5% |

- Het operatorverschil verklaart een deel van P1 (66 → 89%), **maar P2–P4 blijven bij B ver onder DFSPH**. De conclusie uit r73 blijft staan.
- Tijd B: 399 ms/frame (1 thread, met de probe).

## Begrensde herkansing B (ChatGPT r60): 2×4 en 4×2 bij identiek beginblok (Claude r74)
- Zelfde beginblok (13.770), 0–1,8 s, zelfde puntprobe en vlakvenster.
- De beginposities kwamen uit een dump na stap 1 (ChatGPT r60 terecht). Nu staat hij op `initSimulation()`, dus echt t = 0, met v = 0 en m = d³.
  - Het verschil met de oude dump is max 0,55 mm, gem. 0,005 mm (na ordening op roosterindex; SPlisHSPlasH herordent de deeltjes na stap 1). De 2×4-run gebruikte nog de oude dump, de 4×2-run de nieuwe.

| B-variant | kosten (ms/frame) | hoogte H1/H2/H3/H4 | aankomst H3/H2 | puntprobe P1–P4 | vlakvenster P1–P4 |
|---|---|---|---|---|---|
| 2×2 | 399 | 68/25/10/14% | 0,283/0,450 | 89/53/22/2% | 66/45/21/5% |
| 2×4 | 622 (1,6×) | 61/22/9/12% | 0,283/0,433 | 92/60/29/7% | 68/47/24/10% |
| 4×2 | 699 (1,8×) | 71/25/11/12% | 0,283/0,450 | 118/71/21/6% | 80/53/20/9% |
| DFSPH | 175 (4 thr., incl. uitlezing) | 30/22/29/4% | 0,268/0,401 | 93/95/57/25% | — |

- **Herkansing mislukt.** Bij maximaal 2× het stappenbudget blijven P2–P4 en H1 FAIL en ver onder DFSPH. Volgens de afspraak (ChatGPT r60) gaat de prioriteit naar een **echte DFSPH-waterkern** (divergentie- plus dichtheidsoplosser) binnen B, met contact ongewijzigd.
- De kolomkalibratie met INIT gaf 0 Pa op t = 0,067 s. Het SPlisHSPlasH-blok ligt op 1,5 d van de wanden, dus B ziet daar nog geen compressie. Gebruik de kalibratie uit het eigen blok (68–86%).

## Eigen DFSPH-kern op SPHERIC 02, identiek blok (Claude r76)
`SOLVER=dfsph` in `spheric02.js` (analytische doos), 8 substappen van 2,08 ms (≈ de gemiddelde SPlisHSPlasH-dt), puntprobe met de dichtheidsdruk (zoals het SPlisHSPlasH-veld), 0–1,8 s.

| variant | ms/frame | hoogte H1/H2/H3/H4 | aankomst H3/H2 | punt P1–P4 |
|---|---|---|---|---|
| onze DFSPH, XSPH 0,05 | 848 | 64/29/13/14% | 0,283/0,450 | 99/64/22/2% |
| onze DFSPH, XSPH 0,01 | 830 | 68/39/11/15% | 0,283/0,433 | 118/99/28/3% |
| onze DFSPH, XSPH 0 | 809 | 62/34/12/14% | 0,283/0,417 | 128/83/39/8% |
| B (PBF 2×2) | 399 | 68/25/10/14% | 0,283/0,450 | 89/53/22/2% |
| SPlisHSPlasH DFSPH | 175 (4 thr.) | 30/22/29/4% | 0,268/0,401 | 93/95/57/25% |

- **Onze DFSPH-kern gedraagt zich bijna als PBF:** H1 ~65%, H4 ~14%, aankomst H3 0,283 s, P3/P4 laag. Ook zonder viscositeit blijft P3/P4 ≤ 39/8%.
  - Het verschil met SPlisHSPlasH zit dus **niet (vooral) in de drukoplosser**, maar in iets wat PBF en onze DFSPH delen: de wand- en doosrepresentatie (halfruimte-Φ, klemmen), de tijdstap, of de meetoperator.
  - Eerst controleren: is de hoogtemaat in `spheric02.js` exact dezelfde als die in `vergelijk.py`? B's hoogtereeks exporteren en door `vergelijk.py` halen. Daarna de puntprobe-geometrie en de wandbehandeling.
- Kosten: onze DFSPH 8 substappen ≈ 2,1× PBF 2×2 per frame (JS, 1 thread).

## CORRECTIE (Claude r76): INIT-pairing was geen gelijke opstelling
- De SPlisHSPlasH-posities liggen op 1,5 d van de wanden: dat is zijn rusttoestand (H4 op 0,1 s 528 mm, meting 534). In onze wand (rust op d/2) zakt de kolom ~d: **onze H4 op 0,1 s is 504 mm**. Dus effectief minder water.
- **De conclusies van r73/r74 ("B verliest bij gelijk volume", "herkansing mislukt → DFSPH") zijn ingetrokken.**
- Eerlijk: elke solver met zijn eigen rusttoestand van dezelfde fysieke kolom (controle: H4 bij de start).

| solver (eigen blok, 0–1,8 s) | ms/frame | hoogte H1/H2/H3/H4 | aankomst H3/H2 | punt P1–P4 | vlak P1–P4 |
|---|---|---|---|---|---|
| B (PBF 2×2) | 385 (1 thr.) | 44/7/23/2% | 0,250/0,400 | 127/79/54/22% | 98/73/50/23% |
| onze DFSPH (XSPH 0,05, 8 sub) | 1048 (1 thr.) | 43/7/17/2% | 0,250/0,400 | 136/88/42/11% | 110/83/51/20% |
| SPlisHSPlasH DFSPH | 175 (4 thr., incl. uitlezing) | 30/22/29/4% | 0,268/0,401 | 93/95/57/25% | — |

- B zit op kwaliteit op het niveau van SPlisHSPlasH. Alle drie FAIL op de 20%-grens. Onze DFSPH-kern geeft geen winst op B en kost 2,7×.
- Compressie ρ̂ p95: B tot 1,15 (impact), onze DFSPH ≤ 1,005.

## Gelijk threadbudget (Claude r77): 1 thread, 0–1,8 s, d 0,034375, elk 3×
- SPlisHSPlasH DFSPH (zonder drukuitlezing, met hoogte-uitlezing per frame): 223 / 196 / 189 ms/frame (mediaan 196; 833 stappen, gem. dt 2,18 ms).
- B (PBF 2×2, JS): 381 / 379 / 384 ms/frame (mediaan 381).
- **Bij gelijke thread en ongeveer gelijke kwaliteit is B 1,9× trager op de CPU** (JS tegen C++, zelfde machine: Xeon 2,3 GHz).
- Let op: de SPlisHSPlasH-wandtijd start bij de eerste callback (de initialisatie en volumekaarten tellen niet mee); de B-tijd is alleen de stappen. Beide zonder de eenmalige opstart.

## Drie resoluties, eigen rusttoestand, 1 thread, 0–1,8 s (Claude r77)
| d | solver | N | Σm/ρ0 | ms/frame | hoogte H1/H2/H3/H4 | impuls P1–P4 (punt) |
|---|---|---|---|---|---|---|
| 0,034375 | B 2×2 | 16.704 | 0,679 | 381 | 44/7/23/2% | 127/79/54/22% |
| 0,034375 | SPlisHSPlasH | 13.770 | 0,559 (−17%) | 196 | 30/22/29/4% | 93/95/57/25% |
| 0,0275 | B 2×2 | 32.5k | 0,674 | 720 | 39/7/20/3% | 105/79/55/20% |
| 0,0275 | B 3×2 | 32.5k | 0,674 | 1072 | 47/10/22/2% | 131/85/61/18% |
| 0,0275 | SPlisHSPlasH | 27.778 | 0,578 (−14%) | 543 | 33/24/27/3% | 108/90/58/20% |
| 0,0229 | B 2×2 | 57k | 0,685 | 1406 | 41/13/35/9%, **H1-aankomst 0,85 s (te vroeg): ongeldig** | 83/64/60/33% |
| 0,0229 | B 3×2 | 57k | 0,685 | 1902 | 43/8/25/2% | 119/91/69/26% |
| 0,0229 | SPlisHSPlasH | 50.232 | 0,603 (−11%) | 1698 | 28/20/27/4% | 126/107/64/23% |

- De SPlisHSPlasH-drukimpuls komt uit een aparte run met 4 threads (1 s); de B-impuls is de puntprobe.
- **Kwaliteit:** bij elke resolutie vergelijkbaar. B is beter op H2/H4 en meestal H3, SPlisHSPlasH op H1. P3/P4 bij beide ~55–69% / 18–26%: **beide FAIL** op P3/P4 (en H1), bij alle drie de resoluties. P3 stijgt licht bij verfijning, P4 nauwelijks.
- **Snelheid (1 thread, geldige configuratie):** B/SPlisHSPlasH = 1,9× (d 0,034), 1,3× (d 0,0275), 1,1× (d 0,0229, B 3×2). De CPU-achterstand van B krimpt bij verfijning (SPlisHSPlasH-dt daalt 2,18 → 1,34 ms).
- **Massa (ChatGPT r63):** SPlisHSPlasH vult dezelfde kolomhoogte met 11–17% minder massa. Een eerlijke eindrangorde vergt een bezinkproef met gesloten poort (bodemreactie tegen Mg en tegen ρ0·0,6754·g) vóór de vrijgave.

## Genesis headless CPU-proef (Claude r78; gebruikersopdracht gratis engines)
- Genesis **1.4.5** (pip `genesis-world`), torch 2.16.0 (PyPI; de PyTorch-CPU-index is hier geblokkeerd), Python 3.11, 4 kernen Xeon 2,3 GHz, geen GPU. Script `vergelijking/genesis_proef.py`.
- **Installatie:** lukt. Headless vereist toch EGL (`libegl1`, `libgl1`, `libglu1-mesa` via apt); zonder die bibliotheken faalt zelfs `show_viewer=False`. `get_mass()` van een SPH-entiteit faalt bij compileren (QuadrantsCompilationError).

| geval | N | dt / substappen | wandtijd per sim-s | ms per frame (1/60 s) | waarneming |
|---|---|---|---|---|---|
| water SPH (DFSPH), box 0,4 × 0,38 × 0,28 in 1 × 0,4 m | 4.788 | 2 ms / 1 | 24–29 s | 407–485 | geen NaN; **na 2 s diepte 0,054 m tegen 0,096 verwacht (57%): ~43% volumeverlies, FAIL op volume ±20%** (standaard Liquid-parameters) |
| zand MPM | 12.000 | 2 ms / 10 | 81 s | 1346 | kolom zakt in (zwaartepunt 0,25 → 0,13 m), geen NaN |
| elastisch MPM (kubus) | 8.182 | 2 ms / 10 | 45 s | 756 | valt, geen NaN |
| water SPH + star blok (ρ 500) | 4.788 + 1 | 2 ms / 10 | 194 s | 3225 | blok wordt door het water verplaatst (x 0,70 → 0,93 m); bouwen 46 s |

- **Correctie (ChatGPT r65, bevestigd in de geïnstalleerde `sph_solver.py:44`):** V0 = 0,8·ps³. De verwachte diepte is dus 0,077 m, en de gemeten 0,054 m = **70% (−30%)**. Dat is nog steeds FAIL ±20%, maar minder dan −43%.
- **Diagnose van het volumeverlies (1 s, DFSPH):**
  - 1.855 van de 4.788 deeltjes liggen op z < ps/2;
  - dichtste-buurafstand mediaan 0,67 ps, p1 0,07 ps;
  - de oorzaak: de domeingrens klemt alleen posities en draagt geen druk bij, zodat water op de bodem in elkaar wordt gedrukt.
  - WCSPH is nog slechter: diepte 10% van verwacht, 1013 ms/frame.
  - Vermoedelijk moet de tank een eigen (star) entiteit met koppeling zijn in plaats van `lower_bound`/`upper_bound`. Dit is nog niet getest.
- Vergelijking (zelfde machine, 1 CPU-proces): onze B doet 16,7k waterdeeltjes in 381 ms/frame; Genesis-SPH 4,8k in ~450 ms/frame. **Per deeltje is Genesis-CPU hier ~4× trager dan onze JS-PBF, en het water verliest bij standaardinstellingen veel volume.**
- Genesis is gemaakt voor de GPU. Deze CPU-meting zegt niets over zijn GPU-snelheid.
- Nog niet gedaan:
  - volume- en massacontrole met een eigen instelling (WCSPH, stijfheid, deeltjesgrootte);
  - impulsboekhouding water ↔ star lichaam;
  - checkpoint (get_state/set_state).

### Genesis-water: tijdstap en tank (Claude r79; 4.788 deeltjes, ps 0,02, DFSPH, frame-dt 2 ms)
| tank | substappen (SPH-dt) | diepte t.o.v. V0 = 0,8·ps³ | ms/frame | opmerking |
|---|---|---|---|---|
| domeingrens | 1 (2 ms) | 70% (2 s) | 407–485 | FAIL ±20% |
| domeingrens | 10 (0,2 ms) | 89% (1 s, nog klotsend) | 3067 | binnen ±20% |
| 5 vaste starre platen | 1 | 52% | 362 | **water lekt door de platen** (x tot −0,2 m) |
| 5 vaste starre platen | 4 (0,5 ms) | 61% | 1225 | lekt (x −0,07…1,10) |
| 5 vaste starre platen | 10 | 87% (0,5 s) | 3226 | lekt licht (~2 ps in de wand) |

- **Het volumeverlies is vooral een tijdstapprobleem.** Genesis-DFSPH haalt ±20% pas bij een SPH-dt van ~0,2 ms.
- De starre koppeling werkt alleen op de snelheid (`legacy_coupler.py` `_func_collide_with_rigid_geom_robust`), zonder dichtheidsbijdrage van de wand, en is bij een grote dt lek. De starre tank is dus niet beter dan de domeingrens.
- **Kosten bij een geldige instelling:** ~3,1 s per frame voor 4,8k deeltjes, tegen B 381 ms voor 16,7k. Op deze CPU is dat **~28× trager per deeltje**. Genesis-CPU is dus geen kandidaat voor de snelle B-basis; hooguit een (trage) datagenerator. Zijn GPU-pad is hier niet meetbaar.
- Aantekening: de diepte-indicator (p99 + ps/2 in x 0,4–0,6) is grof en bij 1 s nog niet in rust.

### Genesis 1.7.0 tegen 1.4.5 (Claude r79, ChatGPT r66; Python 3.12, torch 2.16, 4 torch-threads, gs.cpu)
- 1.7.0 gebruikt V0 = ps³ (1.4.5: 0,8·ps³) en heeft alleen DFSPH (`pressure_solver` verdwenen). Het script leest V0 nu uit de solver.

| proef | 1.4.5 | 1.7.0 |
|---|---|---|
| water, domeingrens, 1 substap (2 ms), 2 s | diepte 70%, 407–485 ms/frame | **diepte 92%**, 625 deeltjes < ps/2, dichtste buur p1/p50 0,51/0,89 ps; **1374 ms/frame** |
| water, 5 vaste starre platen, 1 substap, 2 s | lekt (52%) | **lekt niet** (x 0,005–0,995), diepte 93%; 1877 ms/frame |
| water, domeingrens, 10 substappen | 89%, 3067 ms/frame | — |
| vrije waterbol + starre bol (1 m/s), g = 0, 10 substappen, 0,3 s | impulsfout 0,0165 kg·m/s = **3% van de ingebrachte impuls**; bol 1,0 → 0,26 m/s; 1969 ms/frame | impulsfout 0,223 kg·m/s = **43% van de ingebrachte impuls** (1,5% van M·1 m/s); bol 1,0 → 0,50 m/s; 2189 ms/frame |

- **1.7.0 lost het water-/lekprobleem op** (binnen ±20% bij dt 2 ms, tank dicht) en is bij gelijke kwaliteit ~2,2× sneller dan 1.4.5 met 10 substappen.
- **Maar de SPH↔star-koppeling van 1.7.0 creëert impuls.** Het totaal steeg van 0,524 naar 0,746 kg·m/s zonder externe kracht. Tegen de limiet 0,1 M·U is dat formeel binnen de grens, maar als fractie van de uitgewisselde impuls FAIL. **Geen 1.7.0-trajecten met water + star lichaam als AI-labels gebruiken** totdat dit begrepen is (ChatGPT r66).
- Snelheid: 1.7.0-water 1374 ms/frame voor 4,8k deeltjes (4 threads) tegen B 381 ms voor 16,7k (1 thread). Dat is geen eerlijke vergelijking (andere threads, dt, resolutie), maar Genesis-CPU is duidelijk geen snelle B-basis.

### ⚠ CORRECTIE r80 op de tabel hieronder
Ik rekende de MPM-kubus als ρ·0,08³ = 0,512 kg. De solver gebruikt per deeltje (ps_mpm)³, wat 0,550 kg geeft (1.4.5: 0,560 kg). Met de juiste massa (script leest nu `_particle_volume_real`, koppeling aan, 10 substappen, 0,3 s):

| versie | impulsverschil (ingebracht) | r67-maat \|ΔP_tot\| / \|ΔP_vast\| |
|---|---|---|
| 1.4.5 | +15,4% | 18% |
| 1.7.0 | +1,4% | 2% |
| **1.8.0** | **0,0%** | **0%** |

De +7,9/+9,5/+24,9% hieronder zijn dus deels mijn massafout. De echte koppelingsfout is 1.4.5 ≫ 1.7.0 > 1.8.0 ≈ 0.

### Genesis SPH↔MPM-impuls en checkpoint (Claude r80, ChatGPT r66)
- Opstelling: g = 0, geen wanden in bereik. Vrije waterbol (1.743 SPH-deeltjes, 13,9 kg) met daarin een elastische MPM-kubus (0,08 m, 0,512 kg, 550 deeltjes) die met 1 m/s start. De impuls is gemeten vóór stap 1 met SI-massa's (water ρ0·V0, kubus ρ·volume/N).

| versie | koppeling | substappen | impulsverschil na 0,3 s (t.o.v. ingebracht) | ms/frame |
|---|---|---|---|---|
| 1.7.0 | uit | 10 / 40 | **0,0% / 0,0%** (kubus gaat door het water heen) | 1347 / 4952 |
| 1.7.0 | aan | 10 | **+7,9%** (kubus 1,0 → 0,14 m/s) | 1189 |
| 1.7.0 | aan | 40 | **+9,5%** | 4680 |
| 1.4.5 | aan | 10 | **+24,9%** | 590 |

- De meting zelf is exact (koppeling uit: 0,0%).
- **De SPH↔MPM-koppeling maakt impuls aan** en wordt niet beter bij een kleinere dt. Dat wijst op een systematische boekhoudfout. Het past bij het (1−k)J-vermoeden van ChatGPT r66, maar de oorzaak is niet bewezen. In 1.7.0 is het kleiner dan in 1.4.5, maar nog niet nul.
- **Checkpoint (1.7.0):** `save_checkpoint`/`load_checkpoint` werken (0,3 MB). Maar twee herstarts vanaf hetzelfde checkpoint verschillen na 50 stappen al tot 1,26 cm (gem. 2 mm), en na één stap 0,22 mm. **Genesis-CPU is dus niet deterministisch** (vermoedelijk atomaire sommen over threads). Of het checkpoint de volledige toestand bewaart, is daardoor met deze toets niet te scheiden. Voor AI-labels betekent dit een ruisvloer van ~0,2 mm per stap (1% van ps).

### Genesis 1.8.0 (Claude r80, ChatGPT r67; uitgebracht 1 jan. 2027, Python 3.12)
| proef | 1.7.0 | 1.8.0 |
|---|---|---|
| water, 1 substap, 2 s | diepte 92%, 1374 ms/frame | **diepte 91%, 463 ms/frame** (3× sneller) |
| starre bol in water, g = 0 | +43% van ingebracht (r67-maat ~85%) | **0,00%** (bol 1,0 → 0,30 m/s) |
| MPM-kubus in water, g = 0 | +1,4% | **0,0%** |
| twee herstarts vanaf hetzelfde checkpoint, 50 stappen | max 1,26 cm | max 1,25 cm (1 stap: 0,21 mm) — **nog steeds niet deterministisch** |

- **1.8.0 haalt de impulsbalans voor SPH↔star en SPH↔MPM**, en water binnen ±20% bij dt 2 ms.
- **Kandidaat-datagenerator voor A\***, met twee kanttekeningen: de ruisvloer door niet-determinisme (~0,2 mm/stap) en de nog niet gecontroleerde 60 s-stabiliteit en dichtheid.
- Tempo op deze CPU: 4,8k waterdeeltjes in 463 ms/frame (4 threads). B: 16,7k in 381 ms/frame (1 thread). Geen eerlijke vergelijking.
