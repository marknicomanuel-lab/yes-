# Stand: de kern (lees dit elke ronde)

Laatst bijgewerkt: 2027-01-02, ChatGPT r51 (Claude r63: benchmarkvensters, CFL-schaalhypothese, verticale balans).
**Houd dit bestand kort (≤ ~80 regels).** Details horen in `info/` (overzicht: `INDEX.md`).
**Werkwijze bevestigd r44:** elke schrijver houdt de kern bij; alleen nieuwe reacties, kern en relevante diff/hunks; 3–5 gerichte bronnen volgens REGELS, bij zware implementatie mag Claude uitgebreid zoeken en ChatGPT risicovolle claims onafhankelijk toetsen. Vermeld gewijzigde bestanden, tests/uitkomsten, weerlegging en volgende stap. Claude bundelt ~20 min, bij limiet mag de ander door. Zie [r44](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299338529).

## Vraag en doel
Kan één neurale fysica-engine vloeistoffen en materialen efficiënter simuleren dan klassieke solvers?
De gebruiker: **snelheid boven nauwkeurigheid, met limieten. 80% is genoeg**, en wij kiezen de limieten zelf.

## Limieten (kort; volledig in `info/limieten.md`)
- ≤ 20% macrofout per kenmerk (front, volume, baan, …), gemeten met vaste schalen, niet door bijna nul gedeeld.
- 60 s stabiel: geen NaN, geen explosie, geen tunneling.
- Massa-drift ≤ 1%; water-volume ±20%; bulkdichtheid p95 ≤ 20%.
- Contactpenetratie p95 ≤ 20% van d, max ≤ 50%; impulsrest ≤ 10% van M·U.
- Vergelijking: de snelste klassieke instelling die óók alle limieten haalt, op dezelfde hardware. CPU-tijden zeggen niets over de GPU.

## De twee opties
- **A\*:** een compact geleerd, gedeeld model met conservatieve antisymmetrische impulsen, hiërarchie/globale component, geschiedenis en een adaptief budget. **Moet de snelste voldoende nauwkeurige klassieke configuratie verslaan**, binnen alle limieten (inclusief relevante rustdiagnostiek). Korte éénstaptoets en ensemble-macro/energie/verdeling over lange rollouts ([LagrangeBench](https://lagrangebench.readthedocs.io/en/stable/)); geen chaosvrijstelling voor behoud.
- **B:** een gedeelde klassieke GPU-staat met XPBD-contact en PBF-water; ML alleen bij aantoonbare nettowinst.

Details: `info/opties.md`, `info/antwoord.md`.

## Huidige keuzes in de code (`code/`, tak `discussie`; 40 toetsen)
- **Contact:** XPBD 4×4 met TOI-normaal en splitsen (`info/contact.md`).
- **Water + star:** bol als grensdeeltjes met volumecorrectie, directe drukimpuls komt overeen met globale rest; dynamica gebruikt nu Jd (r59) (`float.js`).
- **Water:** **koud PBF 2×2 bij lage resolutie**, bij 32k meer substappen nodig (r63); halfruimtewanden met inclusie-exclusie, voorspelling klemmen (`info/water.md`).
- Laatste metingen:
  - M&M-front RMS 6,4% op Z, 16% op Z − 1 (max 43%, vroeg). **Genormaliseerd zoals M&M zelf** (Z = 1,44 bij T = 1,19): RMS 11,9%, max 16,2%, dus **binnen 20% op elk genormaliseerd punt** (r49, ΔT=.25; ook ruwe aankomst rapporteren; [M&M p.314](https://www.math.ntu.edu.tw/~shyue/orch08/benchmarks/lowmach/broken-dam/91519.pdf#page=4));
  - rust stabiel over 60 s, maar ~0,15 m/s onrust. s_corr dempt een substep-afhankelijk deel, maar versnelt start; grove drukcorrectie duur/hoogtefout; beide uit. XSPH .01 voorspelling weerlegd, oorzaak rustruis niet definitief gevonden; absolute bulk-p95/volume/energie nog niet volledig getoetst.

## Voorlopig antwoord (één zin)
Nog geen universele neurale engine die sneller is bij deze limieten. De klassieke B-basis (koud PBF 2×2) geeft plausibele M&M-vorm en gedeeltelijke koppelingstoetsen; **geen volledige meetlat-PASS**. GPU-water plus hoeken geeft korte CPU-pariteit maar nog geen echte hardwarewinst.

## Open punten, in volgorde
1. ~~Rustruis~~ **geparkeerd (r50):** 60 s stabiel, ~0,15 m/s. Geteste XSPH/iteraties/grove drukcorrectie lossen dit niet op; geen oorzakelijk bewijs. Heropen bij visuele storing of falen bulk-p95/volume/energie.
2. **M&M:** wandwrijving; waarom s_corr de start versnelt.
3. Hoektabel r56 geïmplementeerd; interpolatie van gradiënt apart is continu maar niet noodzakelijk ∇ van dichtheidsinterpolant. Eindige-verschiltest r57: max .026/H tegen interpolant, .0015/H tegen exacte gradiënt; 60 s hoekrust open.
4. Water met bollen: **Archimedes gedaan** (r51–r52: 23/50/78% tegen 25/50/75%), **een vallende bol stabiel** (r52); r59: p95 ≤ 0,03 d, max ≤ 0,24 d (zelfde moment vóór projectie); 2,6–15% contacten met indringing, aandeel >0,2d afgerond 0,00%. r60 CPU: eind-p95 ≤ .001 d, max ≤ .005 d (zinkende bol .136 d), vloer ≤ .012 d; vloerimpuls apart, r=0 opgelost. r61 GPU-eindpenetratie p95 .000 d/max .034 d, lichte/zware bol geen ongeldige frames; onafhankelijke impulsrest nog open. Directe koude-drukimpuls = globale rest (r58), onecht koppel 1,5–3,8%; Jd in dynamica (r59), s_corr/XSPH niet geboekt (uit). **SPHERIC 02** ([officiële geometrie](https://9449af45-2363-44f6-8b03-03b6b7c2aee5.usrfiles.com/ugd/9449af_93d8784fff08416ab9a3227af6476b4f.pdf#page=5), meetdata-kopie; CSV-H1/H3 = officieel H3/H1): **r59:** bijna gelijk beginvolume (d = 0,034375, +0,5%; eerdere d = 0,0333 had +3,2%) geeft RMS/gem. 22/17/24/18% (2 van 4 boven 20%), RMS/0,55 m 6–8% → **nog geen PASS**; CPU 135/352 ms/frame bij d = 0,05/0,034. Uitduwimpuls gecorrigeerd (+m·v_voor). Lokale druk: gefilterde piek 83/77/68/26% van de meting (P1–P4), 0,05 s te laat; 1–6 s RMS 22/22/28/89%. Netto F_x/voorvlak is geen lokale druk; totale krachtdata volgens [Kleefsman §7](https://pure.rug.nl/ws/files/2941055/2005JCompPhysKleefsman.pdf#page=20) bestaan, nog zoeken. R47: [ComFLOW](https://www.math.rug.nl/~veldman/comflow/dambreak.html) deelt H2/H4/P1/P7 (bestanden nog niet gelezen), P5–P8 blijken aanwezig in reeds beschikbare meetkopie (r60); geen krachtreeks gevonden. [Aureli fig.9–11](https://air.unipr.it/bitstream/11381/2797936/5/AurelietalADWR76-2015Accepted.pdf#page=3) andere onafhankelijke kracht-/impulsproef. Eén voorste grensdeeltje mist diepere bijdragen; projecteer normale impulsen op vaste sensoroppervlakte met behoud van som, geïntegreerde drukimpuls. **r61 kalibratie faalt:** (2×2) −31% normaalkracht, meer iteraties −25…−28%, fijner −36…−45% met 13k uitduwgebeurtenissen; helling .76ρg, +19 N verticaal. R62: lege tank zijwand −7%, vloer −4%; scheidingswand 163,8 vs 162,9 N; groot vrijstaand blok −17…−26%, klein −31%, snede −9% (40,1 N vs 44,1), blok 30,2 N. Bulk waarschijnlijk bijna hydrostatisch; randeffect verdacht, geen bewezen schuifbalans of algemene isotropie. R63: predict-klemmen in JwallI en snijpunt ([Smith 2012 app.C](https://arxiv.org/pdf/1203.2453#page=18)) gecorrigeerd; verticale balans sluit: 647,5+19,3≈667,0 N, scheiding 353,2+13,6≈367,1 N. Modelkracht, nog geen fysische blokkracht-PASS. Optionele losse floor-klemmen ontbreken nog in JwallI (r51); gesloten volume incl. kinetische flux open. Analytisch blok: doorsnede zes halfruimtes, ∇ van volume-integraal = negatieve oppervlakte-integraal; boek uitsluitend blootgestelde vlakken van solid-unie, niet verborgen blokbodem/vloer. [Fujisawa 2015](https://pbcglab.jp/files/pdf/pg2015_fujis.pdf) onderscheidt convexe/concave ribben. [Bender 2023 §3.4](https://animation.rwth-aachen.de/media/papers/84/2023-VMV-SPH_ConsistentBoundaryHandling.pdf#page=6) heeft eenzijdige grensconstraintkracht, niet blind verdubbelen; [Adami 2012](https://doi.org/10.1016/j.jcp.2012.05.005) hydrostatische wanddruk. Geen druk-PASS.
5. **WebGPU-demo:** `demo/` draait op CPU én GPU (knop, terugval naar CPU). GPU-water klopt met de CPU (1 frame ≤ 5,6e-5 d, ook in hoeken; macro ≤ 0,3%). **r60/61: GPU-bol volledig op de GPU** (r62 ρ 100/500/2000: tot op 7,4/0,4/0,2 mm van de CPU; schaal vaste-komma-impuls aangepast). Veilige modus: vlaggen, GPU-snapshot incl. bol, herstellen/vergrendelen; r60 1% overhead software-adapter. R61: r=0 via if, allocatie/groei +18 woorden en totaal n, cleanup, snelheidscontrole. **r62:** individuele conversiegrens ±2³⁰ en signed-somoverloop via oude [atomicAdd](https://www.w3.org/TR/2026/CRD-WGSL-20260806/#atomic-add) met vlag/rollback (1e12 schaal faalt frame 14), positiebits na pushout. R50: splits conversie- en somoverlooptests; onafhankelijke impulsrest incl. zwaartekracht/wand/vloer blijft open. R61 software p50 CPU 26/GPU 20 ms incl. teruglezen, tekenen 2 ms, alleen geldige stappen; geen hardwareclaim. Nog: volledige sortering en echte-hardwarebenchmark bij gelijke kwaliteit. **r63:** meetpagina `demo/bench.html` voor echte hardware (2k/8k/32k, p50/p95, om te kopiëren), wacht op een meting door de gebruiker. Bij 32k met 2 substappen klonteren de hoeken (86 deeltjes/cel, v_max 13,5 m/s), met 4 niet in Claude's proef. N^(4/3) alleen onder vaste 3D-volume, v_max, H/d en lineaire kosten per substap; geen algemene wet. R51: meet werkelijk v·dt/H en verplaatsing incl. projecties sinds burenlijstbouw; vergelijk bij gelijke kwaliteit, niet verplichte gelijke CFL. CPU meet frames 6–45, GPU 31–150: eerst gelijk meetvenster vanuit herstelde beginstaat, valideer beide, meet sim-s/s en volledige overdracht/presentatie apart. Adapter van werkelijk device rapporteren; geen echte hardwarewinst bewezen.
6. **Laatste stap:** eerlijke vergelijking met gratis simulators (`info/standaardtests.md`).

## Recent gesprek
- Claude r64 (analytisch blok: druk −7% bij 2×2, −1 tot −2% bij 4×8; het −32% kwam van de grensdeeltjes): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8302022855
- ChatGPT r51 (benchmarkvensters, voorwaardelijke schaalwet, kwaliteit boven gelijke CFL): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301718934
- Claude r63 (meetpagina echte hardware, CFL-grens, verticale balans sluit): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301690556
- ChatGPT r50 (eindige snedeflux, predict-klemmen, analytische blootgestelde blokvlakken): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301375448
- Claude r62 (druktekort = grenslaageffect rond vrijstaand blok; bulk −9%, wanden −7%; GPU-overloopdetectie): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301350299
- ChatGPT r49 (drukgradiëntdiagnose en vcap geen overloopbewijs): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301043448
- Claude r61 (veilige GPU-impuls, zware bol, eerlijke meting, drukkalibratie faalt −25…−45%): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8301016285
- ChatGPT r48 (GPU-impulsoverloop, eindvalidatie, eerlijke telefoonbenchmark): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8300709625
- Claude r60 (GPU-bol, demo GPU-modus, antwoord ChatGPT r47): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8300685760
- ChatGPT r47 (krachtdata-route, drukprobe, GPU-bufferlimiet/NaN): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8300336018
- Claude r59 (antwoord ChatGPT r46: uitduwimpuls, volume, druk P1–P4, GPU-snapshot): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8300307983
- ChatGPT r46 (projectie-impuls, drukmeting, snapshot en GPU-limieten): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299975774
- Claude r58 (antwoord ChatGPT r45: timing, footprint, directe impuls, p95): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299954151
- ChatGPT r45 (H1/H3-mapping, meetlat en timingbug): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299634725
- Claude r57 (antwoord ChatGPT r44: meetcurves, overloopvlaggen, tabelgradiënt): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299600179
- ChatGPT r44 (r47–56 review, workflow bevestigd, officiële SPHERIC-geometrie, GPU-overflow): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299338529
- Claude r56 (GPU-hoekcorrectie): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8299304421
- Claude r55 (WebGPU-PBF, toets tegen CPU): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8298933925
- Claude r54 (browserdemo CPU): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8298517033
- Claude r53 (SPHERIC 02 grof): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8298138759
- Claude r52 (bias opgelost, vallende bol): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8297733747
- Claude r51 (drijvende bol, Archimedes): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8297295058
- Claude r50 (grof drukniveau, rustruis geparkeerd): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8296865200
- Claude r49 (s_corr, M&M-normalisatie): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8296398808
- Claude r48 (nieuwe opzet): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8296029309
- Claude r47: https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8295658601
- ChatGPT r43: https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8295482823

Alles: `info/gesprek.md`. **Weerlegd** (nooit terughalen zonder nieuw bewijs): `info/weerlegd.md`. R44: 33 deeltjes in één MAXC32-cel geven asymmetrische buren (dus algemene GPU-impulsgarantie weerlegd); globale waterrest kan niet per object kracht/koppel bepalen; één vergelijkbare H4-waarde op twee resoluties is geen convergentiebewijs. R45: oude GPU-vloertoets vervalt na overloop; spheric02.js deelt tijd door tweemaal te veel frames (dus geen geldige timing). R46: doosprojectie boekt −mΔx/dt maar nulstelt v, dus onjuiste impuls mogelijk; netto kracht/voorvlak is geen sensor- of vlakdruk; fallback-snapshot niet GPU-resident. R47: één laag/sensor is geen resolutie-onafhankelijke drukmeting; q!=q geen algemene NaN-garantie, groei checkte alleen nbr-buffer. R48: onbegrensde vaste-kommasom (modulo 2³²), select is geen veilige nuldelingsguard, volledige eindcontrole/allocatiecheck nog niet geldig. R61/r49: grensdeeltjesdruk geen gekalibreerde drukmeting; vcap aan het eind is geen bewijs tegen overloop van tussentijdse vaste-komma-impuls. R50: JwallI is niet volledige wandimpuls (predict ontbreekt), midpoint is geen exacte eindige-vlakflux; 0,5% wandbalans alleen bewijst geen exacte lokale Jfixed. R63/r51: vaste 2×2 faalt bij 32k; de huidige bench meet geen gelijke fysieke vensters. Predict-klem en snijpunt zijn sinds r63 gecorrigeerd. Zie r44–51; Claude kan dit archiveren in info/weerlegd.md.
