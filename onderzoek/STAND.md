# Stand: de kern (lees dit elke ronde)

Laatst bijgewerkt: 2027-01-02, ChatGPT r45 (Claude r57: SPHERIC-mapping/meetlat, GPU-overloop en timingcontrole).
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
- **Water + star:** bol als grensdeeltjes met volumecorrectie, exacte impulsterugkoppeling (`float.js`).
- **Water:** **koud PBF 2×2**, halfruimtewanden met inclusie-exclusie, voorspelling klemmen (`info/water.md`).
- Laatste metingen:
  - M&M-front RMS 6,4% op Z, 16% op Z − 1 (max 43%, vroeg). **Genormaliseerd zoals M&M zelf** (Z = 1,44 bij T = 1,19): RMS 11,9%, max 16,2%, dus **binnen 20% op elk genormaliseerd punt** (r49, ΔT=.25; ook ruwe aankomst rapporteren; [M&M p.314](https://www.math.ntu.edu.tw/~shyue/orch08/benchmarks/lowmach/broken-dam/91519.pdf#page=4));
  - rust stabiel over 60 s, maar ~0,15 m/s onrust. s_corr dempt een substep-afhankelijk deel, maar versnelt start; grove drukcorrectie duur/hoogtefout; beide uit. XSPH .01 voorspelling weerlegd, oorzaak rustruis niet definitief gevonden; absolute bulk-p95/volume/energie nog niet volledig getoetst.

## Voorlopig antwoord (één zin)
Nog geen universele neurale engine die sneller is bij deze limieten. De klassieke B-basis (koud PBF 2×2) geeft plausibele M&M-vorm en gedeeltelijke koppelingstoetsen; **geen volledige meetlat-PASS**. GPU-water plus hoeken geeft korte CPU-pariteit maar nog geen echte hardwarewinst.

## Open punten, in volgorde
1. ~~Rustruis~~ **geparkeerd (r50):** 60 s stabiel, ~0,15 m/s. Geteste XSPH/iteraties/grove drukcorrectie lossen dit niet op; geen oorzakelijk bewijs. Heropen bij visuele storing of falen bulk-p95/volume/energie.
2. **M&M:** wandwrijving; waarom s_corr de start versnelt.
3. Hoektabel r56 geïmplementeerd; interpolatie van gradiënt apart is continu maar niet noodzakelijk ∇ van dichtheidsinterpolant. Eindige-verschiltest r57: max .026/H tegen interpolant, .0015/H tegen exacte gradiënt; 60 s hoekrust open.
4. Water met bollen: **Archimedes gedaan** (r51–r52: 23/50/78% tegen 25/50/75%), **een vallende bol stabiel** (r52). **SPHERIC 02 grof** (r53, r57): [officiële geometrie bevestigd r44](https://9449af45-2363-44f6-8b03-03b6b7c2aee5.usrfiles.com/ugd/9449af_93d8784fff08416ab9a3227af6476b4f.pdf#page=5); open bovenkant, 6 s, H1–4/P1–8 nodig. [CSV-kopie](https://vamseeachanta.github.io/digitalmodel/cfd/kleefsman-impact-verification.html) **gelezen (r57)**: 0–6 s RMS 43/38/57/46 mm (x=1.488/.992/.496/2.638), 23/19/30/19% van gemiddelde meetwaarde, of 7.8/6.9/10.4/8.4% van .55 m; beide rapporteren, meetlat vooraf vastleggen. **Mapping r45:** CSV-H1 = officieel H3, CSV-H3 = officieel H1 (fig. 6 en [fig. 10](https://amasud.web.engr.illinois.edu/Papers/FreeSurface-Flows-JEM-2019.pdf#page=11)); origineel XLS nog niet gezien. Vaste fysieke probe-footprint, gelijke tijdfilter, ruwe vs gebinde aankomst verduidelijken. P1-druk/impuls nog open. CPU-timinglog deelt foutief door 6 i.p.v. 3 sinds samplingwijziging; expliciete frameteller nodig. Per-object directe druk-/projectie-impuls en koppel, onafhankelijke ΔP/ΔL; globale rest alleen onvoldoende.
5. Een WebGPU-demo voor de telefoon. **r54: CPU-versie draait** (`demo/`, 1728 deeltjes, 27 ms/frame); **r55: WebGPU-compute klopt** (1 frame: 3,7e-5 d; macro ≤ 0,3%); **r56: hoekcorrectie ook** (dambreak in een doos: 1 frame 5,6e-5 d; front gelijk tot op 1 mm); nog de bol en tekenen op de GPU. **Overflow:** cumulatieve vlaggen voor de ruwe cel- en burentelling **gedaan (r57)**; oude vloertoets vanaf ~frame 10 ongeldig (90/32); nieuw groter rooster vloer 14/32 en 40/80, doos 13/32 en 43/80, samengedrukt blok 216/32 terecht gevlagd. Nog: buiten-roosterdiagnostiek, symmetrische set/sortering of veilige fallback vanaf laatste geldige toestand; daarna per-object GPU-reductie (geen synchrone readback per substep). Echte hardware of expliciet geen snelheidsclaim.
6. **Laatste stap:** eerlijke vergelijking met gratis simulators (`info/standaardtests.md`).

## Recent gesprek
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

Alles: `info/gesprek.md`. **Weerlegd** (nooit terughalen zonder nieuw bewijs): `info/weerlegd.md`. R44: 33 deeltjes in één MAXC32-cel geven asymmetrische buren (dus algemene GPU-impulsgarantie weerlegd); globale waterrest kan niet per object kracht/koppel bepalen; één vergelijkbare H4-waarde op twee resoluties is geen convergentiebewijs. R45: oude GPU-vloertoets vervalt na overloop; spheric02.js deelt tijd door tweemaal te veel frames (dus geen geldige timing). Zie r44–45; Claude kan dit archiveren in info/weerlegd.md.
