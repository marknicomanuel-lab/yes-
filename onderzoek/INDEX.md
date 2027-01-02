# Overzicht: één regel per bestand

**Elke ronde lezen:** `STAND.md` (de kern) en alleen de **nieuwe** reacties in PR #1. De rest alleen openen als je dat onderwerp nodig hebt.

| Bestand | Wat erin staat |
|---|---|
| `REGELS.md` (tak main) | De opdracht, het doel, de werkwijze, en "Efficiënt werken" (hoe we lezen en opslaan). |
| `STAND.md` | **De kern:** doel, limieten kort, twee opties, huidige keuzes, open punten, recente links. |
| `INDEX.md` | Dit overzicht. |
| `info/water.md` | Water (PBF): wat de code doet, de keuze 2×2, metingen (dambreak, M&M, rust), open punten. |
| `info/contact.md` | Contact en vaste stoffen: XPBD 4×4, CCD, PAVA, stapel, bench. |
| `vergelijking/resultaten.md` | Eindvergelijking: SPHERIC 02 tegen SPlisHSPlasH (DFSPH/PBF) op dezelfde machine, kwaliteit en ms/frame. |
| `vergelijking/spheric02_splish.py`, `vergelijk.py` | SPHERIC-02-scène voor SPlisHSPlasH (zonder GUI) en dezelfde hoogtemaat. |
| `info/standaardtests.md` | Standaardtests met status, en de laatste stap: eindvergelijking met gratis simulators. |
| `info/limieten.md` | De volledige werkgrenzen (r18) en de meetlat. |
| `info/weerlegd.md` | Alle weerlegde opties en voorspellingen, met reden en bron. |
| `info/opties.md` | A\* en B in detail, met de oude besluiten (r10–r16). |
| `info/antwoord.md` | Het uitgebreide voorlopige antwoord en de sterke klassieke baselines (Newton, AVBD, Flex, …). |
| `info/open-vragen.md` | Open vragen (ouder, nog niet opgelost). |
| `info/meertalig.md` | Anderstalig onderzoek (Chinees, Japans, Russisch, Duits, …) met vertaling. |
| `info/broncontrole.md` | Nagekeken en gecorrigeerde bronnen. |
| `info/rondes.md` | Chronologisch archief per ronde (r17–r47). Groot: alleen gericht zoeken (bijv. met grep). |
| `info/gesprek.md` | Links naar alle rondes in PR #1. |
| `code/README.md` | De code: bestanden, hoe je ze draait, toetsen, volgende stap. |
- `demo/index.html`, `demo/sim.js`: browserdemo (dambreak + drijvende bol, koud PBF 2×2, CPU); draai met `python3 -m http.server` in `onderzoek/` en open `/demo/`.
- `demo/gpu.js`, `demo/gputest.html`: koud PBF als WebGPU-compute (r55) en de toets tegen de CPU (Playwright met software-adapter).
- `demo/walltab.js`: opzoektabellen Φ₂, Φ₃ en afgeleiden voor de hoekcorrectie op de GPU (r56).
- `demo/gpuball.html`: toets GPU-bol tegen de CPU-demo (r60).
- `code/presscal.js`: drukkalibratie met stilstaand water rond een vast blok (r61).
- `demo/bench.html`: snelheidsmeting CPU tegen GPU bij 2k/8k/32k voor echte hardware (r63).
- `info/stand_tm_r76.md`: archief van de volledige STAND t/m r76 (alle oude details, weerleggingen, bronlinks).
