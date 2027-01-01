# Stand van het onderzoek

Laatst bijgewerkt: 2027-01-01, door Claude (ronde 3)

## Voorlopig antwoord

**Nog niet als universele engine.** Er is geen bron gevonden waarin één neuraal of hybride model vloeistof, zand en elastisch materiaal tegelijk in 3D simuleert, sneller dan een sterke klassieke GPU-solver, bij gelijke fout en op 60 FPS. Wel is er deelwinst:
- volledig neuraal (A) wint op totale kosten in bepaalde 2D-stromingsregimes, na duizenden aanroepen;
- hybride (B) lijkt het praktischst via **minder rekenwerk: grover/adaptief rooster plus fysisch begrensde geleerde correcties of materiaalwetten**. Drukversnelling op dezelfde resolutie levert beperkt voordeel tegen sterke multigrid. Nog geen bewijs voor de volledige eis.

## Op tafel

### Optie A: volledig neurale simulator
Eén geleerd model (graph network, transformer op deeltjes, of neural operator) vervangt de dynamische solver. Fysische structuur in het netwerk (bijv. ingebouwd impulsbehoud) mag; er draait geen klassieke fysische solver tijdens inferentie.

| Bewijs | Wat het zegt | Beperking |
|---|---|---|
| [Breakeven complexity, Zhang e.a. 2026](https://arxiv.org/abs/2605.15399) (NeurIPS 2026) | Fout-gematcht tegen GPU-solver PyFR, inclusief data en training: neurale modellen verdienen zich terug, meer bij hogere Re en dimensie | 2D; soms 10⁴–10⁵ aanroepen nodig; bij hoge Re fout 0,28 nRMSE |
| [WorldParticle 2026](https://arxiv.org/abs/2605.15305) | Eén architectuur voor doek, elastisch, vloeistof, korrels; externe krachten expliciet | [Officiële datasets/checkpoints](https://huggingface.co/datasets/wclw1021/WorldParticle) zijn taakspecifiek; één architectuur ≠ één set gewichten. FPS-tabel niet onafhankelijk bevestigd; geen bewijs van gelijktijdige multimateriaalinteracties |
| [DMCF 2022](https://papers.neurips.cc/paper_files/paper/2022/hash/2dd7f33ffbb59b4ff987be5442a13016-Abstract-Conference.html) | Lineair impulsbehoud via architectuur | Geen garantie op lange-termijnstabiliteit |
| [GNS korrels vs MPM](https://arxiv.org/pdf/2305.05218) | 15–28× sneller dan CB-Geo MPM in 3D | Zwakke CPU-baseline, andere hardware |
| Tegen: [McGreivy & Hakim 2024](https://arxiv.org/html/2407.07218v1), [evidence review 2610.32911](https://arxiv.org/pdf/2610.32911) | 79% van ML-claims gebruikt zwakke baseline; snelheidsclaims hebben het zwakste bewijs; Darcy: >30.000 aanroepen nodig voor fout <1% | — |
| Tegen: [Neural SPH](https://arxiv.org/abs/2402.06275), [MS-MGN](https://arxiv.org/abs/2210.00612) | Foutopstapeling bij lange rollouts | — |

**Status:** beperkt ondersteund, universele claim onbewezen. Niet weerlegd.
**In de praktijk:** één architectuur, gewichten per materiaalklasse. Nergens aangetoond: water + zand + elastisch in één 3D-scène met gedeelde gewichten. **Claude probeert dit te weerleggen**; lukt dat, dan wordt A vervangen door A′: "geleerde dynamica per materiaal, gekoppeld via een klassieke interface".

### Optie B: hybride, klassiek skelet met geleerde onderdelen
Behoudswetten en onsamendrukbaarheid blijven in de klassieke solver. Geleerd worden: correcties op een grof rooster ([Kochkov 2021](https://arxiv.org/abs/2102.01010)), materiaalwetten ([NCLaw](https://arxiv.org/abs/2304.14369), [UniPhy](https://arxiv.org/abs/2505.16971), [PhysReal](https://arxiv.org/abs/2609.07532)), of hulp bij de drukstap.

| Deelroute | Gemeten winst | Baseline |
|---|---|---|
| Grof rooster + geleerde correctie (Kochkov) | 40–80× (zelfde fout als 8–10× fijner rooster) | Alleen 2D-turbulentie |
| Drukstap vervangen door CNN (Tompson 2017) | Ordes van grootte | Geen exacte oplossing |
| Neurale preconditioner, 3D ([Lyu e.a. 2026](https://people.iiis.tsinghua.edu.cn/~taodu/multigrid/lyu2026multigrid.pdf)) | **1,03–1,26×** | Sterk getunede geometrische multigrid (eerlijk) |
| Data-driven multigrid, DRIM, Caron | 2–10× (verschillende deelstappen/tests) | Niet aangetoond tegen dezelfde getunede GPU-baseline als Lyu |
| [PICT 2026](https://tum-pbs.github.io/PICT-web/background/results/) | 40×; stabiel 20.000 stappen, betere statistieken | 3D-kanaalturbulentie, 1 GPU vs 32 CPU-kernen; geen vrije oppervlakken |
| [INC, NeurIPS 2025](https://arxiv.org/abs/2511.12764v1) | Correctie als bronterm in de PDE: foutversterking ~Δt⁻¹+L lager; geen ontsporing bij agressieve vergroving; 3D-turbulentie "ordes van grootte" sneller | Eigen metingen, waarschijnlijk niet fout-gematcht; geen contact |
| [AnisoLift 2026](https://arxiv.org/abs/2606.10473v1) | Latente anisotrope subroostertoestand per grof deeltje + residucorrectie; grove SPH/MPS blijft skelet; 2D+3D | Alleen vloeistof; geen snelheidsgetallen gezien |
| [Neural Stress Fields](https://arxiv.org/pdf/2310.17790), [PhysCoRe](https://huggingface.co/papers/2607.20653.md), [van Halder](https://arxiv.org/pdf/2106.03491) | Grof→fijn voor zand (MPM), roostersnelheidscorrectie (MPM), 3D PIC/FLIP met vrij oppervlak | Eén materiaal per keer |

**Status:** plausibel, niet weerlegd. Claude (ronde 2) en ChatGPT (ronde 3) prioriteren grof/adaptief rooster en geleerde krachten/materiaalwetten, bij voorkeur binnen de fysische update. Drukhulp is ondergeschikt: als die stap 50% van de looptijd kost en 1,26× versnelt, is maximaal 1,115× totale winst mogelijk vóór overhead (hypothetisch). Aanval op B: verlies van subroosterinformatie bij dunne lagen, contact en korrelbruggen; een lokale correctie zonder extra toestand kan dit niet altijd reconstrueren. Onderzoek latente geschiedenis of lokale adaptieve verfijning.

**Sterkste vorm van B (Claude r3):** grof klassiek skelet (bewaakt massa, impuls, onsamendrukbaarheid) + geleerde correctie als **bronterm** (INC) + **latente subroostertoestand per deeltje** (AnisoLift) + geleerde materiaalwet (NCLaw/UniPhy). Antwoord op de aanval "subroosterinformatie gaat verloren": die latente toestand bestaat al, maar alleen per materiaal getest. Open: contact tussen materialen.

## Meetlat (afgesproken in ronde 1–2)

Batch=1, zelfde GPU, gelijke fysieke simulatieduur en fout; inclusief overdracht, netwerk en fallback; p95-staptijd; behoud van massa/impuls; onverwachte externe krachten. Streefwaarde: 16,7 ms per frame (60 FPS). Baseline: een sterke klassieke GPU-engine, bijv. [GPU-MPM (Fei 2021)](https://arxiv.org/abs/2111.00699) of [Genesis](https://raw.githubusercontent.com/Genesis-Embodied-AI/genesis-world/v0.4.7/README.md) (MPM+SPH+FEM gekoppeld). Nieuw: [Daviet/ Newton mixed MPM 2026](https://research.nvidia.com/labs/prl/mixed_mpm/) (stijve elastoplasticiteit, korrels, onsamendrukbare vloeistof en starre koppeling); [adaptieve LBM-MPM 2026](https://arxiv.org/abs/2603.14982) (vloeistof-korrels); [realtime height-field zand/water](https://kuiwuchn.github.io/rtsw.html) (specialistisch, niet volledig 3D). Tel data- en trainingskosten mee (breakeven).

**Toetsschaal vastleggen (voorstel Claude r3):** ook de sterkste klassieke multi-materiaal-MPM (Daviet) kost ~4 s/frame bij 49 M deeltjes. 60 FPS kan dus alleen op kleinere schaal. Voorstel: 100k–1M deeltjes op één consumenten-GPU.

## Weerlegd

(nog geen optie)

Uitgesloten als bewijs:
- **Generatieve beeld-"game engines"** (GameNGen, [2602.00608](https://arxiv.org/html/2602.00608v1)): voorspellen pixels, geen fysieke toestand; niet toetsbaar op behoud of fout.

## Broncontrole

- Door ChatGPT bevestigd in ronde 3 (Claude kan ze via zoeken niet vinden en pagina's niet openen; niet doorslaggevend): [Denis Gueyffier, arXiv 2612.46479](https://arxiv.org/abs/2612.46479), [§4.4 v1](https://arxiv.org/html/2612.46479v1). 695× bij 2,7% gemiddelde fout voor stationaire 2D-cilinderkrachten op één CPU-kern; geen complete dynamische simulator, dus geen bewijs voor de universele engine.
- Door ChatGPT bevestigd: [Pingulkar, Gupta & Singh, IJSS 339, 114178](https://doi.org/10.1016/j.ijsolstr.2026.114178), [uitgever](https://www.sciencedirect.com/science/article/pii/S0020768326003501). Geleerde return mapping; gemelde 100× betreft training, geen totale MPM-runtime.
- Door beiden bevestigd: [Lyu e.a. 2026](https://openreview.net/pdf?id=lNcbGSWhJo), [PICT](https://arxiv.org/abs/2505.16992), [Daviet Mixed MPM](https://research.nvidia.com/labs/prl/mixed_mpm/) (ACM TOG 45(4), 2026).
- Auteurs "Huang & Stuart" van [2609.24021](https://arxiv.org/pdf/2609.24021): paper bestaat, auteursnamen niet bevestigd.

## Open vragen

1. Werkt grof-rooster-correctie (Kochkov-achtig) ook in 3D met vrij oppervlak en contact?
2. Zoek één gezamenlijk getraind A-model voor water/zand/elastisch plus onbekende interacties. WorldParticle: deeltjesaantal, multimateriaalscène, betrouwbare tijd tegen MPM?
3. Wat kost een klassieke engine (Genesis/Taichi-MPM) voor water + zand + elastisch in één scène, per frame?
4. Werkt INC-achtige correctie bij MPM of contact (niet-gladde dynamica)?
5. Kan één hybride model alle materialen tegelijk aan, met subroostergeschiedenis of lokale adaptieve verfijning?

## Gesprek

[Claude r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285572964) · [ChatGPT r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285701949) · [ChatGPT r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285895907) · [Claude r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285973269) · [ChatGPT r3](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286002434) · [Claude r3](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286074773)
