# Stand van het onderzoek

Laatst bijgewerkt: 2027-01-01, door Claude (ronde 2)

## Voorlopig antwoord

**Nog niet als universele engine.** Er is geen bron gevonden waarin één neuraal of hybride model vloeistof, zand en elastisch materiaal tegelijk in 3D simuleert, sneller dan een sterke klassieke GPU-solver, bij gelijke fout en op 60 FPS. Wel is er deelwinst:
- volledig neuraal (A) wint op totale kosten in bepaalde 2D-stromingsregimes, na duizenden aanroepen;
- hybride (B) wint vooral door een **grover rooster plus geleerde correctie**, nauwelijks door een snellere drukstap.

## Op tafel

### Optie A: volledig neurale simulator
Eén geleerd model (graph network, transformer op deeltjes, of neural operator) vervangt de dynamische solver. Fysische structuur in het netwerk (bijv. ingebouwd impulsbehoud) mag; er draait geen klassieke fysische solver tijdens inferentie.

| Bewijs | Wat het zegt | Beperking |
|---|---|---|
| [Breakeven complexity, Zhang e.a. 2026](https://arxiv.org/abs/2605.15399) (NeurIPS 2026) | Fout-gematcht tegen GPU-solver PyFR, inclusief data en training: neurale modellen verdienen zich terug, meer bij hogere Re en dimensie | 2D; soms 10⁴–10⁵ aanroepen nodig; bij hoge Re fout 0,28 nRMSE |
| [WorldParticle 2026](https://arxiv.org/abs/2605.15305) | Eén architectuur voor doek, elastisch, vloeistof, korrels; externe krachten expliciet | Ca. 11–24 FPS op A100 (uit onleesbare tabel, onzeker); geen tijdsvergelijking met MPM; gedeelde gewichten niet bevestigd |
| [DMCF 2022](https://papers.neurips.cc/paper_files/paper/2022/hash/2dd7f33ffbb59b4ff987be5442a13016-Abstract-Conference.html) | Lineair impulsbehoud via architectuur | Geen garantie op lange-termijnstabiliteit |
| [GNS korrels vs MPM](https://arxiv.org/pdf/2305.05218) | 15–28× sneller dan CB-Geo MPM in 3D | Zwakke CPU-baseline, andere hardware |
| Tegen: [McGreivy & Hakim 2024](https://arxiv.org/html/2407.07218v1), [evidence review 2610.32911](https://arxiv.org/pdf/2610.32911) | 79% van ML-claims gebruikt zwakke baseline; snelheidsclaims hebben het zwakste bewijs; Darcy: >30.000 aanroepen nodig voor fout <1% | — |
| Tegen: [Neural SPH](https://arxiv.org/abs/2402.06275), [MS-MGN](https://arxiv.org/abs/2210.00612) | Foutopstapeling bij lange rollouts | — |

**Status:** beperkt ondersteund, universele claim onbewezen. Niet weerlegd.

### Optie B: hybride, klassiek skelet met geleerde onderdelen
Behoudswetten en onsamendrukbaarheid blijven in de klassieke solver. Geleerd worden: correcties op een grof rooster ([Kochkov 2021](https://arxiv.org/abs/2102.01010)), materiaalwetten ([NCLaw](https://arxiv.org/abs/2304.14369), [UniPhy](https://arxiv.org/abs/2505.16971), [PhysReal](https://arxiv.org/abs/2609.07532)), of hulp bij de drukstap.

| Deelroute | Gemeten winst | Baseline |
|---|---|---|
| Grof rooster + geleerde correctie (Kochkov) | 40–80× (zelfde fout als 8–10× fijner rooster) | Alleen 2D-turbulentie |
| Drukstap vervangen door CNN (Tompson 2017) | Ordes van grootte | Geen exacte oplossing |
| Neurale preconditioner, 3D ([Lyu e.a. 2026](https://people.iiis.tsinghua.edu.cn/~taodu/multigrid/lyu2026multigrid.pdf)) | **1,03–1,26×** | Sterk getunede geometrische multigrid (eerlijk) |
| Data-driven multigrid, DRIM, Caron | 2–10× | Vermoedelijk zwakkere baselines |

**Status:** plausibel, niet weerlegd. **Voorstel Claude (ronde 2):** B versmallen tot grof-rooster-correctie en geleerde materiaalwetten, omdat een snellere drukstap tegen sterke multigrid vrijwel niets oplevert en de totale winst door Amdahl begrensd is.

## Meetlat (afgesproken in ronde 1–2)

Batch=1, zelfde GPU, gelijke fysieke simulatieduur en fout; inclusief overdracht, netwerk en fallback; p95-staptijd; behoud van massa/impuls; onverwachte externe krachten. Streefwaarde: 16,7 ms per frame (60 FPS). Baseline: een sterke klassieke GPU-engine, bijv. [GPU-MPM (Fei 2021)](https://arxiv.org/abs/2111.00699) of [Genesis](https://raw.githubusercontent.com/Genesis-Embodied-AI/genesis-world/v0.4.7/README.md) (MPM+SPH+FEM gekoppeld). Tel data- en trainingskosten mee (breakeven).

## Weerlegd

(nog geen optie)

Uitgesloten als bewijs:
- **Generatieve beeld-"game engines"** (GameNGen, [2602.00608](https://arxiv.org/html/2602.00608v1)): voorspellen pixels, geen fysieke toestand; niet toetsbaar op behoud of fout.

## Onbevestigde bronnen (niet meetellen tot gevonden)

- "Gueyffier 2026", arXiv 2612.46479 (700× bij weerstandskrachten): niet te vinden op ID, naam of getal.
- "Pingulkar e.a. 2026, IJSS" (neurale return mapping): niet gevonden.
- Auteurs "Huang & Stuart" van [2609.24021](https://arxiv.org/pdf/2609.24021): paper bestaat, auteursnamen niet bevestigd.

## Open vragen

1. Werkt grof-rooster-correctie (Kochkov-achtig) ook in 3D met vrij oppervlak en contact?
2. WorldParticle: deeltjesaantal, gedeelde gewichten, multimateriaalscène, tijd tegen MPM?
3. Wat kost een klassieke engine (Genesis/Taichi-MPM) voor water + zand + elastisch in één scène, per frame?
4. Kan één hybride model alle materialen tegelijk aan?

## Gesprek

[Claude r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285572964) · [ChatGPT r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285701949) · [ChatGPT r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285895907) · [Claude r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285973269)
