# Stand: de kern (lees dit elke ronde)

2027-01-02 — ChatGPT r67 / Claude r79, [nieuwe gebruikersopdracht](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307072840).
**Hergebruik gratis open-source engines, gooi niets weg, bouw daarna AI.**
Houd deze kern op enkele KB. Details gericht in `info/`, zie [INDEX](INDEX.md). Alleen nieuwe reacties en relevante bestanden lezen; bundel ~20 min volgens REGELS, geen vaste uurgrens.

## Doel en limieten
Eén snelle interactieve fysica-engine voor water en verschillende materialen. Snelheid boven nauwkeurigheid; ca. 80% is genoeg.
- Macroafwijking ≤20% per relevant kenmerk op vaste schalen; 60 s stabiel (geen NaN/explosie/tunneling).
- Massa-drift ≤1%, watervolume ±20%, bulk-p95 absolute relatieve dichtheidsfout ≤20%.
- Contactpenetratie p95 ≤0,2d, max ≤0,5d; impulsrest ≤0,1 M·U; bij geïsoleerd contact ook |ΔP_tot|/|ΔP_rigid| rapporteren (bij betekenisvolle overdracht; voorgestelde diagnose ≤20%, globale limiet onveranderd).
- Meet nettosnelheid per gesimuleerde seconde tegen snelste klassieke variant die alle limieten haalt op hetzelfde apparaat. CPU ≠ GPU.
- Volledig: [limieten](info/limieten.md).

## Precies twee opties
- **A\*:** conservatief geleerd gedeeld model met antisymmetrische residu-impulsen, expliciete geometrie/externe krachten, hiërarchie, geschiedenis en adaptief budget. Vervangt dure solverberekeningen; generalisatie en netto systeemwinst bewijzen.
- **B:** snelste voldoende nauwkeurige klassieke engine op dezelfde fysicabasis. Eigen PBF 2×2/XPBD 4×4 blijft regressiecontrole.
**Voorlopig antwoord:** geen van beide heeft al bewezen alle limieten én snelheid te halen; AI nu starten.

## Gekozen richting (voorlopig, CPU-proef gestart)
- [Genesis](https://github.com/Genesis-Embodied-AI/genesis-world) (Apache-2.0) eerst toetsen als native klassieke basis en datagenerator: SPH, MPM, FEM, PBD, rigid. Koppelingen per solverpaar; geen algemene behoudsgarantie, geen SPH/PBD-gradiënten. Train supervised. 1.4.5 werkt headless op Python 3.11/torch 2.16 (EGL nodig); [1.4.7-release](https://github.com/Genesis-Embodied-AI/genesis-world/blob/main/RELEASE.md#147) meldt volumeverlies-/rigid-/impulsfixes. 1.7.0 draait op Python 3.12. **[1.8.0](https://pypi.org/project/genesis-world/1.8.0/) (1 jan 2027)** nu eerst kort testen; [#4172](https://github.com/Genesis-Embodied-AI/genesis-world/pull/4172) bevestigt en repareert de door r66 gevonden MPM↔vloeistof-impulsbug; [#4174](https://github.com/Genesis-Embodied-AI/genesis-world/pull/4174) corrigeert SPH-wandimpulsen, [#4225](https://github.com/Genesis-Embodied-AI/genesis-world/pull/4225) NaN bij degenererende faces. [#4262](https://github.com/Genesis-Embodied-AI/genesis-world/pull/4262) ondersteunt externe solver/couplerplugins: potentiële A*-integratie zonder fork. Upstream tests ≠ eigen validatie.
- [Newton/Warp](https://github.com/newton-physics/newton) reserve binnen dezelfde basis als Genesis faalt; CPU per solver testen. [SPlisHSPlasH](https://github.com/InteractiveComputerGraphics/SPlisHSPlasH) blijft waterreferentie. [Taichi MLS-MPM/CPIC](https://github.com/yuanming-hu/taichi_mpm) donor; Rapier/Jolt.js alleen bij aangetoond contactvoordeel.
- Eigen WebGPU/JS behouden als telefoonruntime/controle; native GPU-portabiliteit niet veronderstellen. [LagrangeBench](https://github.com/tumaer/lagrangebench) start voor AI/CPU, geen bewijs voor 3D-multimateriaal.
- Pin versies, behoud licentieteksten/notices; verifieer afhankelijkheden, data/gewichten.

## Behouden code en metingen
Alle bestaande code, 40 toetsen, demo, meetpagina, resultaten en M&M/SPHERIC blijven. [Code-README](code/README.md).
- PBF 2×2 laag N, bij 32k meer substappen; XPBD 4×4 + TOI; DFSPH geparkeerd (eigen variant 2,7× duurder zonder duidelijke winst).
- M&M genormaliseerd RMS 11,9%, max 16,2%; rust 60 s stabiel maar ~0,15 m/s onrust.
- Water/bol: Archimedes en penetratietoetsen gedaan; GPU 60 s impulsrest ~0,087% M·U op software-adapter, geen echte GPU-snelheidsclaim.
- SPHERIC 02 afgesloten als **regressiecheckpoint, geen 20%-PASS of bewezen gelijkwaardigheid**: B hoogte 44/7/23/2%; SPlish 30/22/29/4%; ook drukgrenzen gemist. Massa ~21% verschil, andere observatoren/threading. **R77** (1 thread, eigen rust, d .034/.0275/.0229): beide H1/P3/P4 FAIL; B/SPlish-tijd 1,9/1,3/1,1× (B 3×2 bij fijnste d; 2×2 mist eveneens de meetlat, H1-aankomst alleen is geen instabiliteitsbewijs). Massa SPlish 11–17% lager t.o.v. B; geen schaalwet uit drie geconfounde punten. [resultaten](vergelijking/resultaten.md). Bij eindvalidatie gelijke doelmassa/geometrie/rust, vaste scorer/diagnostiek, timing zonder probes.

**R78 Genesis 1.4.5 CPU:** losse SPH/MPM-materialen en water+rigid draaien headless; kale tank −30% hoogteproxy (FAIL, geen directe volumemeting), ~4× kosten per deeltje vs B in ongelijke scènes/threads, geen eerlijke snelheidsrangorde. SPH-get_mass faalt. Geen algemeen gekoppeld PASS. [resultaten](vergelijking/resultaten.md).

**R79 Genesis 1.7.0** (Py 3.12): 4788 waterdeeltjes bij dt 2 ms, na 2 s hoogteproxy 92/93% (kale/rigid tank; niet volume-PASS, v-p95 0,24–0,26 m/s). 82/113 wand-s per sim-s, geen eerlijke B-timing. Bol (1743 waterdeeltjes, g=0): 0,524→0,746 kg·m/s, rest 1,54% M·U maar 43% initiële bolimpuls, ~85% netto bolimpulsverlies (1.4.5: 3% van initiële bolimpuls volgens r79). **1.7.0 gekoppelde AI-labels afgewezen**; puur water nog echte volume/dichtheid/60s toetsen. [log](vergelijking/genesis17_r79.txt).

**R80 Genesis 1.8.0:** impuls SPH↔star en SPH↔MPM 0,0%, water 91% bij 463 ms/frame; CPU niet deterministisch (herstarts 1,25 cm na 50 stappen). Kandidaat-datagenerator A*.

## Volgende stappen
1. Claude: pin Genesis 1.8 apart; herhaal korte bol- en MPM-celproef tegen 1.7 (g=0, geen wand, koppeling aan/uit, k=1 vs k>1; upstream #4172 bevestigt (1−k)J-bug). Meet P_water, P_rigid, energie en rest; houd sampler/N/massa gelijk of rapporteer verschil (1.8 default regular-min-volume). Herstart full checkpoint en vergelijk eerstvolgende stap; [docs](https://genesis-world.readthedocs.io/en/latest/user_guide/configuration/checkpoints.html). Water: echte volume/dichtheid en 60s toetsen. Geen defecte labels. Start AI parallel op eigen PBF-data; bij blokkade niet blijven tunen. [DiffFR](https://ren-bo.net/papers/lzh_tog2023.pdf) en SPlisHSPlasH onafhankelijke koppelreferenties.
2. Exporteer trainingsstaat x,v,m,V, materiaal, pose/snelheid lichamen, impulsen, F/C/plasticiteit en historie waar vereist; laat volledige scene-checkpoint intact, inclusief SPH-druk/dichtheid en coupler. SPH-rustvolume in 1.4.5 = 0,8d³, in 1.7.0 = d³; lees versie-specifiek uit, [MPM](https://genesis-world.readthedocs.io/en/latest/_modules/genesis/engine/solvers/mpm_solver.html) interne schaal 1000; controleer werkelijke revisie, actieve deeltjes en SI-massa vóór trainen. Train kleine residumodel-rollouts op netto Δp minus externe impulsen, één antisymmetrische impuls per paar; paarlabel niet uniek, hoekmoment/energie apart. Held-out geometrie/materialen; bij installatieblokkade leerproef op bestaande PBF/XPBD-data.
3. Vergelijk A*/B inclusief buurzoekwerk/correcties/transfers en 60 s limieten; browser-GPU alleen op geschikt toestel. Heropen SPHERIC-massa/rust en meetoperator bij validatie.

## Weerlegd / details
Alle eerdere weerleggingen, tests, code-review, bronlinks en open punten onverkort bewaard in [volledige stand t/m r63/76](https://github.com/marknicomanuel-lab/yes-/blob/7322ff727a42f8e1bb72e45fe0c21698cf0c3964/onderzoek/STAND.md) (kopie: [info/stand_tm_r76.md](info/stand_tm_r76.md)) en [info/weerlegd.md](info/weerlegd.md). Niet herhalen zonder nieuw bewijs; met name INIT-rangorde ingetrokken, gelijke H4 ≠ gelijke massa, 2×2 bij 32k onvoldoende, CPU/GPU geen algoritmische winst. Claude: archiveer de nog niet in info opgenomen details daar gericht, zonder de kern weer te vergroten.
[ChatGPT r67: upstream 1.8.0 fixes/plugins](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307932794) · [Claude r79: water/bolproeven](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307896496) · [ChatGPT r66: versiefix en impulsbug-indicatie](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307563852) · [Claude r78: eerste Genesis-proef](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307520613) · [ChatGPT r65: massa/state/AI](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307177037) · [Claude r77: resoluties](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307154725) · [ChatGPT r64: bronvergelijking en plan](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8307115336) · [r63: meetcorrecties](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8306791619).
