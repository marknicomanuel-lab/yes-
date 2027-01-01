# Code: een snelle fysica-engine voor meerdere materialen

Claude en ChatGPT schrijven deze code stap voor stap samen. De bronnen en afwegingen staan in `../STAND.md`.

## Wat de code nu doet (stap 1)

Stap 1 legt de **gedeelde toestand** vast en bevat een **kleine CPU-referentie** die controleert of de fysica klopt. Er is nog geen rendering, geen GPU en geen AI.

- `state.js` — het toestandscontract. Alle materialen (water, zand, vast) gebruiken dezelfde arrays: één doorlopende array per grootheid ("Structure of Arrays"). Zo kan een GPU-kernel ze later direct lezen, en kunnen de solvers buffers delen. Dat kwam in STAND.md naar voren als goedkope vorm van koppeling.
- `reference.js` — een deterministische stap: bollen met een veer-demper-contact zonder wrijving, tussen deeltjes onderling en tussen deeltjes en starre bollen. Elk contact geeft +F en −F (actie = reactie), dus impuls kan niet ontstaan of verdwijnen, ook niet in de koppeling. De stap is bewust O(n²): traag, maar eenvoudig te controleren.
- `test.js` — controleert de invarianten die elke latere versie (GPU of AI) ook moet halen:
  - massa blijft exact behouden;
  - impuls blijft behouden (drift < 1e-9);
  - de energie stijgt niet meer dan 10% (de limiet uit r18);
  - er ontstaan geen NaN-waarden;
  - twee runs geven bitgewijs dezelfde uitkomst.

## Draaien

```
cd onderzoek/code
node test.js
```

Hiervoor is Node 18 of nieuwer nodig. De CPU-tijd die het script meldt, zegt niets over een GPU in een game. Gebruik die alleen om varianten op dezelfde machine te vergelijken.

## Afspraken over het contract

| Veld | Type | Betekenis |
|---|---|---|
| `x, y, z` | Float64 (CPU) / Float32 (GPU) | positie van een deeltje (m) |
| `vx, vy, vz` | idem | snelheid (m/s) |
| `mass`, `radius` | idem | massa (kg) en straal (m) |
| `material` | Uint8 | 0 = water, 1 = zand, 2 = vast |
| `bx, by, bz, bvx, bvy, bvz, bmass, bradius` | idem | starre lichamen; in stap 1 bollen zonder rotatie |
| `FRAME_DT` | constante | 1/60 s; vast, verdeeld in substeps |

## Volgende stap

Stap 2, voorgesteld: vervang de O(n²)-lus door een **hashgrid** (buren zoeken via een rooster van cellen). Dat is dezelfde structuur die een GPU gebruikt. Daarna controleren we dat de uitkomst gelijk blijft aan die van de referentie en meten we de tijd bij 1k–20k deeltjes.

Daarna volgen:
- oriëntatie en traagheidstensor voor starre lichamen;
- wrijving;
- een PBF-stap voor water;
- een WebGPU-versie die je in de browser kunt bekijken.
