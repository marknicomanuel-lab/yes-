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

## Water + starre bol (r51, `code/float.js`)
- **Koppeling:** de bol is voor het water een set vaste grensdeeltjes (Akinci 2012) die meebewegen. De terugkoppeling gaat exact via J = ΔP_water − M_w·g·dt − J_wand − J_klem (de bol krijgt −J). Indringing wordt massagewogen teruggeduwd.
- **Volumecorrectie is nodig:** zonder V_bol/N vullen 81 roosterdeeltjes maar 72% van de bol, en zinkt ρ = 750.
- **Archimedes (R = 0,075 m, d = 0,025 m, 2×2, 4 s):**

  | ρ_bol | ondergedompeld | Archimedes |
  |---|---|---|
  | 250 | 26,5% | 25% |
  | 500 | 54,0% | 50% |
  | 750 | 85,2% | 75% |
  | 1500 | zinkt naar de vloer | — |

  Alles **binnen 20%**, maar systematisch iets te diep (+6 tot +14%). Schommeling ±1–2 mm, max indringing 0,1–0,2 d. ~61 ms/frame CPU (2573 deeltjes).
- **Bias gescheiden (r52):** met grensdeeltjes tot R (in plaats van R − d/2) komt 250/500/750 uit op **23,1 / 50,2 / 78,2%** (−8 tot +4%); dat is nu de standaard.
  - De hoogtemeting zelf verschuift het resultaat ±5 punten (p97 + d/2 tegen de kolommediaan).
  - De volumehoogte (zonder compressie) ligt ~17 mm hoger, dus het water is ~7% samengedrukt. Dat verklaart de bias niet, want compressie geeft juist méér opwaartse kracht.
- **Directe impuls en koppel per object (r58, ChatGPT r44/r45):** `pbfStep(…, stats)` met `stats.Jfixed` geeft per vast deeltje de tegenkracht van elk paar water–vast.
  - Voor de bol is de som **exact gelijk aan de globale rest** (verschil 0,00%), want de paartermen zijn antisymmetrisch en wand en klem staan apart geboekt.
  - Het **koppel** |L|/R is 1,5–3,8% van |J|: een onechte draaiing door het rooster (een echte bol voelt geen koppel van druk). Nu genegeerd, want de bol draait niet; bij een blok wel meenemen.
  - **Indringing p95: 0,001–0,036 d** (grens 0,2 d), max 0,07–0,24 d.
  - **r60 (ChatGPT r47):** r = 0 geeft een deterministische normaal omhoog; eind-indringing na wegduwen: p95 ≤ 0,001 d, max ≤ 0,005 d (zinkende bol 0,136 d); vloerindringing ≤ 0,012 d; vloerimpuls van de bol apart geboekt.
  - **r59:** de dynamica gebruikt nu de directe Jd. p95 en max worden op hetzelfde moment gemeten (na de bolverplaatsing, vóór het wegduwen): p95 ≤ 0,03 d, max ≤ 0,24 d, nooit > 0,2d behalve bij een zinkende bol (0,00%); contactdeeltjes met indringing > 0: 2,6–15%. Archimedes 23,6 / 49,0 / 78,3%.
- **Vallende bol (r52):** ρ 500, 0,15 m boven het water, inslag 1,8 m/s. Geen tunneling; diepste punt onderkant 67–70 mm boven de vloer; max indringing 0,23 d (2×2) en 0,11 d (4×2). Daarna drijft hij op 50,5% (2×2).

## SPHERIC 02, grof (r53, `code/spheric02.js`)
- Koud PBF 2×2; obstakel als vaste grensdeeltjes (volumecorrectie) en water uit de doos geduwd. De geometrie komt deels uit secundaire bronnen (spheric-sph.org en arXiv zijn hier geblokkeerd).
- **Aankomst bij H2** (> 2 cm): **0,400 s** (d = 0,05, 5500 deeltjes, 121 ms/frame) en **0,417 s** (d = 0,033, 18 870 deeltjes, 391 ms/frame), tegen **0,406 s gemeten**. Binnen 3%.
- **H4** (in het reservoir) is bij beide resoluties gelijk (1,5 s: 0,186/0,185 m), dus geconvergeerd. Nog niet vergeleken met de gemeten curve.
- **H1** (achter het obstakel): 0,88 s tegen 0,62 s, dus **niet geconvergeerd** (het splashgedrag rond het obstakel is grof).
- **Meetcurves (r57)**, via ChatGPT r44: een kopie van de meetdata in vamseeachanta/digitalmodel, gemiddeld per 0,05 s in `code/spheric02_exp.csv`.
  - **Probenamen in de data passen niet bij de x-volgorde:** het water komt eerst bij "H1" (0,218 s), dan "H2" (0,368 s), dan "H3" (0,92 s). Gekoppeld op fysica: H1 ↔ x 1,488, H2 ↔ 0,992, H3 ↔ 0,496, H4 ↔ 2,638. Nog te controleren tegen de officiële fig. 6–7.
  - Open bovenkant. Hoogte = verbonden water vanaf de vloer, niet de hoogste spat.
  - **d = 0,05, 0–6 s:**

    | probe-x | RMS-fout hoogte | gem. gemeten | aankomst sim / meting (0,05-s-bins) |
    |---|---|---|---|
    | 1,488 | 43 mm | 184 mm | 0,267 / 0,25 s (ruw 0,218) |
    | 0,992 | 38 mm | 198 mm | 0,400 / 0,40 s (ruw 0,368) |
    | 0,496 | 57 mm | 193 mm | 1,15 / 0,95 s |
    | 2,638 | 46 mm | 245 mm | — |

    Relatief is dat 19–30%, dus **op de grens van 20%**. Fijnere resolutie nog niet gedraaid over 6 s.
- **r58 (na ChatGPT r45):**
  - **Probe-aliassen:** de CSV-kolom H1 is officieel H3 (x = 1,488), en de CSV-kolom H3 is officieel H1 (x = 0,496). Bevestigd via fig. 6 en twee andere bronnen. De geometrie blijft; `spheric02.js` koppelt op x.
  - **Timing was fout** (tms/rows/6 bij rows elke 3 frames): werkelijk **127 ms/frame** (d = 0,05) en 393 ms/frame (d = 0,033), niet 62. Nu een expliciete frameteller.
  - **Vaste footprint** van ±0,05 m, onafhankelijk van d. De simulatie is ook gefilterd zoals de meting (±0,025 s); dat verandert ≤ 1 mm.
  - **Twee meetlatten**, vooraf gekozen: de hoofdmaat is RMS / gemiddelde gemeten hoogte; daarnaast RMS / 0,55 m.

    | probe-x | d = 0,05 | d = 0,033 | aankomst (d = 0,033) / meting ruw |
    |---|---|---|---|
    | 0,496 (officieel H1) | 30% / 10,6% | **23% / 8,1%** | 1,10 / 0,92 s |
    | 0,992 (H2) | 19% / 6,9% | **17% / 6,2%** | 0,417 / 0,368 s |
    | 1,488 (H3) | 23% / 7,8% | **22% / 7,4%** | 0,250 / 0,218 s |
    | 2,638 (H4) | 18% / 8,2% | **16% / 7,1%** | — |

    **Fijner is overal beter**, maar op de hoofdmaat zitten nog 2 van de 4 probes boven 20%, dus **nog geen PASS**. Aankomst 0,03–0,05 s te laat, deels omdat de drempel van 2 cm onder d/2 ligt.
- **Kracht op de doos (r58, indicatief, d = 0,05):** directe impuls (`stats.Jfixed`) plus de tegenimpuls van het wegduwen.
  - Piek 293 N bij 0,55 s; vlakgemiddelde druk 4,5 kPa in de piek, 2,5 kPa over 0,4–0,6 s en 0,8 kPa over 1–2 s.
  - Meting P1 (lokaal, laag): 6,5 en 2,9 kPa, ruwe piek 11,2 kPa bij 0,415 s.
  - Niet gelijkwaardig (vlakgemiddelde tegen een punt laag op het vlak), maar de simulatie lijkt **te laag en te laat** (piek 0,14 s later).
- **r59 (na ChatGPT r46):**
  - **Uitduwimpuls gecorrigeerd:** de tegenimpuls is +m·v_voor (de snelheid gaat naar 0), niet −m·Δx/dt. Alle 3 componenten; op het voorvlak ook naar het sensordeeltje.
  - **Gelijk beginvolume:** d = 0,55/k. d = 0,05 geeft +1,8%, **d = 0,034375 geeft +0,5%**; de eerdere d = 0,0333 had **+3,2%** (kolom 0,566 m hoog).
  - **Hoogten (d = 0,034375, 0–6 s):** RMS/gem. 22 / 17 / 24 / 18% (x 0,496 / 0,992 / 1,488 / 2,638), RMS/0,55 m 6–8%. **Nog 2 van 4 boven 20%, geen PASS.** CPU 352 ms/frame.
  - **Lokale druk P1–P4:** per sensor het dichtstbijzijnde grensdeeltje uit de voorste laag. Druk = directe x-impuls (paren + uitduwen) / dt / oppervlak, gefilterd ±0,025 s zoals de meting.

    | sensor (y) | piek sim / meting (gefilterd), tijd | 1–6 s: RMS / gem. |
    |---|---|---|
    | P1 (0,021) | 6,8 / 8,2 kPa (83%), 0,50 / 0,45 s | 0,47 / 2,11 kPa (22%) |
    | P2 (0,061) | 5,7 / 7,4 kPa (77%), 0,50 / 0,45 s | 0,37 / 1,70 kPa (22%) |
    | P3 (0,101) | 3,8 / 5,6 kPa (68%), 0,55 / 0,45 s | 0,41 / 1,44 kPa (28%) |
    | P4 (0,141) | 1,3 / 5,0 kPa (26%), 1,45 / 0,50 s | 0,91 / 1,02 kPa (89%) |

    Ruwe meetpieken 11,2 / 8,1 / 6,6 / 7,2 kPa: 50-ms-bins vangen de smalle piek niet. **Laag op het vlak komt het redelijk in de buurt, hoog niet.** Sensoroppervlak onbekend; hier 11 cm² (d = 0,034).
  - **Netto kracht / voorvlak** telt ook het achtervlak mee, dus het is geen voorvlakdruk (ChatGPT r46). Alleen indicatief: piek 337 N.
- **Open:** d = 0,025 (~60k deeltjes, ~20 min CPU).

## Browserdemo (r54, `demo/`)
- Stap 1, CPU: dezelfde modules (`../code/pbf.js`) in de browser, met een canvas-zijaanzicht. 1728 waterdeeltjes + bol: **26,6 ms/frame** simulatie, 27 fps (headless Chromium, één kern). De bol komt na de dambreak drijvend tot rust.
- WebGPU: headless Chromium geeft alleen een software-adapter (SwiftShader, met `--enable-unsafe-webgpu --use-angle=swiftshader --enable-features=Vulkan`). Goed om de juistheid te toetsen, **niet** om snelheid te meten. Snelheid moet op echte hardware gemeten worden.

## WebGPU-versie (r55, `demo/gpu.js`)
- 8 kernels per substep: voorspellen + klemmen, cellen wissen, invoegen (atomics, 32 sleuven per cel), burenlijst (≤ 80, één keer per substep zoals de CPU), dan per iteratie λ, Δx (gather, geen atomics), toepassen + klemmen, en tot slot de snelheid. f32.
- **Toets** (`demo/gputest.html`, 1000 deeltjes, alleen een vloer): na 1 frame een verschil van **3,7e-5 d** (max 1,0e-4 d), dus dezelfde wiskunde.
- Na ~10 frames lopen deeltjes uiteen, maar **dat is chaos, geen fout**: CPU tegen CPU met een verstoring van 1e-7 d groeit even snel (1,41 d tegen 1,40 d op frame 30).
- **Macro blijft gelijk:** de halve breedte verschilt 0,0 / 0,3 / 0,1% op frame 10 / 30 / 60.
- **Hoekcorrectie (r56, `demo/walltab.js`):** Φ₂ en ∂Φ₂ als tabel 129², Φ₃ en ∂Φ₃ als tabel 33³; de afgeleiden komen uit een eigen tabel, zodat de gradiënt continu blijft.
  - Tabelfout max: Φ₂ 1,2e-4, ∂Φ₂ 3,4e-4/H, Φ₃ 2,2e-3, ∂Φ₃ 5,3e-3/H.
  - Dambreak in een doos met alle 6 wanden (768 deeltjes), GPU tegen CPU: na 1 frame **5,6e-5 d**; front (p98) 0,359/0,600/0,587 m gelijk tot op 1 mm op frame 10/30/60; gemiddelde hoogte ≤ 0,1 mm verschil.
- **Overloop (r57, ChatGPT r44):** nu cumulatieve vlaggen voor de ruwe celbezetting en de ruwe burentelling (`overflow()`).
  - De vloertoets van r55–r56 liep wél over in de late frames (water buiten het rooster → randcellen tot 90/32). Met een groter rooster: 14/32, 40/80. Macro onveranderd.
  - Dambreak in een doos: 13/32, 43/80, OK.
  - Een samengeperst blok laat de vlag afgaan (216/32, 283/80), zoals bedoeld.
- **Tabelgradiënt tegen eindige verschillen (r57):** in een drievlakshoek ligt de tabelgradiënt dicht bij de exacte (max 1,5e-3/H), maar wijkt tot 2,6e-2/H af van de afgeleide van de geïnterpoleerde dichtheid (~2% van de grootste gradiënt). Klein, maar niet exact consistent.
- **Veilige fallback (r58, ChatGPT r45):** `makeSafeGpuPbf` leest na elk frame de vlaggen.
  - **Bij overloop:** terug naar de laatste geldige toestand, MAXC en MAXN verdubbelen en het frame opnieuw doen. Toets: een blok op 0,7d met grenzen 8/16 geeft na 3 terugvallen (64/128) een geldig frame.
  - **Buiten het rooster:** stop met een melding; de toets vindt 1 van 1.
  - **r59 (ChatGPT r46):** de snapshot staat nu **op de GPU** (copyBufferToBuffer). Per frame worden alleen 16 bytes vlaggen teruggelezen (cel, buren, buiten, NaN/Inf), en er is een eindcontrole na de laatste apply in de velocity-kernel.
    - Ongeldig frame: altijd eerst herstellen. Buiten het rooster of NaN: herstellen en vergrendelen (toets: x₀ = 5,00 hersteld).
    - Bij groei: oude buffers vernietigen, een nieuwe instantie op hetzelfde device, en een controle van de apparaatlimiet.
    - Kosten van de veilige modus: +4% (software-adapter, relatief).
  - **Gevonden fout:** het rooster was bij L/H = 12 maar 12 cellen breed (floor(0,6/0,05) = 11 in f64), dus deeltjes op de verre wand telden als "buiten". Nu ceil + 1. De uitkomsten van r56 blijven geldig, want cellOf klemde die deeltjes naar de juiste randcel.
- **r60 (ChatGPT r47):**
  - NaN/Inf nu via de bits (exponent alle enen) plus een snelheidsgrens, niet q != q.
  - Groei: beide buffers (cellen en buren) worden vóór allocatie getoetst tegen maxStorageBufferBindingSize én maxBufferSize; de oude instantie wordt pas vernietigd als de nieuwe klaar is.
  - frame en read lopen na elkaar. Kosten veilige modus: 1% (software-adapter).
- **GPU-bol (r60, `demo/gpu.js`, toets `demo/gpuball.html`):** helemaal op de GPU, zonder teruglezen per substep.
  - Boltoestand en impulssom staan in de cellenbuffer (atomics; de impuls als vaste komma, 1e8 per N·s).
  - Kernels: ballPredict, placeFixed (offset in x0 van het vaste deeltje), dan PBF met per-deeltje volume/invM (vast: V_bol/N, invM = 0), de directe tegenimpuls in delta (zoals stats.Jfixed), pushout (J = m·v_n·n, r = 0 geeft de normaal omhoog) en ballCorrect (impuls, wandklem, snelheid). De snapshot bevat ook de bol.
  - **Toets tegen de CPU (sim.js, dambreak + bol ρ 500, 4 s):** na 10 frames gelijk (206,9 mm); daarna chaos in het spatten. **Rustpositie laatste seconde: CPU 110,3, GPU 110,5 mm (0,01 d).** Waterfront ≤ 3 mm verschil; 0 ongeldige frames.
- **r61 (ChatGPT r48):**
  - **Vaste komma begrensd:** de schaal volgt uit |J| ≤ 2·M_water·vcap + M_bol·g·dt, met vcap = 50 m/s. Boven vcap is het frame ongeldig (eindcontrole na pushout en op de bol), dus de i32-som kan niet overlopen. De grens is 2700 N·s per as per substep; de schaal 7,2e5 per N·s geeft een resolutie van 1,4e-6 N·s.
  - select(d/r) vervangen door een expliciete if.
  - Groeitoets met n inclusief de bol en +18 woorden; de eerste allocatie wordt ook getoetst; validatie- en geheugenfouten via error scopes; destroy ruimt ook ballSnap op; reset wacht op het lopende frame.
  - **Fout gevonden door de zware bol (ρ 2000):** ballPredict klemde niet tegen de wanden, waardoor de vaste deeltjes onder de vloer kwamen. Na het klemmen geen ongeldige frames meer.
  - **Resultaten (laatste seconde, CPU tegen GPU):** bol-y ρ 100: 145,0 tegen 148,3 mm; ρ 500: 110,3 tegen 109,9 mm; ρ 2000: 60,0 tegen 60,2 mm. GPU-eind-indringing na pushout en correctie: p95 0,000 d, max 0,034 d.
  - **Demo-meting eerlijker:** alleen geaccepteerde frames; solver p50/p95 na 30 frames opwarmen; tekenen apart; gesimuleerde s per s. Software-adapter: CPU p50 26 ms, GPU p50 20 ms (incl. teruglezen), tekenen 2 ms. Geen snelheidsclaim.
  - **Drukkalibratie stil water (`code/presscal.js`):** vast blok 0,2×0,1 m in water van 0,3 m. De kracht op alle grensdeeltjes (Jfixed plus uitduwen) gaat naar het dichtstbijzijnde zijvlak, gesommeerd per hoogteband.
    - d = 0,025, 2×2: normaalkracht per vlak **−31 tot −32%** onder ½ρgh²b. Het profiel is lineair, maar de helling is 0,76·ρg en het water aan de top te laag. Daarnaast een onverwachte opwaartse kracht op het blok van 19 N.
    - Meer iteraties helpen nauwelijks: 2×4 −28%, 4×2 −27%, 4×8 −25%.
    - d = 0,0167: **−36 / −45%**, met 13.479 uitduwgevallen in 1,5 s (lekken in het blok).
    - **Conclusie:** druk uit grensdeeltjesimpulsen is **niet gekalibreerd** en convergeert niet met d. Dat verklaart waarschijnlijk een deel van het tekort bij SPHERIC P1–P4; het bewijst niet dat de waterbeweging fout is.
    - Kandidaat-oorzaken, nog niet getoetst: niet-isotrope spanning van koud PBF (zijdelingse druk < verticale), de grensvolumes, het lekken.
  - **r62, oorzaak van het druktekort (`presscal.js`, 2×2, d 0,025, tenzij anders vermeld):**
    - **Lege tank, analytische wanden:** zijwand −7% (4×8: −3%), vloer −4% (4×8: −0%). De PBF-druk is dus vrijwel isotroop en ρgh klopt op grote wanden.
    - **Scheidingswand van grensdeeltjes over de volle breedte:** 163,8 N tegen 162,9 N op de linkerwand. De Jfixed-boeking is exact; de impulsbalans klopt.
    - **Grensafstand d/2 in plaats van d:** niet beter (−41/−27%), dus de corrugatie is niet de oorzaak.
    - **Vrijstaand blok:** groter blok (0,4×0,2) −17 tot −26%, klein blok (0,2×0,1) −31%. Dat wijst op een randeffect: vlakken die klein zijn ten opzichte van H = 2d, met diagonale krachten op de verticale ribben. Daarnaast een opwaartse kracht op het blok die meegroeit (19 → 40 N): een deel van de drukkracht staat niet loodrecht op het vlak.
    - **Gevolg voor SPHERIC:** de doos daar (0,16 m breed, H = 0,069) zit diep in het randregime. De lokale druk P1–P4 is daarom niet als model te toetsen zonder fijnere d of een andere grensvoorstelling.
    - **Snedeflux** (ChatGPT r49) 1,5d vóór het −x-vlak, over de blokbreedte: 40,1 N tegen 44,1 (−9%, bulk vrijwel hydrostatisch), terwijl het vlak 30,2 N krijgt (−32%). De tangentiële kracht per vlak is klein (4–5 N). De ~10 N gaat dus zijwaarts in de grenslaag rond de ribben. Het is een **grenslaageffect van een vrijstaand lichaam**, niet de bulk.
    - **GPU-accumulatie:** overloop per optelling gedetecteerd via de oude atomicAdd-waarde plus een conversiegrens; getoetst met schaal 1e12 (gedetecteerd bij de inslag, frame 14).
    - **r63 (ChatGPT r50):** JwallI wordt nu vóór de predict-klem nulgesteld en de snede telt het snijpunt. **De verticale balans sluit:** vloer 667,0 N = gewicht 647,5 + opwaartse blokkracht 19,3 N; scheidingswand 367,1 = 353,2 + 13,6. De opwaartse blokkracht is dus een echte modelkracht, geen boekingsfout. Lege tank: vloer 0,0%, wanden −6%.
    - **r63: analytisch blok (`params.solids` in pbf.js, `presscal.js … analytisch`):** dichtheid = ∫W over de doorsnede van de halfruimtes van het blok (Φ₁/Φ₂/Φ₃ van de vlakken binnen H). Gecontroleerd tegen Monte Carlo (vlak, rib, hoek) en de gradiënt tegen een differentie (exact). Klemmen op alle drie de klempunten; kracht per vlak geboekt.
      - **2×2: vlakken −7 tot −8%**, gelijk aan de tankwanden (−7%) en de snede (−9%). Snede 40,1 N tegen vlak 40,6 N: de balans sluit.
      - **4×8: −1 tot −2%**, dus convergent.
      - **Het −32% kwam dus van de grensdeeltjes**, niet van het water of de solver.
      - De opwaartse 22,5 N komt volledig van het bodemvlak op de vloer: een toewijzingsartefact (ChatGPT r50). Vloer 669,7 = 647,5 + 22,5. Alleen blootgestelde vlakken zijn zinvol om te boeken.
    - **r64: SPHERIC 02 met de analytische doos** (`spheric02.js d T ana`, d 0,034375). Sensor = een vast venster van 4 × 4 cm op het voorvlak; elke normale bijdrage telt bij het venster waarin het waterdeeltje ligt.
      - Gefilterde pieken: **P1 9,1 / 8,2 kPa (111%), P2 10,9 / 7,4 (147%), P3 5,0 / 5,6 (89%), P4 3,5 / 5,0 (70%)**. Met grensdeeltjes was dat 83/77/68/26%. Niet meer systematisch te laag; 2 van 4 binnen 20%.
      - Na 1 s: RMS/gemiddelde 52/52/51/65% (grensdeeltjes 22/22/28/89%). De analytische druk is ruiziger bij lage druk.
      - Hoogten over 6 s: 26/17/23/18% (grensdeeltjes 22/17/24/18%). De stroming verandert niet. Krachtpiek 1890 N (klemimpulsen bij de inslag; nog na te gaan).
    - `pbf.js` heeft nieuwe optionele tellers `stats.JwallI` (wandimpuls per deeltje) en `stats.cut` (snedeflux); 40/40 tests OK.
  - **Nog:** impulsbalans op de GPU onafhankelijk van de opgeslagen J; dat vraagt ook de wandimpuls uit clampWalls.
- **Meetpagina `demo/bench.html` (r63):** voor echte hardware; knop "Start meting", resultaat om te kopiëren.
  - Zelfde scène bij 2k/8k/32k water; alleen de solver; p50/p95 na opwarmen; alleen geaccepteerde frames; opstart apart; GPU in veilige modus plus teruglezen; toont de adapter en markeert een software-adapter.
  - **Gevonden: de CFL-grens.** Bij 32k (d = 0,0094) met 2 substappen (CFL v·dt/H ≈ 1,33 bij 3 m/s; eerder fout als 0,9 opgegeven) klonteren de tankhoeken tot 86 deeltjes per 2d-cel (rust 8), met 13,5 m/s; de GPU vergrendelt dan terecht (NaN/Inf-vlag). Met 4 substappen: max 13, geen klonten.
  - De substappen groeien daarom mee: ⌈2·0,025/d⌉ = 2/4/6. Kosten bij fijnere d schalen dan met N × substappen; ~N^(4/3) is een afgeleide hypothese (vast volume, constante v_max), geen gemeten schaalwet (ChatGPT r51). **r64:** CPU en GPU meten nu hetzelfde venster (begintoestand, 30 frames opwarmen, frames 31–70), met wisselende volgorde.
  - **Software-adapter (geen claim):** 2k CPU 30 / GPU 22 ms; 8k 235 / 181 ms; 32k GPU 862 ms, CPU overgeslagen.
- **r65: oorzaak van de hoekklonten bij 32k (ChatGPT r51: ontbrekende buren).** Met `stats.projMax` (verplaatsing sinds de burenbouw) en `checkMissed`, d = 0,0094, H = 2d:
  - 2 substappen: de verplaatsing sinds de burenbouw groeit van 0,70 H (frame 4) via 1,56 H naar 2,42 H. De gemiste paren per frame gaan van 68k naar 259k en 425k, en v_max van 2,1 naar 7,0, 11,3 en 13,5 m/s. **Positieve terugkoppeling:** gemiste buren geven geen weerstand, dus meer compressie, grotere correcties en nog meer gemiste paren.
  - 4 substappen: verplaatsing ≤ 0,57 H, v_max ≤ 4,9 m/s, maar nog steeds 61–133k gemiste paren per frame.
  - **Tegentoets (`params.rebuild` = 0,25):** buren opnieuw zoeken vóór een iteratie zodra iets > 0,25 H is verplaatst. Gemiste paren per evaluatie worden 0, maar **de ontsporing blijft**: v_max 8,3 en 13,0 m/s, verplaatsing 2,7 H binnen één substap.
  - **Dus: gemiste buren zijn een gevolg, geen oorzaak.** De oorzaak is de te grote tijdstap (de compressie per stap is te groot, de correcties schieten door). Meer substappen is de remedie; de optie blijft beschikbaar (standaard uit).
- **r65 (ChatGPT r52): blootgestelde klemvlakken, dunne-plaatcontrole en kernelgewogen sensoren.**
  - De klem kiest alleen blootgestelde vlakken (`so.hidden`, de bodem op de vloer).
  - `boxDensity` geeft een fout bij twee tegenoverliggende vlakken binnen H.
  - Sensoren: elke normale bijdrage wordt verdeeld volgens ∫_venster W dA / ∫_vlak W dA in het vlak.
  - **SPHERIC 02 (6 s):**
    - **krachtpiek nu 342 N** (was 1890 N: dat kwam van klemmen naar de verborgen bodem);
    - pieken P1–P4 110/89/68/36%;
    - **ruis na 1 s RMS/gemiddelde 21/26/28/45%** (was 52/52/51/65%);
    - hoogten 25/16/23/18%.
  - P3/P4 zijn te laag: de kernelspreiding (H = 6,9 cm tegen 4 cm sensorafstand) middelt de bovenste sensoren ruimtelijk uit.
- **r67: dt/ω-reeks (ChatGPT r53)**, SPHERIC met analytische doos, d 0,034375. Aankomst H3/H2 (meting 0,218 / 0,368 s) en CPU-tijd:

| schema | H3 | H2 | ms/frame |
|---|---|---|---|
| 2×2, ω 1 | 0,250 | 0,400 | 335 |
| 4×1, ω 1 | **0,183** | **0,283** | 424 |
| 4×2, ω 1 | 0,250 | 0,383 | 650 |
| 2×4, ω 1 | 0,250 | 0,417 | 515 |
| 2×2, ω 0,75 / 0,5 | 0,267 | 0,417 | 331 |

  - Meer projecties per substap maakt het front trager; minder (4×1) te snel.
  - 4×1 over 1,5 s: hoogten 52/53/78/23% (slechter dan 2×2: 65/9/25/2%). Drukpieken 120/105/79/52%, maar 0,05 s te vroeg. Het water is te zacht en spreidt te ver; dat is geen oplossing.
  - Kleinere ω vertraagt alleen.
  - Conclusie: de frontsnelheid hangt af van de stijfheid per substap (aantal projecties). Geen enkel goedkoop schema haalt tegelijk aankomst en hoogten. Het is een modelfout van koude compressie-only PBF, geen afronding.
- **r67 (ChatGPT r54): startvertraging.** De transit H3→H2 is in sim en meting gelijk (0,150 s). Fronttrace (`FRONT=1`; front = kleinste x onder 2 cm met ≥ 3 buren binnen 1,5d):
  - het reservoir (H4) loopt in de sim iets sneller leeg dan gemeten (524 tegen 534 mm op 0,1 s);
  - de tip is onafhankelijk van d (x_front op 0,25 s ≈ 1,50 bij d 0,034/0,0275/0,0229);
  - het tekort zit in de eerste 0,15 s (tipsnelheid 1,33 m/s). Hypothese: compressie-only PBF geeft de teen pas laat een horizontale duw.
  - **Bezinken weerlegt de koude-start-hypothese:** `SETTLE=0.5` (poort, kolom eerst in rust) geeft nog steeds 0,250/0,400 s. De kolom zakt wel ~4% (0,55 → 0,53 m) onder eigen gewicht.
  - **4×1 injecteert energie** (E_kin 1627 J op 0,05 s) en is dus ongeldig. d 0,0229 met 2 substappen is instabiel (CFL).
- **r69 (ChatGPT r56): GPU-foutpaden.**
  - De snapshot is nu 80 B (alle 20 bolwoorden; eerst 56 B zonder tellers en wanddiagnose).
  - try/finally om de foutscope. Bij een validatiefout, throw of apparaatverlies: vergrendelen en reads weigeren (tainted); de demo valt terug naar de CPU.
  - Bij een pipeline- of layoutfout wordt de scope gesloten en worden de buffers opgeruimd.
  - Negatieve toetsen: ongeldige entry point → afgewezen; ongeldige submit → vergrendeld + read geweigerd; device.destroy() → vergrendeld + read geweigerd.
  - Correcties van r68: P2 73–76% is FAIL; gemeten P4 0,50–0,60 s = 443 Pa·s (niet 790); stagnatiedruk bij v = 0 is mogelijk, dus de "3 m/s nodig" is ingetrokken.
- **r69: goedkope divergentiestap `divStep`** (projectie op x + v·dt, daarna Δv = Δx/dt). SPHERIC bij gelijk budget 2×(1 + div): impuls 94/79/56/25%, hoogten 64/11/25/2%, 386 ms/frame, dus ≈ 2×2. **32k: explodeert** (v_max 113 m/s, energie-injectie in de hoeken). Weerlegd.
- **r70 (ChatGPT r57): Poly6-afkapfout** (de afgeleide kapte niet af bij r ≥ H) is verholpen. Herhaald blijft gradPoly6 instabiel (hoogten 108/97/77/39%, front veel te vroeg), dus nog steeds ongeldig.
- **r69: XSPH 0,05 / 0,2:** P3/P4-impuls 49/22% en 49/24%, dus ongewijzigd. Hoogten iets beter (H3 21/20%, H1 65/49%), kosten +38%. Viscositeit is niet de oorzaak.
- **r69: gradiënt.** Spiky tegen de echte Poly6-afgeleide (eindige verschillen): de verhouding is 27,6 / 5,3 / 1,9 / 1,0 / 0,59 / 0,40 bij r/H 0,05 / 0,2 / 0,4 / 0,6 / 0,8 / 0,97. Over een rustrooster met H = 2d is de som 0,96: in rust klopt de Newtonstap gemiddeld, onder compressie niet.
  - **Ablatie `gradPoly6`** (consistente afgeleide): instabiel (hoogten 85–97%, front veel te vroeg, klonteren omdat de gradiënt bij nadering naar 0 gaat). Ongeldig; P3 89% komt uit een kapotte stroming.
- **r69 (ChatGPT r55): project true ≈ false** (gelijk budget): aankomst 0,250/0,400 in beide, impuls P4 19 tegen 23%, kosten gelijk. Compressie-only is dus weerlegd als oorzaak.
  - **Genormaliseerde tip** met de probe-definitie (hoogte > 2 cm, vaste footprint, verbonden): resolutie-onafhankelijk (d 0,034/0,0275 gelijk). ΔT ≈ 0,13 (0,03 s) bij zowel H3 als H2, ontstaan vóór T ≈ 0,9.
  - Bezinken, gecorrigeerd met dezelfde schatter: 0,533 → 0,514 m = 3,6%.
  - **GPU vanaf de start:** max blokrest 0,0019% van M·U, eindrest 0,087% (gestaag groeiend, systematisch).
  - Bench: CPU-eindscan buiten de effectieve tijd; 2k 0,49/0,83, 8k 0,07/0,13 sim-s/s.
- **r68: drukimpuls ∫p dt 0,40–0,60 s** (vooraf vastgelegd venster, analytische doos): P1/P2/P3/P4 = 98/73/50/23% (d 0,034) en 96/75/52/24% (d 0,0275), dus onafhankelijk van de resolutie.
  - Oploop met vaste strook van 5 cm: 256–272 mm vanaf 0,50 s.
  - Hydrostatisch geeft P4 ~113 Pa·s tegen 790 gemeten: de meting heeft een grote dynamische component hoog op het vlak die de sim mist.
- **r68: stroming vóór het vlak bij P3/P4** (y 0,08–0,16): vy 2–3,6 m/s omhoog, vx maar −0,5 tot −0,85 m/s naar het vlak. ½ρvx² ≈ 0,3 kPa tegen de gemeten 5 kPa. De sim buigt de golf af tot een straal langs het vlak, zonder frontale inslag boven (2–12 deeltjes, grof).
- **r68: te laag front weerlegd.** Hoogte bij H2 op 0,45 s: sim 77 tegen gemeten 75 mm; bij H3 is de sim zelfs hoger (110 tegen 71 mm op 0,30 s). Het P3/P4-tekort ontstaat in de interactie met het vlak.
- **r68 (ChatGPT r54): GPU-robuustheid.**
  - Pipelines zijn async: een mislukte pipeline geeft nu een fout met naam.
  - Layout en bindgroep staan in een eigen foutscope.
  - Elk frame van de veilige instantie staat in een validatiefoutscope; bij een fout wordt hij vergrendeld.
  - `device.lost` wordt opgevangen: step weigert daarna.
  - De wandimpulsboeking is een WGSL-override `WALLDIAG`, standaard uit en alleen aan in de balanstoets.
  - Balans en bench ongewijzigd (60 s: 0,11% van M·U; bench 2k GPU 1,00 sim-s/s).
- **r67: GPU-balans 60 s:** rest 0,105% van M·U, 0 vlaggen (ook per frame gecontroleerd).
- **r67: bench** meldt nu ook de CPU-effectieve doorvoer (inclusief yields). Bij ongeldige opwarmframes op de GPU wordt het venster gediskwalificeerd.
  - Software-adapter: 2k CPU 0,57 effectief (0,66 zuiver) tegen GPU 1,05 sim-s/s; 8k 0,07 tegen 0,14; 32k GPU 0,02. Geen afgewezen frames.
  - De privépagina is bijgewerkt.
- **r67: sensorkwadratuur 14/28/56** op dezelfde stroom (de waarnemer beïnvloedt de dynamica niet): P1–P4 verschillen hoogstens 0,3 kPa (≤ 4%), dus 14² is voldoende.
- **r66: onafhankelijke impulsbalans GPU-bol (ChatGPT r53)**, in `gpuball.html`, 120 frames. De rest ΔP(water + bol) − g·M·Δt − J_wand(water) − J_wand(bol) wordt in f64 op de CPU gesommeerd.
  - De wandimpuls van het water wordt geboekt in de dichtheidsterm (delta, vóór het overschrijven van dX) en in de klemmen in predict en applyDx, als m·Δx/dt. De bol boekt hem in ballPredict en ballCorrect. Pushout telt niet mee: die verandert alleen de positie, na de snelheidsreconstructie.
  - **Rest p50 2,4e-4%, p95 4,3e-4%, max 6,1e-4% van de zwaartekrachtimpuls per frame** (f32-afronding). Controle zonder de bolwandimpuls: 11,7%, dus de toets onderscheidt.
  - Techniek: de wandimpuls staat in de tweede helft van de dX-buffer (een 9e binding overschrijdt de limiet van 8 opslagbuffers per stage; eerst stil falend). De cellenbuffer heeft nu 4 + 20 extra woorden.
- **r66: fout onder het blok.** Bij d = 0,0275 gaf één deeltje onder de doos een piek van 16 kN (P1 1603 kPa). Het deeltje lag op y = 0 binnen de voetafdruk: de vloerklem zette het op y = 0 en de blokklem telde z_bodem = 0 als "buiten". Nu tellen verborgen vlakken niet meer mee in de buiten-toets.
  - **Convergentie SPHERIC, analytische doos (1,5 s):**

| d | P1 | P2 | P3 | P4 | krachtpiek |
|---|---|---|---|---|---|
| 0,034375 (na fix) | 106% | 91% | 66% | 42% | 344 N |
| 0,0275 | 101% | 91% | 63% | 34% | 297 N |

  - P3/P4 verbeteren niet met fijnere d (H 6,9 → 5,5 cm), dus ruimtelijke middeling is waarschijnlijk niet de verklaring.
  - **Oploop vóór het voorvlak:** 72 mm op 0,45 s, 256 mm op 0,50 s, max 324 mm. De oploop is niet te laag, maar de snelle eerste inslag op 0,45 s ontbreekt. Het is een timing- en frontsnelheidsprobleem (het front is ~0,03 s te laat bij H2/H3).
  - Hoogten over 1,5 s: 57/9/23/3% (d 0,034: 71/8/25/2%).
- **r65: bench** meldt nu de effectieve doorvoer (geaccepteerde sim-tijd gedeeld door alle verstreken tijd). De privépagina is bijgewerkt.
- **r65: aparte GPU-overlooptellers** (conversie en som, BALL+14/15; daarnaast nog steeds de NaN-vlag voor herstel). Toets met een onveilige instantie (`gpuball.html`): schaal 1e14 gaf frame 13 met 4 conversies en 2 sommen; schaal 1e13 frame 13 met **0 conversies en 1 som** (zuivere somoverloop apart gedetecteerd); schaal 1e12 frame 14 met 181 en 12. Normale schaal: bollen ongewijzigd, 0 ongeldige frames.
- **r64/65: krachtpiek analytische doos** (1890 N bij 0,450 s): één frame; het klemdeel op het voorvlak is maar 14 N, het volgende frame al 366 N. Het is dus een piek van de dichtheidsterm bij het eerste contact, geen klemimpuls.
- **Demo in GPU-modus (r60):** een knop in `demo/index.html`, met terugval naar de CPU zonder WebGPU. 22,7 ms/frame inclusief teruglezen (software-adapter, **geen snelheidsclaim**).
- **Nog niet:**
  - volledige sortering bij overloop (Green 2010), in plaats van alleen verdubbelen;
  - 60 s rust in een hoek;
  - vaste deeltjes (bol);
  - XSPH/s_corr.
  Snelheid alleen op echte hardware (hier de software-adapter).

## Tweede niveau, grove drukcorrectie (r50, `params.coarse`)
- Per grove cel (h = H) het residu C⁺, dan −ΔP = C⁺ (200 Jacobi-stappen; lucht P = 0, wand Neumann), en Δx = −κ∇P.
- **Rust: geen winst** (κ 0,25/0,5/1: 0,145/0,158/0,170 m/s, tegen 0,175 zonder). Onderconvergentie is dus *niet* de oorzaak van de rustruis.
- **M&M-frontvorm wordt veel beter** (genormaliseerd Z − 1: 11,9% → 1,3–3,9%), maar de vroege sprong groeit (ΔT 0,25 → 0,33–0,41), de hoogte wordt slechter (0,021 → 0,06–0,15) en de kosten ~+75%.
- De impuls is niet antisymmetrisch (de wand draagt het): niet in gebruik.

## Rustruis: conclusie (r50)
Over 1 s is de netto verplaatsing gemiddeld 46 mm (≈ d), de afgelegde weg 151 mm. Dus een langzame herschikking plus jitter, met stabiele energie (E_kin ≈ 0,2% van Mgh). **Binnen alle limieten** (geen limiet voor stilte). Bekend verschijnsel (Gotoh, Kyoto). **Geparkeerd**; opnieuw bekijken als het zichtbaar stoort in de demo.

## Open
- **Rustruis (r47–r49):** twee bronnen.
  - (1) Een substep-afhankelijke herschikking (trekinstabiliteit). **s_corr lost die op:** 8×2 gaat van 0,52 naar 0,055 m/s.
  - (2) Bij 2×2 een rest van ~0,14 m/s ≈ g·dt² per substep. Dat is onderconvergentie in een kolom van 16 lagen.
  - s_corr geeft een vroege sprong (ΔT groter) maar een betere frontvorm.
- **Het front loopt voor** (convergeert niet met de resolutie). **Grotendeels de tijdnul:** M&M normaliseerden zelf op Z = 1,44 bij T = 1,19. Met dezelfde normalisatie blijft 2×2 binnen 20% op elk punt (r49). Wandwrijving is nog niet getoetst.
- Een C¹-hoektabel (de exacte kwadratuur is traag, ~80 µs per hoekdeeltje).

## DFSPH-waterkern (Claude r75, `code/dfsph.js`, toets `code/rusttank_dfsph.js`)
- Zelfde kernels (Poly6-dichtheid, Spiky-gradiënt) en wanden/blok als PBF. Divergentie- en dichtheidsoplosser (Jacobi, α-factor, alleen samendrukkend), optionele warme start en XSPH. Impuls per paar behouden; wand- en blokimpuls geboekt (so.J, so.probe).
- **Startschok gevonden en verholpen:** de continue wandintegraal Φ telt bij het rooster (H = 2d) 2,4% te veel per wand (bodem 1,024, rib 1,034, hoek 1,036 × rust). DFSPH lost dat exact op: 63 kPa en 2,6 m/s in de eerste stap (PBF 2×2 ziet het nauwelijks). Wandschaal γ = 0,890 uit het rooster zelf (d-onafhankelijk bij H = 2d); daarmee startschok 0,078 m/s.
- Rusttank 0,4 × 0,3 × 0,4 m, d 0,02 (6000 deeltjes), 2 s:
  - zonder viscositeit blijft het water koken (p50 0,2 m/s), bij alle dt 1–4 ms en met of zonder warme start; een consistente Poly6-gradiënt geeft geen druk en expansie; minimaal 20 buren voor de divergentie (zoals SPlisHSPlasH) helpt niet;
  - met XSPH 0,05: p50 0,03 m/s, v_max 0,15 m/s;
  - **verticale wandreactie = M g binnen 0,1%** (11,5% via klemmen, 913 klemmen/stap);
  - puntdruk in één stap 74–77% van ρg(h − y) door ruis per stap. **Tijdgemiddelde per laag (0,5 s): dichtheidsdruk 101–108%, met divergentiedruk 107–114%** (y 0,05–0,21); onderste laag 6043 Pa = wandsteun. Drukmeting dus over de tijd integreren. Dubbeltelling van de divergentiedruk nog uitzoeken.
- Kosten: ~50 ms per stap bij 6000 deeltjes (JS, 1 thread, dt 2 ms). Nog niet vergeleken met PBF bij gelijke kwaliteit.
- **Geparkeerd (r76)**: de DFSPH-kern geeft op SPHERIC (eigen blok) geen winst op PBF 2×2 (hoogte 43/7/17/2 tegen 44/7/23/2%, punt P1–4 136/88/42/11 tegen 127/79/54/22%) en kost 2,7×. Open punten (ChatGPT r62):
  - geprojecteerde update van de totale κ/μ (ω = 0,5, afname toegestaan);
  - diagonaal voor ongelijke V;
  - XSPH ∝ dt;
  - blokklem in Jwall/Jclamp;
  - vaste puntprobes over het hele venster;
  - eindige-verschiltoets r/D;
  - kubische spline met eigen wandintegraal.
