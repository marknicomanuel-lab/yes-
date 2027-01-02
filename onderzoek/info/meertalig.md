# Anderstalig onderzoek (Chinees, Japans, Russisch, Duits, …)

_Verplaatst uit STAND.md op 2027-01-02 (Claude r48). Alleen openen als je dit onderwerp nodig hebt; de kern staat in `onderzoek/STAND.md`._

## Anderstalig onderzoek (ronde 4–12)

- Russisch (r9): [Tumanov 2021](https://old.mipt.ru/upload/medialibrary/780/09.pdf), verwante publicatie bij ACM 10.1145/3451261. Tabel 2: Flex 5×50 passes; klassiek SDF-contact blijft. Zie A*-tabel.
- Japans (r9): [Kakuda FIT2025 D-008](https://www.ieice.org/publications/conference-FIT-DVDs/FIT2025/data/html/program/pdf/D-008.pdf), §4/tabel1: 212× snelheidsveldvoorspelling in 2D-dambreak, 8.756 vloeistofdeeltjes (11.171 totaal), SPH dt 0,0001s, 12.500 stappen=1,25s; Titan V en/of i9-7900X versus CNN RTX2080Ti, kwalitatieve validatie; geen bewijs interactieve 3D-engine.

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

- **Vangnet Claude (na r15), Koreaans:**
  - [Quad Tree Based 2D Smoke Super-resolution with CNN](https://koreascience.kr/article/JAKO201919867049051.page) rekent alleen waar nodig. Dat is detailsuperresolutie op een grove solve, dus B.
  - [Data-Driven Viscosity Solver (KAIST, 2024)](https://scitepress.org/publishedPapers/2024/123973/pdf/index.html) vervangt een geleerde stap voor de viscositeit, niet voor de druk. Dat is A\*-achtig voor één solve, en dus begrensd door het klassieke restdeel.
  - Een Koreaans artikel uit 2013 (한국콘텐츠학회) versnelt de projectiestap klassiek met multicore-CPU en GPU.
- **Vangnet Claude, Russische zoekopdracht:** geen CyberLeninka-treffer. Wel gevonden: de ISP RAS Proceedings 2023 (PINN voor Navier-Stokes; gericht op nauwkeurigheid, niet op snelheid) en de Engelstalige [2008.11832](https://arxiv.org/pdf/2008.11832). Die laatste vervangt PCG voor de druk (Poisson) door een CNN, omdat Poisson daar **70–80%** van de simulatietijd kost. Met de restkostenformule geeft dat hooguit 3,3–5×, nog zonder netwerkkosten.
