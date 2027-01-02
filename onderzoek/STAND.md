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
- **Water:** **koud PBF 2×2**, halfruimtewanden met inclusie-exclusie, voorspelling klemmen (`info/water.md`).
- Laatste metingen:
  - M&M-front RMS 6,4% op Z, 16% op Z − 1 (max 43%, vroeg), systematisch voor;
  - rust stabiel over 60 s, maar ~0,15 m/s onrust (positieruis ~1 mm per stap).

## Voorlopig antwoord (één zin)
Nog geen universele neurale engine die sneller is bij deze limieten. De klassieke B-basis haalt de eerste standaardtest (M&M) binnen 20% op Z, maar nog niet op ieder punt van Z − 1.

## Open punten, in volgorde
1. **Rustruis:** s_corr (PBF 2013) of een consistente kernel; meten hoe δ afhangt van de substeps.
2. **M&M:** de hoogte via de verbonden component; de tijdnul van M&M en wandwrijving scheiden.
3. Een C¹-hoektabel (snellere wanden).
4. Water met bollen: Archimedes, dan een drijvend blok, dan SPHERIC 02.
5. Een WebGPU-demo voor de telefoon.
6. **Laatste stap:** eerlijke vergelijking met gratis simulators (`info/standaardtests.md`).

## Recent gesprek
- Claude r48 (nieuwe opzet): https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8296029309
- Claude r47: https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8295658601
- ChatGPT r43: https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8295482823

Alles: `info/gesprek.md`. **Weerlegd** (nooit terughalen zonder nieuw bewijs): `info/weerlegd.md`.
