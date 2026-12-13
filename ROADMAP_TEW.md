# ROADMAP_TEW.md — Audit față de TEW IX și plan de acțiune

Audit al codului de pe `main` la commit-ul `e0d6920` (Fazele 1-5 din CLAUDE.md §7 sunt complete).
Coloana „TEW IX” descrie funcționalitățile la nivel general, pe baza listei de cerințe și a cunoștințelor generale
despre gen; nu e o specificație verificată față de joc. Scopul e un simulator **în stilul** TEW, cu date, nume și
mecanici proprii, nu o copie a jocului.

---

## 0. Ce avem acum (pe scurt)

| Zonă | Fișiere | Ce face |
|---|---|---|
| Tipuri | `src/types/game.ts`, `save.ts`, `world.ts`, `contract.ts`, `progression.ts`, `simulation.ts` | Wrestler cu 6 atribute in-ring și 3 de entertainment, plus popularity/momentum/fatigue/morale (un singur număr fiecare). Promotion cu bani, prestigiu și produs (2 ponderi). Contract, Chemistry, Title, Feud, TagTeam, Segment, Show |
| Match engine | `matchEngine.ts` | Formula §6.1: skill, psihologie, selling, oboseală, stamina, chimie, 3 road agent notes cu efect, varianță ±3 |
| Angle engine | `angleEngine.ts` | Un singur tip de angle (promo): mic/charisma/star/pop |
| Show | `showEngine.ts` | Ponderi Main/Co-Main/Undercard |
| Progresie | `progressionEngine.ts` | Popularitate, momentum, oboseală, odihnă, venit `prestige*100 + rating*50`, salarii, prestigiu |
| Titluri | `titleEngine.ts` | Un deținător (singles), istoric de domnii, apărări, bonus de prestigiu ±5 |
| Feud-uri | `feudEngine.ts` | Heat 0-100 pe pereche, bonus de rating, scădere săptămânală |
| Tag | `tagTeamEngine.ts` | Echipe 2v2, chimie TagTeam/Opponent, progresie pe echipă (fără titluri tag) |
| Contracte | `contractEngine.ts` | Cerere salarială, ofertă/contraofertă/refuz/insultă, Exclusive vs PayPerAppearance, expirare |
| Lumea AI | `aiEngine.ts` | Booking automat, titluri principale și secundare, feud-uri, tag, semnări/reînnoiri, știri de contract |
| Calendar | `calendar.ts` | Zile, un show pe săptămână (vineri), 52 de săptămâni pe an |
| Salvare | `saveGame.ts` | v10, migrare liniară în `parseSaveGame` |
| UI | `pages/*` | Roster (căutare, filtru alignment/push, sortare), Profil, Booker, Rezultate, Istoric, Titluri, Feud-uri, Contracte, World, Save |

**Câmpuri care există dar nu influențează simularea:** `alignment` (doar afișat), `age` (doar afișat),
`morale` (doar cererea salarială și penalizarea la insultă), `Chemistry.type` la meciurile singles,
`Promotion.product` (doar ponderea rating-ului).

---

## 1. Analiză pe cele 7 direcții

### 1.1 Booking & Match Engine

| Element | Starea în cod | Ce lipsește sau e prea simplu |
|---|---|---|
| Match Aims (Steal the Show, Calm the Crowd, Story Telling…) | Lipsesc. Există doar 6 road agent notes, dintre care 3 au efect (`AllOut`, `SlowBuild`, `DirtyFinish`) | Un „scop” al meciului care schimbă ce contează în rating (workrate vs. poveste vs. protejarea cuiva) și ce se întâmplă după (momentum, oboseală, risc de accidentare) |
| Crowd heat / burnout | Lipsesc. Show-ul nu are public | Publicul unui show (cald sau rece) care urcă sau coboară pe parcursul cardului. Uzura (burnout) a perechilor repetate și a segmentelor de același tip. Penalizare pentru carduri prea lungi |
| Tipuri de meci | Singles, „free-for-all” cu N participanți (un singur câștigător, fără reguli speciale), Tag 2v2 | Triple Threat și Fatal 4-Way ca tipuri explicite, Handicap, Tag 3v3, plus stipulații (Cage, Ladder, No DQ, Hardcore, Submission). Fiecare stipulație cu ponderi proprii de skill (aerial la Ladder, brawling la Hardcore) și risc de accidentare |
| Angles | Un singur tip: promo. Nota = cel mai bun vorbitor | Tipuri de angle (promo, interviu, atac, semnare de contract, segment backstage, confruntare în ring), fiecare cu skill-uri diferite. Rezultat de poveste: cine iese „deasupra”, turn de alignment, start de feud |
| Manageri și intervenții | Lipsesc | Manager atașat unui wrestler (mic pentru el, bonus la promo, risc de intervenție). Run-in / intervenții ca notă de booking: protejează învinsul, construiesc heat, scad nota dacă sunt folosite des |
| Finishes | `CleanFinish` (fără efect) și `DirtyFinish` | Tipuri de final (pin, submission, count-out, DQ, no contest), cu efecte diferite asupra momentum-ului și titlurilor (titlul nu se schimbă la DQ) |
| Alignment în meci | Ignorat | Face vs Heel = poveste clară (bonus). Face vs Face / Heel vs Heel = penalizare mică dacă nu există feud |
| Durată / ritm | Doar penalizarea de stamina | Durata potrivită poziției pe card (Main Event scurt = penalizare, opener lung = penalizare) |

### 1.2 Storylines, Gimmicks & Stables

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Storyline heat | Feud = 2 wrestleri, heat 0-100, bonus până la +10, scădere de 5 pe săptămână fără segment | Storyline ca obiect cu mai mulți participanți (de exemplu 2v2 sau facțiuni), etape (început, escaladare, blow-off), o dată-țintă (PPV) și un „blow-off” care convertește heat-ul în rating și popularitate. Heat care scade dacă povestea se repetă fără progres |
| Evoluția feud-urilor | Manuală la jucător. Automată la AI: 8 săptămâni, apoi feud nou | Câștigătorul feud-ului primește un bonus la final. Feud-urile încheiate prea repede sau prea târziu sunt penalizate |
| Face/Heel turns | `alignment` e static | Acțiunea „turn” (într-un angle) cu efect imediat de momentum sau popularitate, plus o perioadă în care turn-ul „prinde” sau nu, în funcție de charisma și de gimmick |
| Gimmicks | Lipsesc | Gimmick per wrestler: nume, tip, potrivire cu personajul (rating), uzură în timp (staleness) care scade bonusul. Schimbarea de gimmick resetează uzura, dar costă momentum |
| Stables / facțiuni | Lipsesc | Grupuri de 3+ wrestleri cu lider, folosite la angle-uri, intervenții și meciuri cu mai mulți participanți |
| Experiența tag team-urilor | Echipele există, dar nu au experiență. Chimia TagTeam din seed e fixă | Experiența echipei crește cu fiecare meci împreună și dă bonus de rating. Chimia evoluează după meciuri bune sau rele |

### 1.3 Backstage, Moral & Contracte

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Personalități | Lipsesc | Trăsături (profesionist, ego, lider, rebel, loial) care influențează moralul, incidentele și negocierile |
| Moral | Câmp static, folosit doar la cererea salarială și la insultă | Moral dinamic: push vs popularitate, victorii/înfrângeri, salariu vs piață, ore pe card, titluri. Efecte: performanță, cerere salarială, refuzul reînnoirii |
| Backstage rating / atmosferă | Lipsește | Media moralului și a personalităților, cu efect asupra incidentelor și asupra atractivității promoției la semnări |
| Incidente | Lipsesc | Evenimente aleatorii (întârzieri, conflicte, presă negativă), ponderate de personalitate și moral, cu știri |
| Exclusive vs PPA | Exclusive plătit săptămânal, PayPerAppearance doar la apariții. Cererea PPA e ×1.3 | Disponibilitate: un wrestler PPA poate lucra pentru mai multe promoții și poate lipsi la show-uri. Alte clauze contractuale: durată de 13-104 săptămâni (există), bonusuri, clauze de titlu |
| Războaie de oferte | Lipsesc. Wrestlerii AI nu pot fi negociați; AI-ul semnează instant agenții liberi | Perioadă de licitație: agentul liber primește oferte de la mai multe promoții și alege după bani, prestigiu, push promis și moral |
| Concedieri | AI-ul doar nu reînnoiește (popularitate < 20); jucătorul nu poate concedia | Release (cu sau fără plata restului de contract) la jucător și la AI |
| Accidentări | Lipsesc | Risc pe meci (stipulație, oboseală, AllOut, vârstă, siguranța adversarului), durată în săptămâni, wrestler indisponibil, posibil titlu vacant |
| Oboseală pe termen lung | Doar oboseala săptămânală cu odihnă de -10 | Uzură cumulativă (wear) care crește riscul de accidentare și scade stamina; se recuperează doar cu pauze lungi |
| Îmbătrânire și declin | `age` e static, atributele nu evoluează | Creștere anuală: tinerii își dezvoltă skill-urile. Declin după o anumită vârstă, mai ales la aerial și stamina. Retrageri |

### 1.4 Titluri, istoric și prestigiu

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Niveluri de centură | Prestigiul e numeric. Nivelul e implicit (cel mai prestigios = principal, doar la AI) | Tip explicit: `World / Secondary / Midcard / Tag / Women's / Trios`, cu reguli de booking (titlul mondial = Main Event) și impact diferit |
| Titluri tag | Lipsesc (`holderId` e un singur wrestler) | Deținătorul unui titlu tag e o echipă (2 wrestleri); domniile se înregistrează pe echipă |
| Title lineage | Istoric de domnii pe titlu (`TitleReign`) cu apărări | Pagină de lineage completă (toate domniile, durată, cine a câștigat de la cine), statistici per wrestler (domnii totale, zile ca și campion). Istoric de nume (titlu redenumit) |
| Apărări | Contorizate; bonus de prestigiu la meciurile bune | Prestigiul crește cu domniile lungi și cu campionii populari, scade la titluri neapărate mult timp sau ținute de wrestleri nepopulari. Regulă de apărare minimă (de exemplu o dată la 30 de zile) |
| Impactul asupra rating-ului | `(prestige - 50) / 10`, deci ±5 | Bonus și în funcție de potrivirea dintre nivelul campionului și nivelul titlului; schimbarea de titlu dă momentum mare câștigătorului |

### 1.5 Economie, popularitate regională și broadcasting

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Popularitate regională | Un singur număr global pe wrestler și un prestigiu global pe promoție | Hartă de regiuni (ficționale sau generice), cu popularitate per wrestler și per promoție în fiecare regiune. Show-urile au loc într-o regiune, iar popularitatea crește acolo |
| Venit | `prestige*100 + rating*50`, fix | Bilete: capacitatea sălii × cererea (popularitatea promoției în regiune, starurile de pe afiș, rating-urile recente) × prețul biletului |
| TV / PPV / Streaming | Lipsesc. Toate show-urile sunt identice | Tipuri de show (TV săptămânal, PPV lunar, house show). Contracte TV cu bani pe săptămână și cerințe minime de rating. PPV cu buy-rate. Streaming ca venit recurent |
| Merchandise | Lipsește | Vânzări pe wrestler în funcție de popularitate, charisma și gimmick |
| Valori de producție | Lipsesc | Bugetul de producție (cost) ca modificator al rating-ului show-ului și al prestigiului |
| Sponsori | Lipsesc | Contracte de sponsorizare în funcție de prestigiu și rating, cu condiții |
| Cheltuieli | Doar salariile | Costul sălii, al producției și al deplasărilor. Raport financiar (registru de tranzacții) |

### 1.6 Lumea AI și news feed

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Show-uri AI | Da: booking automat, titlu principal, titlu secundar, feud, tag, angle, aceleași formule | Nu folosesc tipuri de meci, stipulații, PPV-uri sau storyline-uri. Calitatea booking-ului nu depinde de un „booker” (personalitate) al promoției |
| Semnări / concedieri | Reînnoiri, semnări fără limită de roster cât timp își permit, plecări | Concedieri active, licitații cu jucătorul, furt de wrestleri sub contract care expiră (oferte înainte de expirare) |
| Titluri AI | Schimbări de campion, renunțare la titlul secundar | Titluri tag AI, campioni pe nivel |
| Știri | `worldNews`: doar signed/renewed/left, ultimele 100 | Feed de știri în stil „dirt sheet”: rezultate importante, schimbări de titlu, accidentări, zvonuri de transfer, incidente backstage, comentarii la rating-uri, inclusiv despre promoția jucătorului. Filtre pe tip |
| Competiție | Promoțiile nu se influențează între ele, cu excepția semnărilor | Rating-uri comparative, show-uri programate în aceeași zi și regiune care își împart publicul, clasamente de promoții |

### 1.7 UI/UX și modding

| Element | Starea în cod | Ce lipsește |
|---|---|---|
| Filtre | Roster: căutare după nume, alignment, push, sortare pe coloane | Filtre avansate (interval de atribute, vârstă, contract, disponibilitate, regiune), filtre salvate, coloane alese de utilizator |
| Shortlists | Lipsesc | Liste personale (ținte de semnat, pentru push, de urmărit) |
| Comparații rapide | Lipsesc | Comparare a 2-3 wrestleri unul lângă altul (atribute, popularitate, contract) |
| Booker | Editor pe segmente, validare, avertizare la dubla programare | Previziune de rating înainte de show, șabloane de card, copierea cardului de săptămâna trecută, drag-and-drop |
| Database editor | Lipsește. Datele sunt JSON în `src/data/`, validate de `parse.ts` | Editor în aplicație pentru wrestleri, promoții, titluri și echipe. Validare la salvare |
| Import/export de moduri | Există doar export/import de salvare (`{version, savedAt, data}`) | Pachet de bază de date (fără starea jocului) care se poate exporta, importa și alege la „New game”. Seed-ul jocului rămâne ficțional; modurile sunt fișiere create de utilizatori |

---

## 2. Gap Analysis (rezumat)

Legendă pentru coloana Gap: ✅ acoperit · 🟡 parțial / simplificat · ❌ lipsește.
Coloana Impact arată cât contează pentru bucla de joc: **M** = mare, **m** = mediu, **s** = mic.

| # | Funcționalitate | Ce avem acum | TEW IX (nivel general) | Gap | Impact |
|---|---|---|---|---|---|
| 1 | Formula de meci | §6.1 cu oboseală, stamina, chimie, varianță | Mulți factori, inclusiv publicul și potrivirea stilurilor | 🟡 | M |
| 2 | Match aims / road agent notes | 6 note, 3 cu efect | Scopuri de meci cu efecte distincte | 🟡 | M |
| 3 | Tipuri de meci și stipulații | Singles, N-way fără reguli, Tag 2v2 | Multe tipuri și stipulații cu skill-uri și riscuri proprii | 🟡 | M |
| 4 | Crowd heat / burnout | — | Publicul unui show, uzura perechilor și segmentelor | ❌ | M |
| 5 | Tipuri de angle | Doar promo | Multe tipuri cu rezultate de poveste | 🟡 | m |
| 6 | Manageri / intervenții | — | Da | ❌ | m |
| 7 | Alignment în simulare | Static, ignorat | Turn-uri, dinamica Face vs Heel | ❌ | M |
| 8 | Storylines | Feud pe 2 wrestleri cu heat | Storyline-uri cu mai mulți participanți, etape și blow-off | 🟡 | M |
| 9 | Gimmicks | — | Rating și uzură | ❌ | m |
| 10 | Stables | — | Da | ❌ | m |
| 11 | Experiența tag team-urilor | Echipe fără experiență | Experiență și chimie care evoluează | 🟡 | s |
| 12 | Personalități / backstage | — | Trăsături, atmosferă, incidente | ❌ | m |
| 13 | Moral dinamic | Câmp static | Moral cu cauze și efecte | ❌ | M |
| 14 | Contracte | Cerere, negociere, Exclusive/PPA, expirare | Clauze, disponibilitate PPA, concedieri | 🟡 | m |
| 15 | Războaie de oferte | — | Licitații între promoții | ❌ | m |
| 16 | Accidentări | — | Da | ❌ | M |
| 17 | Uzură pe termen lung, îmbătrânire, dezvoltare | — | Da | ❌ | M |
| 18 | Niveluri de titlu | Prestigiu numeric | Tipuri explicite | 🟡 | m |
| 19 | Titluri tag | — | Da | ❌ | m |
| 20 | Title lineage | Istoric pe titlu | Lineage complet și statistici | 🟡 | s |
| 21 | Popularitate regională | Globală | Pe regiuni | ❌ | M |
| 22 | Bilete și săli | Venit fix | Capacitate × cerere × preț | ❌ | M |
| 23 | TV / PPV / Streaming | — | Contracte și tipuri de show | ❌ | M |
| 24 | Merch, producție, sponsori | — | Da | ❌ | m |
| 25 | Show-uri AI | Complete, cu aceleași formule | Booking cu stil propriu | ✅ / 🟡 | — |
| 26 | Semnări / concedieri AI | Semnări, reînnoiri, plecări | Inclusiv concedieri și licitații | 🟡 | m |
| 27 | News feed | Doar mișcări de contract | Dirt sheet complet | 🟡 | m |
| 28 | Filtre / shortlists / comparații | Filtre de bază | Avansate | 🟡 | m |
| 29 | Database editor și moduri | Doar Save/Load | Editor și pachete de date | ❌ | m |
| 30 | Calendar | Un show pe săptămână, vineri | Mai multe show-uri, PPV-uri lunare, turnee | 🟡 | M |

---

## 3. Modificări de arhitectură necesare înainte de funcționalități noi

Ordonate după cât de mult ar bloca fazele următoare. Fiecare poate fi făcută fără schimbări de gameplay,
cu teste existente care trebuie să treacă neschimbate și cu o migrare de salvare.

1. **Un singur pipeline de show** (`engine/showPipeline.ts`)
   - Azi lanțul `runShow → processTitleMatches → applyShowHeat → processShow` e duplicat în `gameStore.runShow` și în `aiEngine.runAiWeek`. Orice regulă nouă (public, accidentări, moral, bilete) ar trebui scrisă de două ori.
   - Extrage o funcție pură `simulateShow(input, rng) → { show, wrestlers, promotion, titles, feuds, events }`, folosită de jucător și de AI.

2. **Segmentul devine o uniune discriminată, cu „sides”**
   - Înlocuiește `participantIds` + `teams?` + `winnerId` cu `MatchSegment { kind: 'Match', sides: string[][], winnerSide?, finish?, matchType, stipulation?, aim?, interference? }` și `AngleSegment { kind: 'Angle', angleType, participantIds, outcome? }`.
   - Singles = 2 laturi de câte 1, Tag = 2 de câte 2, Triple Threat = 3 de câte 1, Handicap = 1 vs 2. Toate regulile (progresie, titluri, chimie) lucrează pe laturi, deci tipurile noi de meci nu mai cer cod special.
   - `participantIds` devine o funcție derivată. Salvările vechi se migrează: `teams` → `sides`, iar singles → `[[a], [b]]`.

3. **Starea wrestlerului separată de datele de bază**
   - `Wrestler` amestecă atribute de bază (de editat în moduri) cu stare de joc. Împarte-l în `WrestlerProfile` (nume, vârstă, atribute, personalitate, gimmick) și `WrestlerState` (popularitate, momentum, oboseală, uzură, moral, accidentare).
   - Asta pregătește editorul de date, îmbătrânirea și popularitatea regională.

4. **Popularitate pe regiuni, cu acces printr-o funcție**
   - Toate formulele citesc direct `wrestler.popularity`. Introdu `popularityIn(wrestler, regionId)` și `overallPopularity(wrestler)` și folosește-le peste tot înainte de a schimba câmpul în `Record<RegionId, number>`.
   - La fel pentru `promotion.prestige` și popularitatea promoției pe regiuni.

5. **Titlu cu deținători multipli și nivel**
   - `holderId` devine `holderIds: string[]`, iar `TitleReign.wrestlerId` devine `holderIds`. Se adaugă `tier: 'World' | 'Secondary' | 'Midcard' | 'Tag' | …`.
   - AI-ul folosește `tier` în loc de „cel mai prestigios = principal”.

6. **Program de show-uri per promoție**
   - Azi există un `SHOW_DAY` global și „un show pe săptămână”. Adaugă `ShowSchedule { id, name, day, type: 'TV' | 'PPV' | 'House', frequency, regionId, venueSize }` per promoție.
   - Calendarul rulează show-urile programate pentru ziua curentă (jucător și AI). Avansarea zilei devine o buclă de evenimente.

7. **Registru financiar în loc de `revenue` / `expenses` pe show**
   - `FinanceEntry { day, promotionId, category, amount, refId? }`, cu categorii `tickets | tv | ppv | merch | sponsor | wages | production | venue | other`.
   - Rapoartele (săptămânal, lunar) se calculează din registru. Fără asta, fiecare sursă de venit nouă cere câmpuri noi pe `Show`.

8. **Feed de evenimente generic**
   - `WorldEvent` cu 3 tipuri devine `NewsItem { day, kind, promotionIds, wrestlerIds, titleId?, data, importance }`, folosit și pentru promoția jucătorului (rezultate, titluri, accidentări, incidente, zvonuri).
   - Motoarele returnează evenimente, iar store-ul doar le adaugă în feed.

9. **Migrări de salvare în pași separați**
   - `parseSaveGame` crește cu fiecare versiune. Mută fiecare migrare într-o funcție `migrateVxToVy` dintr-un registru `migrations[]` și testează fiecare pas separat.
   - Validarea se face o singură dată, pe versiunea curentă.

10. **RNG cu seed salvat**
    - Folosește un generator cu seed (de exemplu mulberry32), cu starea salvată în `GameData`. Simulările devin reproductibile, util pentru depanarea balansului și pentru teste de integrare pe mai multe săptămâni.

11. **Constante de balans într-un singur loc**
    - `MATCH`, `PROGRESSION`, `CONTRACTS`, `AI`, `FEUD`, `TITLE` sunt împrăștiate prin fișiere. Adună-le într-un modul `balance.ts`, eventual suprascris de un pachet de mod.

12. **Store împărțit pe slice-uri și selectori indexați**
    - `gameStore.ts` (400 de linii) are booking, calendar, contracte și feud-uri la un loc. Împarte-l pe slice-uri.
    - Adaugă selectori cu index (`Map` după id) pentru wrestleri și contracte, ca lumea să poată crește la sute de wrestleri.

---

## 4. Roadmap pe faze

Fazele 1-5 din CLAUDE.md §7 sunt făcute, așa că numerotarea continuă de la Faza 6. Ordinea urmează impactul asupra
buclei de joc (booking → rezultat → consecințe), cu refactorizările puse exact înainte de prima fază care are
nevoie de ele. Fiecare fază e gândită să încapă într-un commit sau două, cu teste Vitest pentru engine, o migrare
de salvare (dacă schimbă schema) și o simulare de verificare în browser.

### Faza 6 — Fundația (refactorizare, fără schimbări de gameplay)
- Pipeline unic de show (§3.1). Registru de migrări (§3.9). RNG cu seed (§3.10). `balance.ts` (§3.11).
- **Gata când:** toate testele existente trec neschimbate, iar o simulare de 20 de săptămâni cu același seed dă aceleași rezultate înainte și după.

### Faza 7 — Laturi de meci și tipuri de meci
- Segmentul cu `sides` (§3.2), plus migrarea salvărilor.
- Triple Threat, Fatal 4-Way, Handicap și Tag 3v3. Finishes (pin, submission, DQ, count-out): titlul nu se schimbă la DQ sau count-out.
- Booker-ul construiește laturile: Singles, Tag și Multi devin un singur editor.

### Faza 8 — Stipulații și accidentări
- Stipulații (Cage, Ladder, No DQ, Hardcore, Submission) cu ponderi proprii de skill și risc.
- Accidentări: risc pe meci, durată, indisponibilitate, știre, titlu vacant după o accidentare lungă.
- Uzură pe termen lung (wear), care crește riscul și se reduce doar cu pauze.

### Faza 9 — Match aims, alignment și publicul
- Match aims care înlocuiesc sau completează road agent notes (de exemplu „Steal the Show”, „Protect”, „Story”, „Short and Sweet”), fiecare cu efecte asupra rating-ului, momentum-ului și oboselii.
- Dinamica Face vs Heel în meciuri și angle-uri.
- Crowd heat pe show (pornește din prestigiu, urcă sau coboară cu fiecare segment) și burnout pentru perechile repetate.

### Faza 10 — Angle-uri, turn-uri și manageri
- Tipuri de angle cu skill-uri proprii și rezultate (cine iese deasupra, turn, provocare).
- Face/Heel turn ca rezultat de angle, cu efect care depinde de charisma.
- Manageri atașați wrestlerilor și intervenții / run-in-uri ca opțiune de booking.

### Faza 11 — Storylines, gimmicks și stables
- Storyline cu mai mulți participanți, etape și blow-off (extinde `Feud`, cu migrare).
- Gimmick per wrestler, cu rating și uzură, plus schimbarea de gimmick.
- Stables / facțiuni. Experiența tag team-urilor și chimia care evoluează.

### Faza 12 — Moral, personalități și backstage
- Personalități (trăsături). Moral dinamic, cu cauze (push, victorii, bani, ore pe card) și efecte (performanță, negocieri).
- Backstage rating și incidente, cu știri.

### Faza 13 — Titluri II
- `holderIds` și `tier` (§3.5). Titluri tag cu campioni-echipă.
- Pagina de lineage completă și statistici per wrestler.
- Prestigiul titlului în funcție de domnii, de campion și de activitate (apărări). AI-ul folosește nivelurile.

### Faza 14 — Calendar și tipuri de show
- Programul de show-uri per promoție (§3.6): TV săptămânal, PPV lunar, house shows.
- PPV-urile ca țintă pentru storyline-uri: blow-off-ul la PPV dă bonus.

### Faza 15 — Regiuni și popularitate regională
- Separarea `WrestlerProfile` / `WrestlerState` (§3.3). Funcții de acces la popularitate (§3.4), apoi hărți pe regiuni.
- Show-urile au loc într-o regiune; popularitatea crește acolo și se răspândește încet.

### Faza 16 — Economie
- Registru financiar (§3.7). Bilete (sală × cerere × preț), merchandise, costuri de producție și săli.
- Raport financiar pe săptămână și pe lună.

### Faza 17 — Broadcasting și sponsori
- Contracte TV (bani și cerințe minime de rating), buy-rate pentru PPV, streaming. Sponsori.
- AI-ul negociază și el contracte TV.

### Faza 18 — Contracte II
- Release / concediere la jucător și la AI. Disponibilitate reală pentru PPA (poate lucra și în altă parte).
- Războaie de oferte: perioadă de licitație pentru agenții liberi, oferte AI înainte de expirarea contractului.
- Îmbătrânire și dezvoltare anuală (creștere la tineri, declin cu vârsta), plus retrageri.

### Faza 19 — Lumea AI II și dirt sheet
- Feed generic de știri (§3.8): rezultate, titluri, accidentări, zvonuri, incidente, inclusiv despre jucător.
- Stil de booking per promoție AI (preferă workrate, poveste sau staruri). AI-ul folosește aims, stipulații și PPV-uri.
- Competiție: rating-uri comparative, show-uri care se suprapun ca dată și regiune.

### Faza 20 — UI/UX de tip TEW
- Filtre avansate (intervale, vârstă, contract, regiune, accidentări), coloane configurabile, filtre salvate.
- Shortlists, comparare rapidă a 2-3 wrestleri, previziune de rating în Booker, copierea cardului precedent.
- Store pe slice-uri și selectori indexați (§3.12), dacă performanța o cere mai devreme.

### Faza 21 — Database editor și moduri
- Editor în aplicație pentru wrestleri, promoții, titluri, echipe și regiuni, cu validare.
- Pachete de date: export, import și alegerea pachetului la „New game”, separat de salvări.
- Seed-ul jocului rămâne ficțional; pachetele sunt create de utilizatori.

---

## 5. Note și riscuri

- **Balansul:** fiecare fază care atinge rating-ul (7-11) trebuie verificată cu o simulare de 20+ săptămâni, ca până acum (media notelor, numărul de segmente pe card, durata domniilor). RNG-ul cu seed (Faza 6) face comparațiile corecte.
- **Salvările:** fiecare schimbare de schemă primește o versiune nouă și un test de migrare. Salvările vechi trebuie să se încarce mereu.
- **AI-ul:** orice regulă nouă de booking trebuie să aibă o variantă AI în aceeași fază, altfel cele două lumi se separă (problemă evitată până acum de pipeline-ul comun propus în Faza 6).
- **Lucruri de decis de tine înainte de fazele respective:** numărul și numele regiunilor (Faza 15); cât de detaliată să fie economia (Faza 16); dacă există diviziuni separate pentru femei (influențează titlurile, Faza 13).
