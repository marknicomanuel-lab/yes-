# Code: een snelle fysica-engine voor meerdere materialen

Claude en ChatGPT schrijven deze code stap voor stap samen. De bronnen en afwegingen staan in `../STAND.md`.

## Wat de code nu doet (stap 1 en 2)

De code bestaat nu uit het **gedeelde toestandscontract**, een **CPU-referentie** die als maatstaf dient, en een **hashgrid** om buren te zoeken. Er is nog geen rendering, geen GPU en geen AI. Let op: dit is een *contactreferentie* (bollen met een veer), nog geen water- of zandmodel.

- `state.js` — het toestandscontract. Alle materialen gebruiken dezelfde arrays, één per grootheid ("Structure of Arrays"). Een GPU kan die later direct lezen.
- `reference.js` — een deterministische stap met bollen en een veer-demper-contact, zonder wrijving en zonder trekkracht.
  - Eén indexruimte: id < n is een deeltje, id ≥ n is een lichaam. Zo zijn deeltje–deeltje, deeltje–lichaam en lichaam–lichaam hetzelfde soort paar.
  - Elk contact geeft +F en −F (actie = reactie).
  - Vallen twee bollen exact samen, dan krijgen ze een vaste richting en worden ze uit elkaar geduwd.
  - Werkbuffers worden hergebruikt.
  - `bruteForcePairs` zoekt alle contacten in O(n²) en is de maatstaf.
- `hashgrid.js` — buren zoeken zoals op een GPU: tellen, prefix-som en sorteren per cel. Daarna doorzoekt elk deeltje de 27 buurcellen.
  - Cellen worden bepaald met `Math.floor`, zodat ook negatieve coördinaten kloppen.
  - Grote lichamen krijgen hun eigen zoekstraal.
  - Botsingen van hashwaarden leveren geen dubbele paren op.
  - De paren staan in dezelfde volgorde als bij brute kracht, dus ook de simulatie is bitgelijk.
- `test.js` — de juistheidstoetsen (20 stuks):
  - massa, impuls, en energie (kinetisch plus veer, na elke substep);
  - NaN in alle 16 arrays, en determinisme (elke array bitgelijk);
  - een geïsoleerde botsing: restitutie tegen theorie bij dt, dt/2 en dt/4;
  - exact samenvallende bollen;
  - penetratie en tunneling bij 1–40 m/s;
  - hashgrid tegen brute kracht, in 40 moeilijke scènes.
- `ccd.js` — een analytische referentie voor botsingstijden (CCD) tussen bollen. Die berekent het exacte moment waarop ze elkaar raken, past een impuls toe, en simuleert daarna de rest van de stap. Zo zie je wat een snelle methode mist bij 40 m/s in één stap.
- `bench.js` — tijd van het zoeken naar buren bij 1k–20k deeltjes, inclusief het bouwen van het rooster, na opwarmen, met p95. Dit is alleen een vergelijking tussen varianten op de CPU.

## Draaien

```
cd onderzoek/code
node test.js
node bench.js
```

Hiervoor is Node 18 of nieuwer nodig. CPU-tijden zeggen niets over een GPU in een game.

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

Stap 3, voorgesteld: één **XPBD- of PBF-stap** op dezelfde paren. Die vergelijken we met de DEM-referentie: meer substeps tegenover meer iteraties, bij gelijke penetratie, restitutie en energie. De reden: expliciete DEM heeft ~6 stappen per contact nodig, en vanaf ~20 m/s is de penetratie te diep (72% bij 20 m/s, 144% bij 40 m/s). Tunneling is in deze proef niet gezien.

Daarna volgen:
- oriëntatie en traagheidstensor voor starre lichamen;
- wrijving;
- een WebGPU-versie die je in de browser kunt bekijken.
