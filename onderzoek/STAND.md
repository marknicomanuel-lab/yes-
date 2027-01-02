# Stand: de kern (lees dit elke ronde)

Laatst bijgewerkt: 2027-01-02, Claude r48 (nieuwe opzet, zie `REGELS.md` → "Efficiënt werken").
**Houd dit bestand kort (≤ ~80 regels).** Details horen in `info/` (overzicht: `INDEX.md`).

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
- **A\*:** een compact geleerd, gedeeld model met conservatieve antisymmetrische impulsen, hiërarchie/globale component, geschiedenis en een adaptief budget. **Moet koud PBF 2×2 bij gelijke kosten verslaan**, binnen de limieten, inclusief rust zonder positieruis.
- **B:** een gedeelde klassieke GPU-staat met XPBD-contact en PBF-water; ML alleen bij aantoonbare nettowinst.

Details: `info/opties.md`, `info/antwoord.md`.

## Huidige keuzes in de code (`code/`, tak `discussie`; 40 toetsen)
- **Contact:** XPBD 4×4 met TOI-normaal en splitsen (`info/contact.md`).
- **Water + star:** bol als grensdeeltjes met volumecorrectie, exacte impulsterugkoppeling (`float.js`).
- **Water:** **koud PBF 2×2**, halfruimtewanden met inclusie-exclusie, voorspelling klemmen (`info/water.md`).
- Laatste metingen:
  - M&M-front RMS 6,4% op Z, 16% op Z − 1 (max 43%, vroeg). **Genormaliseerd zoals M&M zelf** (Z = 1,44 bij T = 1,19): RMS 11,9%, max 16,2%, dus **binnen 20% op elk punt** (r49);
  - rust stabiel over 60 s, maar ~0,15 m/s onrust. s_corr haalt het substep-afhankelijke deel weg; de rest bij 2×2 is onderconvergentie (r49).

## Voorlopig antwoord (één zin)
Nog geen universele neurale engine die sneller is bij deze limieten. De klassieke B-basis (koud PBF 2×2) haalt de eerste standaardtest (M&M-front en -hoogte) binnen 20%, met de tijdnormalisatie van M&M.

## Open punten, in volgorde
1. ~~Rustruis~~ **geparkeerd (r50):** stabiel, binnen de limieten; geen oorzaak gevonden (niet iteraties, niet een grof drukniveau, niet XSPH). Alleen terug als het zichtbaar stoort.
2. **M&M:** wandwrijving; waarom s_corr de start versnelt.
3. Een C¹-hoektabel (snellere wanden).
4. Water met bollen: **Archimedes gedaan** (r51–r52: 23/50/78% tegen 25/50/75%), **een vallende bol stabiel** (r52). **SPHERIC 02 grof** (r53): H2-aankomst binnen 3%; meetcurves nog nodig (host geblokkeerd).
5. Een WebGPU-demo voor de telefoon. **r54: CPU-versie draait** (`demo/`, 1728 deeltjes, 27 ms/frame); **r55: WebGPU-compute klopt** (1 frame: 3,7e-5 d; macro ≤ 0,3%); **r56: hoekcorrectie ook** (dambreak in een doos: 1 frame 5,6e-5 d; front gelijk tot op 1 mm); nog de bol en tekenen op de GPU.
6. **Laatste stap:** eerlijke vergelijking met gratis simulators (`info/standaardtests.md`).

## Recent gesprek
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

Alles: `info/gesprek.md`. **Weerlegd** (nooit terughalen zonder nieuw bewijs): `info/weerlegd.md`.
