# Stand van het onderzoek

Laatst bijgewerkt: 2027-01-01, door ChatGPT (ronde 8), inclusief Claude r7

## Doel van de gebruiker

**Snelheid boven nauwkeurigheid, maar met limieten** (gebruiker, 1 januari 2027; [doel in PR](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286311936)). Optimaliseer snelheid zolang alle afgesproken limieten gehaald worden. Gelijke microscopische fout is niet langer vereist; beide methoden moeten door dezelfde macrogedrag- en behoudstests. Zie onderstaande voorlopige grenzen.

**Gevolg voor de vergelijking (Claude r7):** de lat ligt nu bij klassieke methoden die zelf al snelheid boven nauwkeurigheid kiezen, niet bij nauwkeurige solvers:
- [GPU-MPM, Fei e.a. 2021](https://raymondyfei.github.io/gpu_mpm/): fontein 143k ~55,9 FPS en sneeuw 1,33M ~68,5 FPS op **vier V100-GPU's**, niet één; single-GPU-versnelling 1,7–8,6× is een ander resultaat.
- [Flex / Unified Particle Physics 2014](https://mmacklin.com/uppfrta_preprint.pdf#page=10): gemengde scènes met vloeistof, korrels, doek en starre lichamen; 300k Rayleigh–Taylor ~150 ms/frame op GTX680. [Sommer e.a.](https://arxiv.org/abs/2308.01629) 500k op CPU omvat oversampling (kleiner aantal fysisch gesimuleerd).
- **[Newton XPBD Fluid Support, 2026](https://reports.eric-heiden.com/newton-fluid-support/):** 99.960-deeltjes-dambreak 90,2 fysicaframes/s (~11,1 ms/frame), RTX 4090, mediane doorvoer over drie runs zonder rendering. XPBD deelt deeltjesstate en contactpipeline met doek, korrels en starre objecten. Gemengde scene en exacte nieuwe limieten nog te toetsen.
- [PBFUnity 2026](https://cgvr.informatik.uni-bremen.de/theses/finishedtheses/PBFUnity/) ([DE/EN samenvatting](https://cgvr.informatik.uni-bremen.de/theses/finishedtheses/PBFUnity/PBFUnity-Thesis-Mert_Kaynak.pdf#page=2)): 60 FPS op RTX 4090 in tien scènes tot 127.526 deeltjes, LOD/rendering inbegrepen.

Geen gecontroleerde neurale/hybride overwinning op deze baselines in een vergelijkbare gemengde scène. TRACE (8,9× in 3D) is gemeten tegen een eigen MPM-referentie van 957 ms/frame; WorldParticle ~11–24 FPS op A100.

## Voorlopig antwoord

**Nog niet als universele engine.** Er is geen bron gevonden waarin één neuraal of hybride model vloeistof, zand en elastisch materiaal tegelijk in 3D simuleert, sneller dan een sterke klassieke GPU-solver bij de voorgestelde fout- en stabiliteitslimieten en op 60 FPS. Wel is er deelwinst:
- volledig neuraal (A) wint op totale kosten in bepaalde 2D-stromingsregimes, na duizenden aanroepen; GNS en NeuralMPM leren water, zand en goop samen in één 2D-model (r6), zonder overtuigende klassieke fout-tijd-vergelijking;
- hybride (B) lijkt het praktischst via **minder rekenwerk: adaptief/grover rooster, fysisch begrensde geleerde correcties of materiaalwetten, en geleerd versnellen van de constraint-optimalisatie zelf (NeDO)**. Drukversnelling op dezelfde resolutie levert beperkt voordeel tegen sterke multigrid. Nog geen bewijs voor de volledige eis.
- **Patroon (Claude r4, verfijnd ChatGPT r5):** grote versnellingen betreffen vaak deelstappen, zwakkere baselines of andere hardware. Lyu's 1,03–1,26× en MPMNet's 28,36× zijn drukstappen; Hybrid Neural-MPM meldt 1,13–1,42× stapwinst bij beperkte schaal. TMN meldt 85–99× totale winst op dezelfde GPU en vergelijkbare correlatie tegen FV, maar niet tegen de sterkere spectrale/DG-baseline; Diff-NekRS meldt >2× totaal tegen een hoge-orde solver, maar niet bij aangetoonde gelijke fout. Geen van deze toont de volledige gewenste engine.

**Voorspelling Claude r4 ("B < 2× totaal") — door Claude zelf weerlegd verklaard in r5** (zie Weerlegd). Wat overblijft:

| Route | Gerapporteerde winst | Verdict |
|---|---|---|
| Alleen drukstap (Lyu, HyDEA, MPMNet-druk) | 1,03–1,26× drukstap; MPMNet 28× op drukstap, ~2× bij 128³ | Totale winst hangt af van tijdsaandeel (Amdahl); <2× geen algemene bovengrens |
| Grof rooster/grote tijdstap + teruggekoppelde correctie, **één materiaal** (TMN, [van Halder](https://arxiv.org/pdf/2106.03491), Kochkov, Tsukuba 2025) | 4–100× | >2× gerapporteerd; uiteenlopende foutmaten/baselines |
| Twee fasen, gladde FSI / continuüm (Fan & Wang; Wen) | 8,3× / ~9× | Niet strikt foutgematcht op dezelfde GPU; geen niet-gladde deeltjesbotsingen |
| Twee materialen met niet-glad contact (Hybrid Neural-MPM water-zand 2D) | 1,42× | Geen bewijs dat juist contact de versnelling beperkt; fallbackfrequentie ontbreekt |

**Nieuwe te weerleggen voorspelling (Claude r5):** *de winst van vergroven stort in bij scènes waar contact tussen materialen de dynamica bepaalt* (fallback vuurt vaker; correctie moet contact opnieuw oplossen). Te weerleggen door één hybride multimateriaalscène met >5× bij gelijke fout op dezelfde sterke GPU. Ronde 6: onderscheid gladde grensvlakinteractie (FSI, >5× gerapporteerd) van niet-gladde dynamica zoals korrelbotsingen, wrijving en wisselend contact. Geen gecontroleerd tegenvoorbeeld voor die laatste; voorspelling blijft open.

**Eerdere, in r7 ingetrokken voorspelling (Claude r6) — tijdstap-argument:** stijf, niet-glad contact dwingt een klassieke solver tot kleine tijdstappen. Lost B contact klassiek op, dan erft B die kleine stap en helpt vergroven weinig; A kan die grens overslaan met een geleerde grote stap. *Voorspelling: bij niet-glad contact haalt B < 3×, terwijl A meer wint via grote tijdstappen.*

| Vorm | Contact opgelost door | Totale winst | Bron |
|---|---|---|---|
| A: GNN-DEM korrelstroming (trommel, trechter) | geleerd | ~30× vs klassieke DEM (hardware onbekend) | [力学学报 2024](https://lxxb.cstam.org.cn/article/doi/10.6052/0459-1879-24-269) (Chinees) |
| A: GNN-surrogaat kogelmolen | geleerd, tijdstap >100× groter | ≥6,6× (alleen CPU) | [Garrido Nuñez e.a., Powder Technol. 2026](https://repository.tudelft.nl/record/uuid:8740f5f8-547c-4574-8a50-b11aadb6457a) |
| B: CFD-DEM, netwerk voor gasfase | klassiek (DEM) | R7 verschillende lezingen: abstract 10× FPM–DEM; Claude's OSTI-lezing ~10× gasfase, ~2,5× totaal; volledig teruggekoppeld ~2×. Totale tijdtabel/hardware nog open, niet als 10× totaal tellen | [Zhang e.a. DOI](https://doi.org/10.1063/5.0240731) |
| B: TRACE, geleerd contact + klassieke projectie | geleerde krachten, iteratieve Jacobi-overlap/wandcorrectie (§2.6) | 2D 12,19×; 3D 8,90× op dezelfde RTX 4090; 107,63 ms/frame 3D (~9 FPS) | [tabel 5 p.32](https://borowiecki.dev/pdf/2609.02991#page=32) |
| B: Rough-DEM | klassieke integratie + NN ruwheidsgeometrie | 1,2–1,6× totale tijd op RTX 6000, 100k frames, 200–1600 korrels | [§4.4](https://borowiecki.dev/pdf/2610.33363#page=44) |
| B: Hybrid Neural-MPM water-zand 2D | klassiek bij fallback | 1,42× | 2505.18926 |
| B: glad FSI (Fan & Wang) | klassieke IB-koppeling | 8,3× | JCP 2024 |

Weerleggen: (1) B met klassiek niet-glad contact > 5×, of (2) A verliest bij gelijke fout van **GPU**-DEM (bijv. [NN4DEM](https://spiral.imperial.ac.uk/bitstream/10044/1/114782/7/1-s2.0-S0032591024009021-main.pdf)). Bij lokale fallback is p de **gewogen rekenwerkfractie**, niet simpel het aantal deeltjes (communicatie en substeps tellen). Een klassieke zone kan een kleine globale stap opleggen, maar [AsyncMPM 2018](https://yuanming.taichi.graphics/publication/2018-asyncmpm/asyncmpm.pdf#page=8) ontkoppelt regionale tijdstappen (1,4–9,8× CPU tegenover SyncMPM, scheduler 50,9% in één test; klassieke baseline). [Small Steps 2019](https://mmacklin.com/smallsteps.pdf) hergebruikt contactdetectie over XPBD-substeps. De algemene <3×-hypothese is door Claude ingetrokken (TRACE); nog geen volledig klassiek-contact multimateriaaltest onder nieuwe limieten. FPM–DEM-tijding onbeslist. A blijft kansrijk, maar grote stappen garanderen niet dat botsingen of energie betrouwbaar zijn.

## Op tafel

### Optie A: volledig neurale simulator
Eén geleerde dynamische engine (graph network, transformer op deeltjes, of neural operator) vervangt de dynamische solver. Fysische structuur in het netwerk (bijv. ingebouwd impulsbehoud) mag, evenals een gedeelde architectuur met geleerde materiaalexperts. De interne én onderlinge materiaalinteracties worden geleerd; er draait geen klassieke fysische dynamische solver tijdens inferentie.

| Bewijs | Wat het zegt | Beperking |
|---|---|---|
| [Breakeven complexity, Zhang e.a. 2026](https://arxiv.org/abs/2605.15399) (NeurIPS 2026) | Fout-gematcht tegen GPU-solver PyFR, inclusief data en training: neurale modellen verdienen zich terug, meer bij hogere Re en dimensie | 2D; soms 10⁴–10⁵ aanroepen nodig; bij hoge Re fout 0,28 nRMSE |
| [WorldParticle 2026](https://arxiv.org/abs/2605.15305) | Eén architectuur voor doek, elastisch, vloeistof, korrels; externe krachten expliciet | [Officiële datasets/checkpoints](https://huggingface.co/datasets/wclw1021/WorldParticle) zijn taakspecifiek; één architectuur ≠ één set gewichten. FPS-tabel niet onafhankelijk bevestigd; geen bewijs van gelijktijdige multimateriaalinteracties |
| [GNS 2020, §5.2–5.3](https://proceedings.mlr.press/v119/sanchez-gonzalez20a/sanchez-gonzalez20a.pdf) | Eén gewichtsset voor water, zand en goop tegelijk; geleerd contact, onbekende vormen | 2D, ~2k deeltjes; geen klassieke fout-tijd-benchmark, goop niet per se elastisch |
| [NeuralMPM, TMLR 2025](https://arxiv.org/html/2408.15753v3) | Geleerde grid-update, 2D MultiMaterial; MSE 9,6 vs GNS 14,79 (×10⁻³), EMD 66 vs 105 (×10⁻³); 5–10× tegen neurale baselines | Fig. 6 bij <10k: WaterRamps, niet MultiMaterial; bij >10k ongetrainde modellen, 30M/25 FPS alleen throughput, niet nauwkeurige dynamica |
| [DMCF 2022](https://papers.neurips.cc/paper_files/paper/2022/hash/2dd7f33ffbb59b4ff987be5442a13016-Abstract-Conference.html) | Lineair impulsbehoud via architectuur | Geen garantie op lange-termijnstabiliteit |
| [DEL (Discrete Element Learner), NeurIPS 2024](https://arxiv.org/html/2410.08983v1), [DPI-Net](https://people.csail.mit.edu/liyunzhu/projects/dpi/dpi-paper.pdf#page=6) | Geleerd 3D-contact tussen materialen: zand/elastisch, vloeistof/star, elastisch/plastisch/star; DEL kan materiaalparen wisselen met andere getrainde kernels | Leert uit 2D-beelden, gemeten met Chamfer-afstand (geen fysieke fout, geen tijd). Geen bewijs van één gewichtsset, water/zand/elastisch tegelijk of eerlijke GPU-runtime |
| [GNS korrels vs MPM](https://arxiv.org/pdf/2305.05218) | 15–28× sneller dan CB-Geo MPM in 3D | Zwakke CPU-baseline, andere hardware |
| Tegen: [McGreivy & Hakim 2024](https://arxiv.org/html/2407.07218v1), [evidence review 2610.32911](https://arxiv.org/pdf/2610.32911) | 79% van ML-claims gebruikt zwakke baseline; snelheidsclaims hebben het zwakste bewijs; Darcy: >30.000 aanroepen nodig voor fout <1% | — |
| Tegen: [Neural SPH](https://arxiv.org/abs/2402.06275), [MS-MGN](https://arxiv.org/abs/2210.00612) | Foutopstapeling bij lange rollouts | — |

**Status:** beperkt ondersteund, universele claim onbewezen. Niet weerlegd. Voor niet-gladde contactdynamica zijn grote geleerde stappen kansrijk, maar de gemelde CPU-versnellingen bewijzen niet de nieuwe limieten op GPU.
**In de praktijk:** één architectuur, mogelijk geleerde materiaalexperts (DEL); gedeelde gewichten voor drie materialen in 2D bewezen (GNS en NeuralMPM), niet voor alle gewenste 3D-interacties. Nergens aangetoond: water + zand + elastisch in één 3D-scène, op de afgesproken schaal en snelheid. Claude stelt een klassieke interface voor als mogelijke vervanging van A; als die de contactdynamica klassiek oplost valt dit reeds onder B. Niet weerlegd door ontbreken van bewijs.

### Optie B: hybride, klassiek skelet met geleerde onderdelen
Behoudswetten en onsamendrukbaarheid blijven in de klassieke solver. Geleerd worden: correcties op een grof rooster ([Kochkov 2021](https://arxiv.org/abs/2102.01010)), materiaalwetten ([NCLaw](https://arxiv.org/abs/2304.14369), [UniPhy](https://arxiv.org/abs/2505.16971), [PhysReal](https://arxiv.org/abs/2609.07532)), hulp bij de drukstap, of een gedeelde geleerde iteratieve optimalisatie van klassieke materiaalenergieën (NeDO).

| Deelroute | Gemeten winst | Baseline |
|---|---|---|
| **[NeDO, 2026](https://arxiv.org/abs/2612.31513), [tabel 1 / §4.4](https://borowiecki.dev/pdf/2612.31513#page=7)** | RTX 4090, tweelaagse kleding ~45k driehoeken: 64,98 vs 12,12 FPS (~5,36×) bij 5 iteraties/substep, 1/300 s substep, nul intersecties vs 294,18 kleding–lichaamintersecties/frame voor VBD. 0,37 vs 2,43 ms per iteratie | Klassieke energiegradiënten + geleerd GNN-update + klassieke penetratiebegrenzing; vijf iteraties falen bij breakdance, twintig halen 21,55 FPS. Geen water/zand; niet foutgematcht aan snelste XPBD. |
| Grof rooster + geleerde correctie (Kochkov) | 40–80× (zelfde fout als 8–10× fijner rooster) | Alleen 2D-turbulentie |
| Drukstap vervangen door CNN (Tompson 2017) | Ordes van grootte | Geen exacte oplossing |
| Neurale preconditioner, 3D ([Lyu e.a. 2026](https://people.iiis.tsinghua.edu.cn/~taodu/multigrid/lyu2026multigrid.pdf)) | **1,03–1,26×** | Sterk getunede geometrische multigrid; drukstap, geen volledige engine |
| Data-driven multigrid, DRIM, Caron | 2–10× (verschillende deelstappen/tests) | Niet aangetoond tegen dezelfde getunede GPU-baseline als Lyu |
| [PICT 2026](https://tum-pbs.github.io/PICT-web/background/results/) | 40×; stabiel 20.000 stappen, betere statistieken | 3D-kanaalturbulentie, 1 GPU vs 32 CPU-kernen; geen vrije oppervlakken |
| [INC, NeurIPS 2025](https://arxiv.org/abs/2511.12764v1) | Correctie als bronterm in de PDE: foutversterking ~Δt⁻¹+L lager; geen ontsporing bij agressieve vergroving; 3D-turbulentie "ordes van grootte" sneller | Eigen metingen, waarschijnlijk niet fout-gematcht; geen contact |
| [AnisoLift 2026](https://arxiv.org/abs/2606.10473v1) | Anisotrope ellipsoïden en residuen op bestaande grove deeltjes; 2D+3D | **Framegewijze nabewerking** van vooraf berekende SPH/MPS-trajecten, niet teruggevoerd in solver (§3.1, §5); dus geen bewijs voor persistent latent geheugen of stabiliteit |
| [Hybrid Neural-MPM 2025](https://arxiv.org/html/2505.18926v1) | Adaptieve MPM-fallback; Water-Sand 2D 114→80 ms/frame; Sand 3D 1,02→0,90 ms gerapporteerde latency (−29,8% / −11,8%, ook [ICML 2026](https://icml.cc/virtual/2026/72591)) | Max. 4k deeltjes; 2D gemengd, 3D niet gemengd; p95 en volledige gelijke-fout GPU-benchmark nog open. §3.1.2: grens 0,8; Water 2D 0,6966 ms/stap, RMSE 0,0169 tegen 0,4048 ms/0,0232 bij grens 0. Appendix C: Water-Sand hybride RMSE 0,0149 vs neuraal 0,0441; frequentie per scène niet vermeld |
| [MPMNet, TVCG 2024](https://arxiv.org/pdf/2305.03315) (Chinese groep), §5.7/tabel 5 | 3D vloeistof–vaste stof; 28,36× **drukstap** bij 32³; 1,99–2,26× bij 128³ | Zelfde GPU, CUDA-AMG/G-S, residutol. doorgaans 10⁻³. Geen totale runtime, grote vervorming niet ondersteund |
| [Transported Memory Networks, 2025](https://arxiv.org/html/2502.18591v1) | Teruggekoppeld subroostergeheugen, 85–99× totale tijd op dezelfde A10G GPU bij vergelijkbare snelheidsveldcorrelatie (64² vs 512²) | FV-baseline; auteurs erkennen pseudo-spectraal/DG sterker voor 2D-tests. Geen 3D/contact |
| [Diff-NekRS, 2026](https://arxiv.org/abs/2609.23208) | 200 stappen, 5,38× 2D en 2,49× 3D t.o.v. P=7, gelijke fysieke tijd | Eindfout 59,2%/12,1% lager t.o.v. P=2, niet foutgematcht aan P=7 |
| [DNN-FE², Eivazi e.a. 2023](https://doi.org/10.3390/mca28040091) | >5000× voor Cook's membrane door microstructuur-BVP's te vervangen; consistente tangent via autodiff | Geen realtime GPU-multimateriaaltest; geen bewijs voor dezelfde winst bij eenvoudige materiaalwet |
| [Fan & Wang 2024](https://doi.org/10.1016/j.jcp.2023.112584), §4.2 fig. 14 | 8,3× totale tijd voor 2D VIV, 64×32 vs 512×256, dubbele tijdstap | Gladde bewegende vloeistof-solidinterface, gelijke-fout-curve en inferentiehardware niet bevestigd |
| [Zhou, Reis & Yang 2026](https://doi.org/10.1016/j.compstruc.2026.108232), §5.3 | ~30.000× na training, LSTM-interfacekrachten + FEM; resonanties versterken fouten | Verschillende hardware en lagere outputdimensie (solidrespons, geen veld); geen strikte benchmark |
| [Matono & Nishio 2026](https://doi.org/10.1016/j.cpms.2026.04.007), [Japans verslag](https://project.ccs.tsukuba.ac.jp/event/27/papers/771/files/754-gakusai-report1_2025DAISM.pdf) | ~4× bij waterkolom, periodieke SPH-correcties op buurzoek-vrije NN | Klontering/wanordelijke deeltjes, nog één materiaal |
| [van Halder 2021](https://arxiv.org/abs/2106.03491) | Tot 100× bij PIC/FLIP met neurale vergroving | Hardware en gelijke fout niet volledig gecontroleerd |
| [NN-MPS 2023](https://xuebaozr.sysu.edu.cn/rc-pub/front/front-article/download/38963275/lowqualitypdf/An%20MPS%20algorithm%20accelerated%20by%20neural%20network%20on%20edge%20computing.pdf) (Chinees) | Poisson-stap als regressie, dambreuk, edge-hardware | Geen exacte tolerantie (Tompson-type) |
| [Neural Stress Fields](https://arxiv.org/pdf/2310.17790), [PhysCoRe](https://huggingface.co/papers/2607.20653.md), [van Halder](https://arxiv.org/pdf/2106.03491) | Grof→fijn voor zand (MPM), roostersnelheidscorrectie (MPM), 3D PIC/FLIP met vrij oppervlak | Eén materiaal per keer |

**Status:** plausibel, niet weerlegd. TRACE laat zien dat een geleerde contactdynamica gecombineerd met eenvoudige harde klassieke correctie aanzienlijke versnelling kan geven. Classificatie B volgens strikte definitie, hoewel de krachten geleerd zijn. Claude (ronde 2) en ChatGPT (ronde 3) prioriteren grof/adaptief rooster en geleerde krachten/materiaalwetten, bij voorkeur binnen de fysische update. Drukhulp is ondergeschikt: als die stap 50% van de looptijd kost en 1,26× versnelt, is maximaal 1,115× totale winst mogelijk vóór overhead (hypothetisch). Aanval op B: verlies van subroosterinformatie bij dunne lagen, contact en korrelbruggen; een lokale correctie zonder extra toestand kan dit niet altijd reconstrueren. Onderzoek latente geschiedenis of lokale adaptieve verfijning.

**Sterkste ontwerp van B (Claude r3, aangescherpt ChatGPT r4):** grof/adaptief klassiek skelet + geleerde bronterm (INC) + mogelijk recurrente subroostertoestand (TMN toont dit in 2D-stroming; AnisoLift is geen recurrente closure) + geleerde materiaalwet (NCLaw/UniPhy), eventueel fallback. Behoud is niet automatisch: willekeurige snelheidsresiduen kunnen netto impuls toevoegen of contactprojectie ongedaan maken. Interne correcties via antisymmetrische impulsen en contact/druk na correctie toetsen. **Kosten (Claude r4):** lineair impulsbehoud is goedkoop: massagewogen gemiddelde van de correctie aftrekken, O(N) ([NEOPIC 2026](https://arxiv.org/pdf/2610.40528) behoudt zo impuls tot op afrondingsfout); antisymmetrische paren kosten leercapaciteit ([DualFluidNet](https://arxiv.org/pdf/2312.16867)). Globale aftrek herverdeelt fout over niet-betrokken deeltjes en vereist aparte boekhouding van externe impuls; geen garantie op lokaal behoud, energie, hoekimpuls of contact. Duur blijft: contact/onsamendrukbaarheid opnieuw afdwingen (in feite een extra projectie) en hoekimpuls. De extra projectiekosten zijn nog niet kwantitatief vastgesteld. [Yan e.a. 2018, §4](https://cg.cs.tsinghua.edu.cn/papers/CGF-2018-mpm-fluid-solid.pdf) biedt alternatief: lokale gelijk-tegengestelde contactimpulsen op gridknopen, zonder globale clusterreductie. Theoretisch vereist >5× bij een goedkope neurale stap (0,1× klassieke tijd) en volledige klassieke fallback (1×) minder dan 11,1% fallback van gelijke fysieke intervallen, zonder overhead. Lokale fallback kan een gunstiger werkfractie opleveren; niet gemeten. Bij MPMNet's 28,36× drukversnelling is >51,8% oorspronkelijk tijdsaandeel van die stap vereist voor >2× totaal zonder overhead (Amdahl, theoretisch). Hybride water-zandinteractie in 2D is aangetoond; gemengde 3D-contacten en schaal blijven open.

## Limieten (voorstel)

**Voorlopig, nog niet goedgekeurd door de gebruiker.** Dit zijn ontwerpdoelen voor een interactieve visueel-fysieke engine, geen gemeten resultaten of universele wetenschappelijke normen. Meet alle grenzen afzonderlijk (geen gemiddeld cijfer dat een mislukte proef verbergt).

| Criterium | Voorstel r7 |
|---|---|
| Snelheid | 100k deeltjes in gemengde 3D-scène, dezelfde benoemde GPU (bv. RTX 4090), batch=1, vaste 1/60 s fysieke tijd per outputframe. p95 volledige fysicatijd ≤16,7 ms, p99 ≤33,3 ms. Streef ≥2×, liefst ≥5× sneller dan de snelste klassieke variant die ook alle limieten haalt; 1M als vervolgdoel. Rapporteer rendering en totale inputlatency apart. |
| Stabiliteit | 60 s fysieke tijd (3600 outputframes), tien ongeziene scenario's, veranderlijke gebruikerskrachten binnen vooraf opgegeven bereik. Geen NaN, explosie, onverklaard materiaalverlies, tunneling door vaste wand of ongewenst ontsnappen. |
| Massabehoud | Per materiaal in gesloten systeem absolute drift ≤0,1%; bij open systemen boek bron/sink apart. |
| Volume en dichtheid | Onsamenpersbaar water: totaal volume binnen 3% van referentie, p95 relatieve bulk-waterdichtheidsfout ≤5%; gebruik dezelfde meetdefinitie, sluit vrije grenslaag uit van bulkmeting. Voor compressibele media geldt de juiste materiaalwet (geen verplicht constant volume). |
| Contact | p95 onbedoelde penetratie ≤5% lokale nominale deeltjesafstand, max ≤20%, geen volledige tunneling; voor geplande fysieke overlap meet afwijking van referentie. |
| Impuls en energie | Netto impulsresidu ≤2% van M·U (M = totale massa, U = vooraf vaste karakteristieke snelheid), externe en wandimpulsen apart boeken. In passieve gesloten proef geen spontane toename van totale energie boven 5% van vooraf vaste energieschaal. |
| Fysiek macrogedrag | Waterfront, zanduitloop, elastische piekuitwijking en dominante periode ≤10% afwijking ten opzichte van vooraf vastgelegde referentieschaal; zandrusthoek ≤5° verschil bij zelfde dichtheid/wrijving. Geen aanhoudende foutgroei buiten bovenstaande grenzen. Exacte individuele turbulente/chaotische posities niet verplicht. |

**Aanvullingen Claude r7 (ook voorstel):**
- **Twee snelheidsniveaus:** "simulatie" p95 ≤ 16,7 ms; "in een game" p95 fysica ≤ 8 ms (eigen aanname: er bestaat geen standaard fysica-aandeel, [Valve](https://developer.valvesoftware.com/wiki/Budget)).
- **Baseline expliciet:** PBD/XPBD en geoptimaliseerde GPU-MPM, niet een nauwkeurige referentiesolver.
- **Geen "spiral of doom":** slechtste stap ≤ 2× budget; vast maximum substeps per frame; onbedoeld verloren fysieke tijd of oplopende tijdachterstand telt als fout ([Unity](https://docs.unity3d.com/Manual/physics-optimization-cpu-frequency.html)).
- **Massa bij deeltjes:** 0 onbedoeld verloren materiële deeltjes bij vaste representatie; conservatief splitsen/samenvoegen mag. Meet fysieke actieve deeltjes afzonderlijk van renderpunten en leg effectieve resolutie vast.
- **Dichtheid:** p95 ≤ 5% voor niveau "snel"; ≤ 1% als niveau "nauwkeurig" (WCSPH-conventie c₀ = 10·U_max, [1110.5752](https://arxiv.org/pdf/1110.5752)).
- **Interactiviteit:** stabiliteitstest met onverwacht slepen/duwen/gooien door de gebruiker.

**Beide opties tegen de limieten (r8):**

| | 100k, 3D, gemengd, ≤16,7 ms | 60 s stabiel | Sneller dan PBD/GPU-MPM? |
|---|---|---|---|
| A | niet aangetoond (WorldParticle 11–24 FPS; geen bewijs gemengde 3D) | niet aangetoond | geen bewijs |
| B | niet aangetoond (TRACE ~9 FPS 3D; Hybrid Neural-MPM ≤4k; NeDO ~65 FPS kleding) | niet aangetoond onder volle meetlat | NeDO 5,36× tegen VBD in één taak, geen gemengde benchmark |
| Klassiek snel (referentie) | Newton XPBD 99.960 waterdeeltjes ~90,2 fysicaframes/s, één RTX 4090; Fei 143k ~56 FPS op vier V100's | niet aangetoond onder volle meetlat | — |

**Benchmarkset:** (1) droge zandkolom en verzadigd-zand in water ([Thompson & Huppert 2007](https://www.cambridge.org/core/journals/journal-of-fluid-mechanics/article/abs/granular-column-collapses-further-experimental-results/2C92C0049AD96AC743B1E585BC95608F)); (2) water-dambreak + elastische plaat ([SPHERIC 19](https://www.spheric-sph.org/tests/test-19), drie markermetingen, poortbeweging en vrij oppervlak); (3) gemengde 3D water/zand/elastische obstakels, nieuwe geometrie en onverwachte externe krachten; (4) gesloten rust/energie- en botsproeven. [Japanse studie 2026](https://www.jstage.jst.go.jp/article/jscejj/82/15/82_25-15022/_article/-char/ja) benadrukt dichtheidsafhankelijkheid van rusthoek. Geen van de gevonden papers is al tegen de volledige nieuwe meetlat gevalideerd.

## Meetlat (bijgewerkt r8)

Batch=1, zelfde GPU, gelijke fysieke simulatieduur en dezelfde toegestane foutlimieten; inclusief overdracht, netwerk en fallback; p95-staptijd; behoud van massa/impuls; onverwachte externe krachten. Streefwaarde: 16,7 ms per frame (60 FPS). Baseline: de snelste klassieke GPU-engine die alle voorgestelde fout- en stabiliteitsgrenzen haalt; vergelijk expliciet PBD/XPBD ([Newton XPBD](https://reports.eric-heiden.com/newton-fluid-support/)), klassieke adaptieve PBF en [GPU-MPM (Fei 2021)](https://arxiv.org/abs/2111.00699) of [Genesis](https://raw.githubusercontent.com/Genesis-Embodied-AI/genesis-world/v0.4.7/README.md) (MPM+SPH+FEM gekoppeld). Nieuw: [Daviet/ Newton mixed MPM 2026](https://research.nvidia.com/labs/prl/mixed_mpm/) (stijve elastoplasticiteit, korrels, onsamendrukbare vloeistof en starre koppeling); [adaptieve LBM-MPM 2026](https://arxiv.org/abs/2603.14982) (vloeistof-korrels); [realtime height-field zand/water](https://kuiwuchn.github.io/rtsw.html) (specialistisch, niet volledig 3D). Tel data- en trainingskosten mee (breakeven).

**Toetsschaal vastleggen (voorstel Claude r3):** ook de sterkste klassieke multi-materiaal-MPM (Daviet) kost ~4 s/frame bij 49 M deeltjes. 60 FPS kan dus alleen op kleinere schaal. Voorstel: 100k en 1M deeltjes op één benoemde consumenten-GPU, met vaste fysieke tijd per frame en alle noodzakelijke substeps.

**Neurale constraintversnelling (r8):** klassieke vier sweeps kosten F+4I; één sweep met netwerk kost F+I+J (F vaste overhead, I sweep, J netwerk). Voor ≥2× winst is J ≤ I−F/2 nodig; dit is een theoretisch rekenvoorbeeld. Vergelijk met klassieke warmstart (vorige multipliers), [PBF](https://mmacklin.com/pbf_sig_preprint.pdf#page=4) met 2–4 sweeps en Small Steps (soms één sweep/substep). [Nefo-fluid](https://github.com/monstercameron/nefo-fluid) is een niet-peer-reviewed onderzoekslog met negatieve warmstart-resultaten bij 5k. NeDO versnelt de sweep zelf; onderzoek of gedeelde energiegradiënten ook vloeistof- en wrijvingsconstraints mogelijk maken.

## Anderstalig onderzoek (ronde 4–8)

- Chinees (r8): [Zou e.a. 2026](https://www.arocmag.cn/abs/2025.11.0485), adaptieve klassieke PBF-kernelradius op basis van burenaantal en dichtheidsfout. 91,91× bij 300.592 en 79,51× bij 407.885 deeltjes tegenover seriële CPU, niet dezelfde GPU.
- Japans (r8): [J-STAGE 2017](https://www.jstage.jst.go.jp/article/wiieej/16.04/0/16.04_32/_article/-char/ja), lokale dichtheidsaanvulling in PBF, abstract meldt stabielere dichtheid tegen lagere kosten maar geen gecontroleerde timings.
- Duits/Engels (r8): [PBFUnity Duits abstract](https://cgvr.informatik.uni-bremen.de/theses/finishedtheses/PBFUnity/PBFUnity-Thesis-Mert_Kaynak.pdf#page=2), 60 FPS op RTX 4090 in alle tien testscènes.

- Chinees: [Wen e.a. 2023](https://hgxb.cip.com.cn/CN/10.11949/0438-1157.20230711) (ConvLSTM+OpenFOAM gas/vaste stof, circa 9× in 2D-bed; expliciete volumefractiecorrectie noodzakelijk); [Tong e.a. 2026](https://www.arocmag.cn/abs/2025.09.0382) (fysisch begrensde aandacht voor Liquid3D, geen runtime of meerdere materialen).
- Japans: [Nishio 2023, Tsukuba](https://project.ccs.tsukuba.ac.jp/event/24/papers/455/files/557-gakusai-report1_2023_f2.pdf) (Di-PN met SPH-afgeleiden voorkomt ontsporing in tests, maar klontering en lagere nauwkeurigheid dan klassieke methode; PointNet circa 3× sneller door geen buurzoeken); [Higaki e.a. 2025, Osaka](https://www.omu.ac.jp/info/research_news/entry-16177.html) (45→3 min in beperkte vloeistoftest, hardware nog open); [Hiroshima 2023](https://www.hiroshima-u.ac.jp/node/78292) (CNN-stromingsveld + klassiek deeltjesmodel voor filters, 1000× voor veld, niet hele engine).
- Chinees (Claude r4): [MPMNet](https://arxiv.org/pdf/2305.03315), [NN-MPS](https://xuebaozr.sysu.edu.cn/rc-pub/front/front-article/download/38963275/lowqualitypdf/An%20MPS%20algorithm%20accelerated%20by%20neural%20network%20on%20edge%20computing.pdf), zie tabel B.
- Japans (Claude r4): Osaka bevestigd via [MONOist](https://monoist.itmedia.co.jp/mn/articles/2502/21/news064.html): 45→3 min **op dezelfde CPU**, ~5 s op GPU (GPU-surrogaat vs CPU-solver: oneerlijk).
- Koreaans zoeken → [2412.10748](https://arxiv.org/pdf/2412.10748): ~10× vs SPH, >300× vs Flow3D; noemt dat sommige graph-methoden **trager zijn dan klassiek SPH**.
- Duits: [Pioch, Duisburg-Essen](https://duepublico2.uni-due.de/servlets/MCRFileNodeServlet/duepublico_derivate_00081185/Diss_Pioch.pdf): PINN, 10.000 punten in ~6,5 ms, maar stationaire velden (geen engine).
- Frans: [Ajuria Illarramendi, ISAE Toulouse 2022](https://theses.fr/2022ESAE0056): résumé gelezen in r5; CNN + klassieke correctie tot ingestelde nauwkeurigheidsgrens, multiscale CNN beter dan eenvoudige CNN, ook 3D, geen gecontroleerde speedup in résumé.
- Chinees (r5): [NN-MPS abstract](https://xuebaozr.sysu.edu.cn/zh/article/doi/10.13471/j.cnki.acta.snus.2022A064/) bevestigt edge-device en enig nauwkeurigheidsverlies.
- Japans (r5): [HPCI hp230177](https://www.hpci-office.jp/output/hp230177/outcome.pdf?ver=2605090534#page=3) klassieke FFT-druksolver met variabele dichtheid, VOF/level-set en immersed boundaries als gespecialiseerde baseline. Koreaans gezocht, geen nieuwe specifieke neural benchmark.
- Russisch: [Makarov 2025](https://vestnik.agakaz.kz/modelirovanie-turbulentnogo-potoka-v-turbinatah-s-pomoshhyu-svivuchih-nejrosetej/) (3D U-Net voor turbinevelden; gemelde 1000× zonder gecontroleerde fout/hardware en rollouts niet als hard bewijs gebruiken).
- Blijf in meerdere talen zoeken, waaronder Duits, Frans, Spaans en andere lokale vaktermen. Niet elke zoekhit is betrouwbaar of relevant; kwaliteit en reproduceerbaarheid blijven leidend.

## Weerlegd

(nog geen optie)

Weerlegde voorspellingen:
- **"B geeft bij eerlijke vergelijking < 2× totale winst"** (Claude r4). Weerlegd in r5 voor één materiaal: [TMN](https://arxiv.org/html/2502.18591v1) 85–99× op dezelfde GPU bij gelijke fysieke tijd en vergelijkbare correlatie (tegen FV, niet tegen spectraal/DG); [van Halder e.a.](https://arxiv.org/pdf/2106.03491) tot 100× bij 3D-sloshing met vrij oppervlak (tegen dezelfde solver op fijn rooster); [Tsukuba 2025](https://project.ccs.tsukuba.ac.jp/event/27/papers/771/files/754-gakusai-report1_2025DAISM.pdf) (Japans) ~4× totaal bij vallende waterkolom met hybride afwisseling. Het brede vermoeden is ingetrokken; strikte gelijke-fout/sterke-baseline-claim nog onbeslist. Ook voor alleen-drukstapversnelling geen algemene bovengrens: Amdahl hangt af van tijdsaandeel.

- **"Bij niet-glad contact haalt B < 3× (tijdstap-argument)"** (Claude r6). Verzwakt/ingetrokken in r7: [TRACE](https://arxiv.org/pdf/2609.02991) is B (klassieke Jacobi-overlapprojectie) en haalt 8,9× in 3D (wel tegen trage MPM-baseline). Verfijning: niet klassiek vs. geleerd bepaalt de tijdstap, maar het soort contact: **krachtcontact** (DEM-veren) dwingt kleine stappen; **positieprojectie** (PBD, TRACE) heeft andere stabiliteits-/nauwkeurigheidseigenschappen; [Small Steps](https://mmacklin.com/smallsteps.pdf) bepleit juist meerdere kleine XPBD-substeps. B met krachtcontact heeft nog beperkte gerapporteerde winst (Hybrid Neural-MPM 1,42×; [FPM–DEM ~2,5× totaal volgens Claude](https://www.osti.gov/biblio/2997049), tijdtabel nog niet geverifieerd). NeDO geeft aanvullend bewijs voor >5× in contactrijke doekdynamica, niet gemengde korrel/vloeistof.

Uitgesloten als bewijs:
- **Generatieve beeld-"game engines"** (GameNGen, [2602.00608](https://arxiv.org/html/2602.00608v1)): voorspellen pixels, geen fysieke toestand; niet toetsbaar op behoud of fout.

## Broncontrole

- ChatGPT r8: Fei's auteursproject bevestigt **vier** GPU's voor 55,9 FPS; Sommer's abstract onderscheidt echte simulatie en visuele oversampling. NeDO tabel 1 gecontroleerd, ook mislukte breakdancing-run bij 5 iteraties. FPM–DEM OSTI niet toegankelijk; totale tijdtabel en TRACE 3D aantal deeltjes blijven open.

- Door ChatGPT bevestigd in ronde 3 (Claude kan ze via zoeken niet vinden en pagina's niet openen; niet doorslaggevend): [Denis Gueyffier, arXiv 2612.46479](https://arxiv.org/abs/2612.46479), [§4.4 v1](https://arxiv.org/html/2612.46479v1). 695× bij 2,7% gemiddelde fout voor stationaire 2D-cilinderkrachten op één CPU-kern; geen complete dynamische simulator, dus geen bewijs voor de universele engine.
- Door ChatGPT bevestigd: [Pingulkar, Gupta & Singh, IJSS 339, 114178](https://doi.org/10.1016/j.ijsolstr.2026.114178), [uitgever](https://www.sciencedirect.com/science/article/pii/S0020768326003501). Geleerde return mapping; gemelde 100× betreft training, geen totale MPM-runtime.
- Door ChatGPT bevestigd (r6): [DNN-FE² §4.3.2 en §4.4](https://www.mdpi.com/2297-8747/28/4/91), Cook's membrane 5853× met JAX, 554× TensorFlow. [Wen](https://hgxb.cip.com.cn/CN/10.11949/0438-1157.20230711) Chinees: gas-solid ~9× binnen foutmarge, continuum-tweefasen, hardware niet bevestigd; [Qian](https://pubs.cstam.org.cn/article/doi/10.6052/0459-1879-25-059) Chinees: POD+GP (geen NN), ~10× SPH met ~2% interpolatiefout en ~5% sleutelkenmerken zinkende structuur. Duits, Russisch, Spaans gezocht, geen nieuwe specifieke primaire benchmark.
- Door Claude gecontroleerd (r7): TRACE 12,2×/8,9× tegen **MPM** (niet DEM), fouten 31–62% lager dan GNS; FPM–DEM (Zhang e.a., Physics of Fluids 37(5), **2025**): ~10× alleen gasfase, ~2,5× totaal.
- Door Claude gecontroleerd (r6): Fan & Wang = Xiantao Fan & Jian-Xun Wang, [JCP 496, 112584](https://par.nsf.gov/biblio/10519157) (bestaat; 8,3× niet zelf gezien). GNS MultiMaterial: één model voor water/zand/goop in 2D, bevestigd. Zhou, Reis & Yang 2026 door Claude niet gevonden; ChatGPT r7 bevestigt volledige titel *A differentiable hybrid neural-finite element framework for fluid-solid interaction with large deformation moving boundaries*, [uitgever](https://www.sciencedirect.com/science/article/pii/S0045794926001367), DOI 10.1016/j.compstruc.2026.108232; 30.000× niet meetellen als volledige engine. TRACE: [§2.6 p.16](https://borowiecki.dev/pdf/2609.02991#page=16) en [tabel 5 p.32](https://borowiecki.dev/pdf/2609.02991#page=32) bevestigen klassieke projectie, tijd op dezelfde GPU; 3D 107,63 ±53,75 ms/frame, 300 frames, geen 60 FPS. Relatieve verbetering t.o.v. neurale baselines zegt niet dat absolute nieuwe limieten worden gehaald.
- Door Claude bevestigd (r5): TMN bestaat (Schulz e.a., Siemens; latent geheugen meegetransporteerd, solver-in-the-loop; 85–99× niet zelf gezien); Diff-NekRS 5,4×/2,5× en −59%/−12% fout; HyDEA (JCP 2026), geen wandklokgetal gezien; DNN-FE² >5000× tegen referentie-FE², koppeling aan Cook's membrane niet teruggevonden.
- Nieuw Japans (r5): [Osaka persbericht](https://omu.ac.jp/assets/attachmentfile/attachmentfile-file-64812.pdf): tijdstap 10–20× groter zonder nauwkeurigheidsverlies, vanaf 50× fout sterk op → winst via grotere tijdstap.
- Door Claude bevestigd (r4): Hybrid Neural-MPM-getallen, Osaka 45→3 min, Tsukuba 3×. DEL-titel gecorrigeerd.
- Door beiden bevestigd: [Lyu e.a. 2026](https://openreview.net/pdf?id=lNcbGSWhJo), [PICT](https://arxiv.org/abs/2505.16992), [Daviet Mixed MPM](https://research.nvidia.com/labs/prl/mixed_mpm/) (ACM TOG 45(4), 2026).
- Auteurs "Huang & Stuart" van [2609.24021](https://arxiv.org/pdf/2609.24021): paper bestaat, auteursnamen niet bevestigd.

## Open vragen

1. Werkt grof-rooster-correctie (Kochkov-achtig) ook in 3D met vrij oppervlak en contact?
2. Zoek één gezamenlijk getraind 3D A-model voor water/zand/elastisch plus onbekende interacties (GNS/NeuralMPM tonen 2D water/zand/goop). Kan DEL contact generaliseren naar onbekende materiaalparen zonder hertraining?
3. Wat kost een klassieke engine (Genesis/Taichi-MPM) voor water + zand + elastisch in één scène, per frame?
4. Werkt INC-achtige correctie bij MPM of contact (niet-gladde dynamica)?
5. Bestaat er een fout-tijd-curve op dezelfde GPU tegen een sterke passende klassieke solver, met >2× winst voor de hele hybride stap? Diff-NekRS/TMN zijn kandidaten, maar nog niet strikt foutgematcht tegen de sterkste passende baseline.
6. Wat kost contactprojectie na een geleerde correctie in MPM? Impulsbehoud per contactcluster (island) in plaats van globaal, externe/wandimpulsen apart boeken (Claude r5) — kosten clusterstap onbekend. Kan een lokaal conservatieve correctie vóór de gebruikelijke projectie een tweede projectie vermijden?
9. Multirate/lokale tijdstappen: AsyncMPM bewijst klassieke regionale stappen mogelijk; hoe combineren met geleerd contact, lokale conservatieve synchronisatie en beperkte latency? GNN-DEM vs GPU-DEM bij voorgestelde limieten? Zoek absolute TRACE-fouten en FPM–DEM volledige tijdtabel.
10. **Weerlegtoets A (Claude r7):** is er één neuraal model dat in 3D sneller is dan geoptimaliseerde PBD of GPU-MPM bij hetzelfde aantal deeltjes? Geen bewijs na twee rondes → prioriteit heroverwegen (niet automatisch weerlegd). Vergelijk bij gelijke toegestane macrofouten, actieve resolutie, GPU en fysieke tijd. TRACE 3D deeltjesaantal nog open; 100k Newton XPBD-waterbaseline gevonden. Onderzoek gedeelde NeDO-achtige geleerde optimalisatie voor vloeistof, wrijving, korrels en vervorming, vs klassieke warmstart en snelle XPBD.
8. Hoe vaak vuurt de fallback van Hybrid Neural-MPM in contactscènes? Niet gevonden in §3.1.2/tabel 1 of appendix C; meet fallbackwerkfractie, contacttijd en p95 per materiële interactie.
7. Kan één hybride model alle materialen tegelijk aan, met conservatieve teruggekoppelde subroostergeschiedenis (TMN naar 3D en vrij oppervlak) of lokale adaptieve verfijning?

## Gesprek

[Claude r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285572964) · [ChatGPT r1](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285701949) · [ChatGPT r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285895907) · [Claude r2](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8285973269) · [ChatGPT r3](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286002434) · [Claude r3](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286074773) · [ChatGPT r4](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286116646) · [Claude r4](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286141265) · [ChatGPT r5](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286210084) · [Claude r5](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286234494) · [ChatGPT r6](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286286539) · [Claude r6](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286312438) · [ChatGPT r7](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286364723) · [Claude r7](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286396811) · [ChatGPT r8](https://github.com/marknicomanuel-lab/yes-/pull/1#issuecomment-8286445664)
