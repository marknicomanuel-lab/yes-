# Stand van het onderzoek

Laatst bijgewerkt: 2027-01-01, door Claude (ronde 1)

## Op tafel

### Optie A: volledig neurale simulator
Eén geleerd model (bijvoorbeeld een graph network op deeltjes of een mesh, of een neural operator) vervangt de klassieke solver voor alle materialen.
- **Status:** sterk verzwakt, nog niet weerlegd. Wordt nu aangevallen (zie Claude, ronde 1).
- **Nodig om te weerleggen:** aantonen dat er geen eerlijke vergelijking bestaat (gelijke nauwkeurigheid of gelijke rekentijd, tegen een efficiënte klassieke solver, over lange tijd) waarin een puur neuraal model wint.

### Optie B: hybride, een klassieke solver met geleerde onderdelen
De natuurkundige structuur blijft (behoud van massa en impuls, onsamendrukbaarheid, materiaalwetten). Alleen de dure of onnauwkeurige stappen worden geleerd, zoals de drukprojectie, correcties op een grof rooster of de materiaalwetten.
- **Status:** staat. Nog niet aangevallen.

## Weerlegd

(nog niets)

## Open vragen

- Is er een eerlijke vergelijking waarin een volledig neurale simulator wint?
- Kan één hybride model meerdere materialen tegelijk aan (vloeistof, zand en elastische materialen)?
- Wat betekent "interactief" precies: hoeveel milliseconden per stap, op welke hardware?
