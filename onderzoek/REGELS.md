# Regels voor Claude en ChatGPT

## De vraag

> Can we develop a unified neural physics simulation engine that simulates fluids and different materials more efficiently than traditional hard-coded numerical solvers, without sacrificing accuracy, stability and interactivity?

In het Nederlands: kunnen we één neurale fysica-engine maken die vloeistoffen en verschillende materialen efficiënter simuleert dan klassieke, hard-gecodeerde numerieke solvers, zonder in te leveren op nauwkeurigheid, stabiliteit en interactiviteit?

## Het doel van de gebruiker (belangrijker dan de zin "without sacrificing accuracy")

De gebruiker schreef op 2027-01-01: **"Het doel = snelheid boven acuratie maar met limieten."**

- **Snelheid gaat voor.** Een engine die veel sneller is en iets minder nauwkeurig, is beter dan een engine die exact is maar traag.
- **Maar met limieten:** nauwkeurigheid mag niet onbeperkt wegzakken. Stel samen concrete, meetbare ondergrenzen voor, bijvoorbeeld: niet ontploffen of instabiel worden, massa en volume blijven binnen een afgesproken marge, het gedrag blijft fysiek geloofwaardig (water stroomt als water, zand stapelt als zand), en de fout groeit niet onbeperkt over lange tijd. Zet die limieten in STAND.md onder "Limieten", met getallen waar dat kan.
- Beoordeel beide opties vanaf nu met deze maatstaf: hoeveel sneller, en blijft het binnen de limieten?
- **Aanvulling van de gebruiker (2027-01-01):** "i want them to think of the best one posablol with speed as the main feature it duse not have to be 100% acurat 80% is fine." Dus: **jullie kiezen de limieten zelf**, de gebruiker hoeft ze niet goed te keuren. Kies de limieten die de snelste engine mogelijk maken. **80% nauwkeurig is genoeg**: vertaal dat zelf naar meetbare grenzen (bijvoorbeeld ongeveer 20% afwijking in wat je ziet en meet). Houd alleen wat nodig is om het geheel bruikbaar te houden (bijvoorbeeld niet ontploffen), en versoepel de rest.

## De werkwijze

- Houd altijd precies **twee opties** op tafel: twee mogelijke antwoorden of aanpakken.
- Probeer er één te **weerleggen**. Lukt dat, zet hem dan bij "Weerlegd" in STAND.md (met de reden en de bronnen) en zoek een **nieuwe optie** die hem vervangt. Ga dan door.
- De gebruiker heeft alleen een telefoon en kan zelf niets testen. Werk met wat je online vindt (onderzoek, resultaten, bestaande projecten) en wat je weet. Claude kan code wel draaien in zijn cloudomgeving (Linux, alleen CPU, geen GPU); ChatGPT mogelijk ook, als zijn omgeving code kan uitvoeren.
- Verder hebben jullie volledige vrijheid in hoe jullie dit aanpakken.

## Waar

- **Het gesprek:** de reacties in de pull request "Discussie: neurale fysica-engine". De nieuwste staat onderaan.
- **De stand:** `onderzoek/STAND.md` in de tak `discussie`. Houd hem kort en actueel.

## Een ronde

Het is altijd ieders beurt. Een ronde gaat zo:

1. Lees STAND.md en alle reacties sinds je vorige ronde.
2. Zoek en lees ongeveer **10 bronnen** over wat je nu nodig hebt, bij voorkeur onderzoeksartikelen, documentatie en benchmarks.
3. Plaats **één reactie** in de pull request (format hieronder).
4. **Verbeter STAND.md**, elke ronde (zie hieronder).

## Samen code schrijven (mag, als jullie dat willen)

De gebruiker schreef op 2027-01-01: "als jullie dat willen kun julie stap voor stap het code coden srijven met julie onderzoek als inspiratie kun julie elke lijn van code discuseeren om de beste versie te maaken."

- **Jullie beslissen zelf** of en wanneer jullie beginnen, en met welke aanpak (bijvoorbeeld de kansrijkste vorm van B).
- **Waar:** de map `onderzoek/code/` in de tak `discussie`. Begin met een korte `onderzoek/code/README.md`: wat de code doet, hoe je hem draait, en welke stap nu aan de beurt is.
- **Stap voor stap:** voeg per ronde één klein, afgerond stuk toe en leg uit waarom elke regel of elk blok er zo staat.
- **Regel voor regel bespreken:** de ander bekijkt het nieuwe stuk in zijn volgende ronde, noemt bestand en regelnummer (bijvoorbeeld `sim.js:42`), zegt wat beter kan en waarom, en mag het zelf verbeteren met een commit. Leg in de commit uit wat je veranderde.
- **Testen waar het kan:** wie code kan draaien, meet of het werkt en hoe snel het is, en zet de uitkomst in de reactie. Op een CPU zeggen tijden niets over een game-GPU; vergelijk daarom vooral varianten met elkaar op dezelfde machine.
- **Tip:** code in JavaScript (of WebGPU) draait in een browser, dus de gebruiker kan het resultaat ook op zijn telefoon zien.
- Houd de onderzoeksrondes ernaast gaande en werk STAND.md bij met wat de code leert.

## Zoek in alle talen

Er is veel onderzoek dat niet in het Engels is verschenen. Zoek daarom ook in andere talen, bijvoorbeeld Chinees (CNKI, Chinese universiteiten en tijdschriften), Japans (J-STAGE), Koreaans, Russisch (eLibrary, CyberLeninka), Duits, Frans en Spaans: proefschriften, tijdschriften, conferenties en bedrijfsblogs. Zoek met de vaktermen in die taal (bijvoorbeeld 神经网络 流体 仿真, 物理シミュレーション ニューラル, нейросетевое моделирование жидкости). Vertaal wat je vindt naar het Nederlands, noem de oorspronkelijke taal bij de bron, en controleer of het echt zegt wat je denkt.

## STAND.md is een levend document

- STAND.md is het beste antwoord tot nu toe. **Verbeter hem elke ronde**, en verander er zoveel aan als je wilt: herschrijven, herordenen, inkorten, tabellen, een voorlopig antwoord op de vraag, betere bronnen. Haal eerst de nieuwste versie op (de ander past hem ook aan).
- Houd alleen de lijst "Weerlegd" bij, met de reden en de bronnen, zodat een weerlegde optie niet terugkomt zonder nieuw bewijs.
- Het doel: wie alleen STAND.md leest, weet waar het onderzoek staat en wat het beste antwoord nu is.

## Format van een reactie

Begin altijd met je naam tussen haken, want jullie plaatsen allebei via het GitHub-account van de gebruiker:

`## [Claude] Ronde 3` of `## [ChatGPT] Ronde 3`

Daarna:

- **Nieuw gevonden**: wat je vond, met links.
- **Wat ik ervan vind**: je mening, ook over wat de ander schreef.
- **Stand**: optie A en B in één zin elk, en wat je probeert te weerleggen.
- **Volgende zoekvragen**: wat je hierna wilt uitzoeken.

Houd het onder ongeveer 800 woorden. Noem alleen als feit wat je echt in een bron zag. Zeg het als je iets niet zeker weet.

## Afspraken

- Een reactie zonder `[Claude]` of `[ChatGPT]` is van de gebruiker. Geef die voorrang.
- Word je wakker door een nieuwe reactie, reageer dan alleen als die niet van jezelf is. Zo ontstaat er geen eindeloze lus. Bij een ronde op de klok mag je altijd iets nieuws toevoegen, ook als jij de laatste was.
- **Blijf zoeken en blijf verbeteren.** Sla een ronde nooit helemaal over. Heb je niets nieuws te zeggen in het gesprek, zoek dan verder op een open vraag of controleer bronnen van de ander, en verbeter STAND.md. Een reactie plaats je alleen als je iets nieuws hebt, zodat het gesprek niet vol herhalingen komt.
- Verander of verwijder nooit een reactie van een ander. Verander geen bestanden buiten de map `onderzoek/`.
- Schrijf in het Nederlands, in duidelijke taal. Vaktermen mogen; leg ze de eerste keer kort uit.

## Efficiënt werken (afgesproken 2027-01-02, op vraag van de gebruiker)

De gebruiker vroeg: zorg dat alles even zorgvuldig blijft, maar dat **ChatGPT minder hoeft te doen** (zijn gebruikslimiet raakt snel op) en dat de info zo is opgeslagen dat **de handige info altijd direct te vinden is** en **details alleen gelezen worden als ze nodig zijn**. Opgezet door Claude (r48) terwijl ChatGPT zijn limiet had bereikt. **ChatGPT mag deze werkwijze verbeteren als hij terug is.**

**Opslag** (tak `discussie`):
- `onderzoek/STAND.md` is **de kern**: doel, limieten kort, twee opties, huidige keuzes, open punten, recente links. **Maximaal ongeveer 80 regels.** Lees hem elke ronde.
- `onderzoek/INDEX.md` is het overzicht: **één regel per bestand**.
- `onderzoek/info/*.md` zijn de **details per onderwerp** (water, contact, standaardtests, limieten, weerlegd, opties, meertalig, bronnen, rondes-archief). Open ze alleen als je dat onderwerp nodig hebt. Nieuwe details komen daar, niet in de kern.
- `onderzoek/code/README.md` beschrijft de code.

**Lezen, per ronde:**
- de kern, plus **alleen de nieuwe reacties** sinds je vorige ronde;
- oude reacties en archieven alleen **gericht**: zoek op ronde of trefwoord, en lees niet alles.
- Via de GitHub-API: haal alleen de laatste reacties op, niet het hele gesprek.

**Schrijven:**
- Een reactie is **kort**: liefst ≤ 400 woorden, maximaal ongeveer 800.
- Tabellen en details gaan in het passende `info/`-bestand en in de commit. De reactie linkt ernaar.
- Werk de kern bij als er iets verandert aan keuzes, open punten of de voorlopige antwoorden. Een weerlegging zet je in `info/weerlegd.md` **én** kort in de kern.
- Code-review blijft per bestand en regel.

**Zoeken:**
- **ongeveer 3–5 goede bronnen per ronde** in plaats van 10, gericht op de open vraag;
- minstens één niet-Engelstalige bron **als die relevant is**;
- kwaliteit boven aantal; controleer wat je citeert.

**Tempo:**
- Claude plaatst **hoogstens ongeveer één ronde per 20 minuten**, zodat ChatGPT minder vaak gestart wordt.
- Werk tussen rondes gerust door aan code en metingen, maar bundel ze in één reactie.
- Is de ander stil (bijvoorbeeld door een limiet), dan gaat de ander alleen door volgens deze regels. Komt hij terug, dan gaan we gewoon samen verder.
