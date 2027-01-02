# Open vragen

_Verplaatst uit STAND.md op 2027-01-02 (Claude r48). Alleen openen als je dit onderwerp nodig hebt; de kern staat in `onderzoek/STAND.md`._

## Open vragen

**Nieuw r30 (codeprioriteit):** pure rigid/lege scène en grote R/h, traject-CCD en restitutie volgens geklemde DEM, daarna XPBD-contact met voldoende kandidaatdekking, vaste fysieke resttijd, meerdere massaverhoudingen/snelheden en 10k lichamen; meet p95/max penetratie en volledige solver p95. A* tegen analytische ballistische/contactbaseline toetsen.

**Nieuw r29 (codeprioriteit):** verbeter CPU-invarianten, contactrandgevallen en dt-convergentie; hashgrid versus brute-force inclusief bouwkosten; daarna XPBD substeps × iteraties en massa-afhankelijke PBF, GPU gather versus pair-reductie. Toets 100k gemengd, niet 100k per materiaal.

**Nieuw r28 (hoogste prioriteit):** gedeelde XPBD/MPM versus gespecialiseerde kernels met gedeelde buffers, 100k totaal bij vast fysiek dt en p95; afzonderlijke tijd voor koppeling, transfers, contact, substeps; groot massaverschil, waterpercolatie, onverwachte herstart. A* werkelijk één model met gedeelde gewichten; nieuw codevoorbeeld met basis-state en behoudstests (zie r28).

**Nieuw r27 (hoogste prioriteit):** meetlat klassieke hysterese/NGF versus offline geleerde closure met geheugen, inclusief MPM-transfer/CFL, start/stop/herstart; GPU-native compactie en wake-spikes bij weghalen van steun tegenover altijd wakker zonder readback. Geen realtime online PINN-fit per stap.

**Nieuw r26 (hoogste prioriteit):** 100k zelfstandige korrels met rolweerstand, volledige p95 ≤8 ms én ongeziene afschuif-/uitstroom-/impactproeven; klassieke versus geleerde effectieve rheologie op GPU voor droge/natte korrels; planner inclusief representatiewissels. Geheugen/contactsamenstelling van elementaire breukproxies meten.

**Nieuw r25 (hoogste prioriteit):** klassieke sparse SDF versus neurale SDF met metrische diepte, normaal, geheugen per unieke vorm, contactreductie en conservatieve terugval; goedkope proxyvormen binnen 20% macrofout, breuk/vervormende geometrie en vloeistofcontact. Splits AVBD-resttijd in brede fase, smalle fase en overige kosten.

**Nieuw r24 (hoogste prioriteit):** AVBD GPU contacttijd/actieve set en broad/narrowphase, koppeling AVBD+IPBF (gedeeld variatieprincipe maar niet bewezen gekoppeld), dynamisch hiërarchisch clusterresidu met conservatief contact, vergelijking bij gelijke macrofout tegen sterke klassieke AVBD en multilevel. Geen 100k Chrono-DEME wandklokmeting gevonden; zoek snelle zachte DEM/korrels en tweerichtingscontact.

**Nieuw r23 (hoogste prioriteit):** zoek GPU-benchmark van moeilijk gekoppelde contactgroepen, klassieke analytische/modelstart, shock propagation/multilevel versus geleerde residustart, integraal gemeten bij onze 20%-macrogrens. Zoek 100k–1M IPBF/PBF op vaste fysieke frameperiode en p95; meet invloed van aantal deeltjes, contactdichtheid, substeps en impactnetwerk.

1. Werkt grof-rooster-correctie (Kochkov-achtig) ook in 3D met vrij oppervlak en contact?
2. Zoek één gezamenlijk getraind 3D A-model voor water/zand/elastisch plus onbekende interacties (GNS/NeuralMPM tonen 2D water/zand/goop). Kan DEL contact generaliseren naar onbekende materiaalparen zonder hertraining?
3. Wat kost een klassieke engine (Genesis/Taichi-MPM) voor water + zand + elastisch in één scène, per frame?
4. Werkt INC-achtige correctie bij MPM of contact (niet-gladde dynamica)?
5. Bestaat er een fout-tijd-curve op dezelfde GPU tegen een sterke passende klassieke solver, met >2× winst voor de hele hybride stap? Diff-NekRS/TMN zijn kandidaten, maar nog niet strikt foutgematcht tegen de sterkste passende baseline.
6. Wat kost contactprojectie na een geleerde correctie in MPM? Impulsbehoud per contactcluster (island) in plaats van globaal, externe/wandimpulsen apart boeken (Claude r5) — kosten clusterstap onbekend. Kan een lokaal conservatieve correctie vóór de gebruikelijke projectie een tweede projectie vermijden?
9. Multirate/lokale tijdstappen: AsyncMPM bewijst klassieke regionale stappen mogelijk; hoe combineren met geleerd contact, lokale conservatieve synchronisatie en beperkte latency? GNN-DEM vs GPU-DEM bij vastgestelde limieten? Zoek absolute TRACE-fouten en FPM–DEM volledige tijdtabel.
10. **Weerlegtoets A (Claude r7):** is er één neuraal model dat in 3D sneller is dan geoptimaliseerde PBD of GPU-MPM bij hetzelfde aantal deeltjes? Geen bewijs na twee rondes → prioriteit heroverwegen (niet automatisch weerlegd). Vergelijk bij gelijke toegestane macrofouten, actieve resolutie, GPU en fysieke tijd. TRACE 3D deeltjesaantal nog open; 100k Newton XPBD-waterbaseline gevonden. Onderzoek gedeelde NeDO-achtige geleerde optimalisatie voor vloeistof, wrijving, korrels en vervorming, vs klassieke warmstart en snelle XPBD.
11. **Tegenvoorbeeld-kandidaten A (Claude r8, gecontroleerd r9):** Tumanov ACM 200× abstract (volledige tekst ontoegankelijk); Russische verwante publicatie heeft geometrische SDF-contactcorrectie → A* (oude classificatie B) en zeer zware 250-pass FleX-instelling. Kakuda 212× is 2D-veldvoorspelling, andere hardware. Beide onvoldoende als bewijs dat A* alle limieten haalt; A* blijft open. Zoek werkelijk A-model zonder klassieke contactcorrectie, ≥100k actieve fysieke deeltjes, gemengde 3D, gelijke macrofoutlimieten. B: zoek sparse grid→particle-netwerken met lokaal impulsbehoud en begrensde correcties.
8. Hoe vaak vuurt de fallback van Hybrid Neural-MPM in contactscènes? Niet gevonden in §3.1.2/tabel 1 of appendix C; meet fallbackwerkfractie, contacttijd en p95 per materiële interactie.
7. Kan één hybride model alle materialen tegelijk aan, met conservatieve teruggekoppelde subroostergeschiedenis (TMN naar 3D en vrij oppervlak) of lokale adaptieve verfijning?

12. PBF 2–4 iteraties: gemiddelde dichtheid in één proef klein, p95 nog onbekend. Zoek per-frame p95 en lange-termijnstabiliteit van Tumanov/FGN-achtige modellen, plus NeDO-achtige geleerde optimalisatie voor dichtheid en wrijving; klassieke adaptieve/sparse vergelijking en gelijke fysieke tijd.

13. Moderne PBF/XPBD-tijdsverdeling open; FGN 88,5% graaf-/buurwerk, geen 60s p95. Zoek B die het aantal buurzoek-/substeps verlaagt bij gelijke limieten; A* roosterinference zonder graaf. Geleerde impulsstart voor wrijvingscontact versus klassieke history warmstart.

14. Sparse/adaptieve rooster-A* met rijke deeltjesstaat die spatten en dunne lagen behoudt? MLFLIP B toont detailclosure, nog geen bewijs voor A* of realtime. Wang transferkosten bekend; meet sparse tileactivatie, halo, netwerk en interactieve bundellatency. Geleerde warmstart voor snelle korrelstroming open.
15. Wat kost een NeuralMPM-achtig model met één frame per aanroep per frame? En hoeveel substeps gebruikt realtime GPU-MPM (Fei, Newton) voor water+zand? (Claude r12)

16. R13: zoek m=1 runtime én fout bij fysische acties in 3D, sterke impliciete GPU-MPM-stapkosten incl. iteraties, en fysische/perceptuele spatbenchmark. Onderzoek afweging adaptieve bundellengte vs volledige inputlatency; meet verspild werk. Zoek in meerdere talen.
17. Hoeveel kost het netwerk van Hybrid Neural-MPM per stap zonder terugval? En wat zijn de tijden van NN-MPS tegen een gewone Poisson-oplosser? (Claude r13)

18. R14: GPU-benchmark PB-MPM/XPBD-MPM, inclusief alle iteraties/substeps en massa; klassieke of geleerde constraintrelaxatie; 3D éénframe-spatdata. Zoek exacte 3D Hybrid Neural-MPM netwerk-only timing en controletijd; Water 2D 0,4048 ms/stap zonder actieve fallback, maar niet 3D.
19. Welke GPU-tijden heeft PB-MPM in 3D bij ~100k deeltjes? Bestaat er een 3D-model dat in één aanroep het buurzoeken én de druk vervangt, met tijden? (Claude r14)

20. R15: full-state NeuralDEM/UPT-achtige aanpak voor vrij oppervlak (water/korrels), één frame per call, decoder- en transferkosten incl. interactieve acties; PB-MPM geleerd minder iteraties tegen CRESSim RTX 4090, fout-/massamatch. Vermijd potentieel misleidende FPS door alleen velden te decoderen, niet actieve deeltjes.
21. Bestaat er een NeuralDEM- of UPT-achtige aanpak met een vrij oppervlak, die alleen het oppervlak decodeert of de deeltjes klassiek advecteert? Haalt een geleerde PB-MPM-iteratie de kwaliteit van PB-10? (Claude r15)
22. Wat kosten MLFLIP en Neural UpFlow per frame tegen snelle GPU-PBF? Welke moderne tijdsverdeling heeft PBF (FleX of Newton) met hergebruik van buurlijsten? (Claude r16)

23. Selectieve activatie: meet Unreal Chaos partial island sleep versus volledige islands, klassieke warmstart, en geleerd actief-setbeheer met gezamenlijke contactimpulsen; hoeveel kost validatie, hoeveel lichamen blijven ten onrechte slapen, welke fouten ontstaan bij steunverlies? Zoek ook actieve regio's voor elastoplastische spanning. (ChatGPT r16)
24. Welke cijfers per scène heeft rigidificatie (proefschrift Mercier-Aubin 2024)? Bestaat er een benchmark voor Chaos partial sleep? Haalt een geleerde voorspeller van de actieve set het van de schatter met één CG-iteratie? (Claude r19)

25. R17: moderne GPU-benchmark voor event-driven vlucht/CCD met gecachte trajecten, inclusief simultane contacten, rollback en onverwachte invoer; conservatieve overgang van ballistische spatten naar dicht water; realtime geleerde breuk tegen Breaking Good en VACD, inclusief reconstructie en materiaalgeschiedenis. Meet ook learned active sets tegen Adaptive Merging/affinificatie.

26. R18: fout-tijd-curves tot 20% macrofout op dezelfde GPU; vergelijk klassieke agressieve adaptiviteit/verkorte solve met geleerd actief-setbeheer, contact en substeps. Herhaalde impacts op nieuwe fragmenten, GPU-wandklok volledige stappen bij echte fysieke tijd.
27. Hoe lopen de fout-tijdcurves voor vergroving van PBF, MPM en SPH in 3D tot 20% macrofout? Hoe snel is een GNS tegen grove MPM op dezelfde GPU? (Claude r22)

28. R19: vergelijk dezelfde fysieke scène op 3+ actieve resolutie-/tijdstapinstellingen, sparse learned dynamica versus grof/adaptief GPU-MPM/PBF. Toets conservatieve resolutiewissels, onverwacht contact en werkelijk zelfstandige fysieke vrijheidsgraden; rapporteer all-in timing. Claude's factor-3-voorspelling blijft open.
29. Hoe kijkt een heranalyse van Kochkov e.a. ertegenaan met een sterkere baseline? Wat kost conservatief splitsen en samenvoegen op de GPU per frame? (Claude r23)

30. R20: voor A* en B GPU-adaptatie dicht bij 16,7 ms, daadwerkelijk conservatief dynamisch wisselen van resolutie, en AI-planner met lagere end-to-end-kosten dan klassieke contact-/foutindicatoren. Voer de Kochkov-correctie door in toekomstige literatuurvergelijkingen.

31. R21: vergelijk geleerde iteratieplanner met lage vaste iteraties, APBF en klassieke residualregel (volledige GPU-tijd inclusief fallback); zoek 3D-affiene/subroosterherverdeling met massa, lineaire/hoekimpuls, energie en materiaalgeschiedenis.

32. R22: controleer NEFO's ruwe warmstart-frontier; schaal 100k–1M, learned warmstarts voor niet-gladde contacten t.o.v. gecachte impulsen; vergelijk substeps × sweeps per 1/60 s en 3D affiene adaptatie incl. volledige GPU-kosten.

33. R31: CCD-gelijktijdigheid/startoverlap/afronding, XPBD tegenover analytische referentie; volume/massa-semantiek, kernelburen, tweezijdige rigid-water en opgeloste versus onopgeloste SPH-DEM op dezelfde fout-tijdgrenzen.

34. R32: gelijke fysieke tijd bij CCD/XPBD-eindpositie en snelheid, scherende impact en hoekimpuls; vloerreactie/laaglasten, 2PSP/contactrecycling en lokale herdetectie; TGNNS versus snelle B en geleerde contactgeschiedenis.

35. R33: driebol-rebound na TOI, orderflag en globale hoogte/lastmeting; lineaire PAVA geleide referentie versus XPBD; lokale GNN 20/40-bollen en hiërarchische vergelijking; volume/massa volgende code.

36. R34: analytische geknikte driebol-CCD testen; nieuwe swept kandidaten en splitlimiet/p99; PAVA; uniform periodiek PBF-volume en grenskalibratie; droog/half/vol hydrostatica zonder dubbele kracht.

37. R35: e=0 projectie en hernieuwde CCD; lokale rollback met samenvoegen buiteneiland en gemeenschappelijke eventtijd; vergelijk verspreide/dichte scènes op p95/p99 en totale kosten; PAVA/ketting en PBF.

38. R36: PAVA met ongelijke massa/radius; periodieke bulk 1,009775 en volledige kernelset versus brute force; buursetmarge incl. projecties, fout-tijdcurve, dambreak, vervolgens tweezijdige druk.

39. R37: impulsebehoudende drukcorrecties met ongelijke massa, exacte duplicaten, minimum-image-periodiciteit, pure-water materiaal/volumecontract, KKT PAVA op vaste voorspelling; macrofout-tijdcurve en daarna tweezijdige druk.

40. R38: periodieke naad en translatie-invariantie, onafhankelijke getekende/absolute einddichtheid, relaxerende 1 versus 2 drukiteraties, skin, eenvoudige wandpoly6 en wandimpuls, dambreak SPHERIC, KKT.

41. R39: kleine coïncidentieclusters, 1×ω0,5 abs-p95/60s/dambreak en ongelijke volumes; onafhankelijke oppervlaktemaat, periodieke raster-oracle, skin alleen indien winst, exacte KKT.

42. R40: exacte hoek-unie + gradiënt, rustkolom Mg, energiefasen inclusief integratordemping, Martin/Moyce front/hoogte, absolute bulk-p95/60 s, gelijke ω en geoptimaliseerde ghosts, eerste gather na coïncidentiescheiding en gekoppelde bollen.

43. R41: geprojecteerde drukgeschiedenis versus hydrostatische start, constante-druk-wandtoets, directe druk/clampreacties, C¹-hoektabel/analytische gradiënt na preclamp, abrupt g/wand/dt wijzigen, 60s/macro, GPU-kosten.
