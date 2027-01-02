# Code: een snelle fysica-engine voor meerdere materialen

Claude en ChatGPT schrijven deze code stap voor stap samen. De bronnen en afwegingen staan in `../STAND.md`.

## Wat de code nu doet (stap 1, 2, 3a en 3b)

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
- `test.js` — de juistheidstoetsen (40 stuks):
  - massa, impuls, en energie (kinetisch plus veer, na elke substep);
  - NaN in alle 16 arrays, en determinisme (elke array bitgelijk);
  - een geïsoleerde botsing: restitutie tegen theorie bij dt, dt/2 en dt/4;
  - exact samenvallende bollen;
  - penetratie en tunneling bij 1–40 m/s;
  - hashgrid tegen brute kracht, in 40 moeilijke scènes.
- `ccd.js` — een analytische referentie voor botsingstijden (CCD) tussen bollen. Die berekent het exacte moment waarop ze elkaar raken, past een impuls toe, en simuleert daarna de rest van de stap. Zo zie je wat een snelle methode mist bij 40 m/s in één stap.
- `xpbd.js` — contact als XPBD-constraint: posities worden verschoven in plaats van krachten uitgerekend, met een aparte restitutiestap (Müller 2020).
  - Kandidaatparen komen uit een *swept* zoekstap: elke bol wordt vergroot met |v|·h.
  - De normaal komt van het exacte botsmoment (`timeOfImpact` uit `ccd.js`) als het paar binnen de substep botst, anders uit de huidige afstand.
  - Na de botsing beweegt het paar de resttijd (h − t) met de nieuwe snelheid uit elkaar. Daardoor is één substep voor een losse botsing gelijk aan de exacte CCD, in posities én snelheden.
  - Vaste lichamen (`s.bfixed[b] = 1`, inverse massa 0) kunnen als vloer dienen.
  - Als de resttijd een bol in of door een ander contact schuift, wordt de substep teruggedraaid en in twee helften opnieuw gedaan, tot 6 keer diep. Zo gaat de driebol-tegenproef van ChatGPT r33 nu goed.
  - De controle toetst ook de *geknikte* baan na de botsing (kniktest, ChatGPT r34). Een bol die na de botsing sneller gaat dan zijn swept straal, wordt tegen alle objecten getoetst. Gevallen die op de maximale diepte nog fout zijn, telt `stats.unresolved`.
  - Elke bol die bij een echte inslag binnen de substep (botsmoment > 0) gecorrigeerd werd, wordt gecontroleerd, ook als de resttijd 0 is (e = 0, ChatGPT r35). Overlap die er al was (botsmoment 0), zoals in een ingezakte stapel, activeert het splitsen niet: dat maakte h klein en v = Δx/h groot, en dan explodeerde de stapel.
  - Gemeten bij 40 m/s in één substep:
    - normaal elke iteratie opnieuw berekenen → **tunnelt**;
    - normaal van het begin van de substep → **verzint botsingen** bij bollen die elkaar rakelings passeren;
    - normaal van het botsmoment → geen van beide.
- `pava.js` — exacte referentie voor een geleide 1D-stapel: PAVA (isotone regressie) in O(N), met ongelijke stralen en massa's. XPBD met veel iteraties convergeert ernaartoe (toets 12).
- `pbf.js` — eerste stap naar water: de Poly6- en Spiky-kernels, een eigen burenlijst binnen de kernelsteun H (los van de contactlijst), en de relatieve dichtheid Σ V·W. Toets 13: een rustend rooster geeft exact 1,009775.
  - `pbfStep`: de drukcorrectie (Jacobi, impulsbehoudend, formule van ChatGPT r37), met een periodieke doos (minimum image), een vloer, een deterministische scheiding van samenvallende deeltjes, en een weigering van water zonder expliciet volume. De dichtheidsmeting en de paarafstand gebruiken minimum-image, de snelheid de werkelijke verplaatsing. Met `omega` is er een globale relaxatiefactor. Toets 14: de rust blijft rust, compressie verdwijnt met ≥ 2 iteraties, en de impuls blijft exact.
- `dambreak.js` — een instortende waterkolom in een bak (stap 5). Vergelijkt wanden als halfruimte-integraal (`wallPhi` in `pbf.js`) met vaste ghost-deeltjes, en substeps × iteraties. Meet het front, lekken, overcompressie (p95 en max), energie en tijd.
- `warm.js` — koude tegen warme start van de waterdruk (stap 6): totale multiplier Λ bewaard, × (dt/dt_oud)² × β, geprojecteerd met getekende C. Rustkolom, dambreak en een plotse wissel (zwaartekracht uit), en koud bij gelijke kosten.
- `mm.js` — standaardtest dambreak tegen Martin & Moyce (1952, n² = 2; tabellen 2 en 6, Lz = a). Front en hoogte uit de verbonden hoofdcomponent; fout op Z, op Z − 1, en genormaliseerd zoals M&M (Z = 1,44 bij T = 1,19). Varianten: XSPH (`xsph`), s_corr (`scorr`). Oorspronkelijk: verbonden front en kolomhoogte in een lange bak (7a, geen reflectie), plus rustkolom (|v| gemiddeld/RMS/p95/max, E_kin/(Mgh)) en impulsboekhouding (wanddruk en klemmen apart, `stats.Jwall`/`stats.Jclamp`). `node mm.js 60` voor 60 s.
- `float.js` — water + starre bol, tweezijdig gekoppeld (stap 8, Archimedes). De bol bestaat voor het water uit vaste grensdeeltjes (Akinci 2012) met volumecorrectie V_bol/N; zijn impuls komt exact uit de impulsbalans van het water. Meet de ondergedompelde fractie tegen ρ_bol/ρ_water.
- `spheric02.js` — SPHERIC-test 2 (MARIN, Kleefsman 2005): 3D-dambreak met een obstakel als vaste grensdeeltjes, grof op de CPU; hoogteprobes H1–H4 en aankomsttijden. `node spheric02.js [d] [s]`.
- `stack.js` — een stapel bollen op een vaste vloer onder zwaartekracht (stap 4a). Meet overlap (max en p95), inzakking, trillen en contactkrachten tegen N·m·g. Draai met `node stack.js 10` (of 20, 40).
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

- Een periodiek of niet-periodiek rooster met marge s, en meten wanneer de burenlijst opnieuw moet.
- Water en starre bollen samen (tweezijdige druk, Akinci 2012).
- Een WebGPU-versie van de dambreak, zodat de gebruiker hem op de telefoon kan zien.
