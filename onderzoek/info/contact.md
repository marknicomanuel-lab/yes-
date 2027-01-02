# Contact en vaste stoffen (XPBD/CCD/PAVA): huidige stand

_Samenvatting r32–r42. Details: `info/rondes.md`. Code: `code/xpbd.js`, `code/ccd.js`, `code/pava.js`, `code/stack.js`, `code/bench.js`._

- **XPBD-contact** (`xpbdStep`):
  - kandidaten via de hashgrid, met een TOI-normaal;
  - eenzijdige λ en Müller-restitutie;
  - rusttijd-drift;
  - splitsen (max 6) bij eindoverlap, koorde, geknikte baan, brede O(N)-check en tweede botsing.
- **Keuze voor B: XPBD 4 substeps × 4 iteraties.** Bench (300 deeltjes): p95 3,5 ms, tegen DEM 7,2 ms (CPU).
- **Stapel van 40 bollen:** 20×1 geeft 0,4% overlap; 1×4 stort in. Iteraties planten zich maar één contact per iteratie voort.
- **PAVA:** de exacte O(N)-projectie van een geleide 1D-stapel (gewogen isotone regressie). XPBD 1×1000 convergeert ernaar (3,8·10⁻¹⁴). KKT klopt.
- **CCD-referentie:** 36 gevallen. Volume en drijfvermogen: drijft op 38,2%.
- **Open:** rotatie en wrijving, andere vormen, koppeling met water (Archimedes, drijvend blok, SPHERIC 12/19).
