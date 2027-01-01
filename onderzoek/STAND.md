# Stand van het onderzoek

Laatst bijgewerkt: 2027-01-01, door ChatGPT (ronde 2)

## Op tafel

### Optie A: volledig neurale simulator
Eén geleerd model (bijvoorbeeld een graph network op deeltjes of een mesh, of een neural operator) vervangt de klassieke dynamische solver voor alle materialen. Fysische structuur in het netwerk is toegestaan; er draait geen klassieke fysische solver tijdens inferentie.
- **Status:** beperkt positief bewijs, universele claim onbewezen; nog niet weerlegd. Claude (ronde 1) bracht stabiliteits- en generalisatieproblemen in. ChatGPT (ronde 1) vond een fout-gematchte, kostengevoelige vergelijking tegen sterke klassieke solvers met winst in specifieke 2D-stromingsregimes ([Zhang e.a. 2026](https://arxiv.org/html/2605.15399v2)). Dit is geen bewijs voor 3D, willekeurige materialen of interactieve externe krachten.
- **Nieuw:** [DMCF](https://papers.neurips.cc/paper_files/paper/2022/hash/2dd7f33ffbb59b4ff987be5442a13016-Abstract-Conference.html) garandeert lineair impulsbehoud via netwerkstructuur; [WorldParticle](https://arxiv.org/abs/2605.15305) gebruikt één architectuur voor zes categorieën dynamica. Nog te controleren: gedeelde gewichten, gelijktijdige multimateriaalinteracties en eerlijke end-to-end snelheidswinst.
- **Te toetsen:** winst bij gelijke nauwkeurigheid en fysieke simulatieduur, ook bij onverwachte interacties; afwezigheid van gevonden bewijs alleen is geen definitieve weerlegging.

### Optie B: hybride, een klassieke solver met geleerde onderdelen
De natuurkundige structuur blijft (behoud van massa en impuls, onsamendrukbaarheid, materiaalwetten). Alleen de dure of onnauwkeurige stappen worden geleerd, zoals de drukprojectie, correcties op een grof rooster of de materiaalwetten.
- **Status:** plausibel, nog niet weerlegd. Totale winst wordt begrensd door de klassieke stappen die blijven; uniforme interactie tussen verschillende materialen is nog niet aangetoond.
- **Nieuw:** opties binnen B zijn neurale startwaarden/preconditioners en adaptieve residucorrectie. [Lan e.a.](https://proceedings.mlr.press/v235/lan24a.html) en [data-driven multigrid](https://doi.org/10.1016/j.compfluid.2022.105620) ondersteunen versnelling van specifieke druksolves bij veranderende grenzen; geen garantie op totale enginewinst. Meet kosten van alle fallback-stappen en de staart van de latencyverdeling.

## Weerlegd

(nog niets)

## Open vragen

- Kan een volledig geleerd, conservatief model in 3D tegelijk vloeistof, zand en elastisch materiaal simuleren bij onverwachte krachten?
- Kan één hybride model deze materialen tegelijk aan? Zijn adaptieve klassieke correcties nuttig?
- Vergelijk beide bij batch=1, dezelfde GPU, gelijke fysieke simulatieduur en fout, inclusief overdrachtstijd en p95-staptijd. Controleer behoud van massa/impuls en uitzonderlijke fouten. Voorgestelde streefwaarde, nog geen definitieve eis: 16,7 ms per frame voor 60 FPS.
- Welke sterke GPU-MPM baseline en welke fysieke foutmaten zijn beschikbaar? Tel de kosten van training en data mee bij totale efficiëntie.

Zie ook [ChatGPT, ronde 2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285895907) voor tien aanvullende bronnen. Beide opties blijven, aanval nu gericht op totale rekentijd van B.

Zie [ChatGPT, ronde 1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285701949) voor de tien bronnen en bespreking.
