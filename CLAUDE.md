# CLAUDE.md — Wrestling Management Simulator (TEW-style)

Acest fișier definește arhitectura, regulile de cod, schema de date și formulele matematice ale proiectului. Citește-l complet înainte de a face orice modificare în cod.

---

## 1. Prezentare Generală
Un simulator de management și booking pentru pro-wrestling inspirat de **TEW IX**. Jucătorul conduce o promoție, gestionează rosterul, creează carduri de show-uri (meciuri și segmente/promo-uri), rulează simularea și urmărește evoluția popularității, oboselii, moralului și finanțelor.

---

## 2. Tech Stack
- **Framework:** React + TypeScript (Strict Mode activat)
- **Styling:** Tailwind CSS + shadcn/ui (pentru tabele, filtre, modale și formulare)
- **State Management:** Zustand (cu serializare JSON pentru Save/Load)
- **Persistență:** LocalStorage / IndexedDB (MVP), cu posibilitate de export/import `.json`
- **Testare:** Vitest (obligatoriu pentru toate funcțiile din motorul de simulare)

---

## 3. Structura Proiectului
Separarea dintre **Date**, **Motorul de Simulare** și **Interfață** este strictă:

```text
src/
├── types/          # Toate interfețele TypeScript (Wrestler, Promotion, Segment, etc.)
├── data/           # Fișiere JSON de seed (wrestleri, promoții, chimii)
├── engine/         # Funcții PURE de TypeScript (fără importuri React/UI!)
│   ├── matchEngine.ts
│   ├── angleEngine.ts
│   ├── showEngine.ts
│   ├── progressionEngine.ts
│   └── __tests__/  # Teste unitare Vitest pentru fiecare fișier din engine
├── store/          # Store-ul Zustand (starea jocului, acțiuni, Save/Load)
├── components/     # Componente UI reutilizabile (tabele, carduri, badge-uri)
└── pages/          # Ecranele principale (Roster, Booker, ShowResults, Finances)
```

---

## 4. Reguli de Cod și Constrângeri
1. **Zero logică de simulare în UI:** Componentele React doar afișează date din store și apelează acțiuni. Toate calculele stau în `src/engine/`.
2. **Funcții pure în Engine:** Funcțiile din `src/engine/` primesc date ca parametri și returnează rezultate noi, fără să modifice direct obiectele primite (immutability).
3. **Tipuri stricte:** Nu folosi `any`. Orice entitate nouă se definește întâi în `src/types/`.
4. **Teste obligatorii pentru Engine:** Ori de câte ori adaugi sau modifici o formulă în `src/engine/`, scrie sau actualizează testele unitare în `src/engine/__tests__/`.
5. **Modificări incrementale:** Implementează câte o singură funcționalitate odată. Nu rescrie fișiere întregi care nu au legătură cu task-ul curent.
6. **RNG determinist opțional:** Funcțiile care folosesc factor aleatoriu (ex: varianța meciului) trebuie să accepte un parametru opțional `rng?: () => number` (default `Math.random`) pentru a putea fi testate determinist.

---

## 5. Schema Bazei de Date (`src/types/game.ts`)

```typescript
export type Alignment = 'Face' | 'Heel' | 'Tweener';
export type PushLevel = 'Main Event' | 'Upper Midcard' | 'Midcard' | 'Opener' | 'Jobber';
export type RoadAgentNote =
  | 'AllOut'
  | 'SlowBuild'
  | 'CallInRing'
  | 'Scripted'
  | 'CleanFinish'
  | 'DirtyFinish';

export interface Wrestler {
  id: string;
  name: string;
  age: number;
  alignment: Alignment;
  push: PushLevel;

  // Atribute pe scară 0 - 100
  inRing: {
    brawling: number;
    technical: number;
    aerial: number;
    psychology: number; // Structurarea unui meci
    selling: number;    // Credibilitatea adversarului
    stamina: number;    // Rezistența la meciuri lungi
  };
  entertainment: {
    mic: number;
    charisma: number;
    starQuality: number; // Aura de star
  };

  popularity: number;   // 0 - 100
  momentum: number;     // 0 - 100
  fatigue: number;      // 0 - 100
  morale: number;       // 0 - 100
}

export interface Promotion {
  id: string;
  name: string;
  money: number;
  prestige: number;     // 0 - 100
  // Suma ponderilor trebuie să fie 1.0
  product: {
    inRingWeight: number;     // ex: 0.7 (stil workrate)
    popularityWeight: number; // ex: 0.3 (stil sports entertainment)
  };
}

export interface Contract {
  id: string;
  wrestlerId: string;
  promotionId: string;
  type: 'Exclusive' | 'PayPerAppearance';
  wagePerMonth: number;
  expiresWeek: number;
}

export interface Chemistry {
  wrestlerAId: string;
  wrestlerBId: string;
  type: 'Opponent' | 'TagTeam';
  modifier: number; // între -10 și +10
}

export interface Segment {
  id: string;
  type: 'Match' | 'Angle';
  participantIds: string[];
  winnerId?: string;
  durationMinutes: number;
  roadAgentNotes: RoadAgentNote[];
  rating?: number;   // 0 - 100 (calculat la Run Show)
  notes?: string[];  // Feedback text pentru jucător
}

export interface Show {
  id: string;
  name: string;
  week: number;
  promotionId: string;
  segments: Segment[]; // Ultimul segment este Main Event, penultimul Co-Main Event
  overallRating?: number;
  revenue?: number;
  expenses?: number;
}
```

---

## 6. Formulele Motorului de Simulare (`src/engine/`)

Toate ratingurile finale se limitează (clamp) între `0` și `100`.

### 6.1. Match Engine (`matchEngine.ts`)
1. **Performanța In-Ring per wrestler:**
   ```text
   primarySkill = max(brawling, technical, aerial)
   inRingPerf = (primarySkill * 0.45) + (psychology * 0.35) + (selling * 0.20)
   ```
   - **Penalizare oboseală:** Dacă `fatigue > 60`, scade `(fatigue - 60) * 0.3` din `inRingPerf` și adaugă nota: `"[Name] looked tired."`.
   - **Penalizare durată:** Limita confortabilă este `stamina / 4` minute. Dacă `durationMinutes > stamina / 4`, scade `(durationMinutes - stamina / 4) * 1.5` și adaugă nota: `"[Name] was exhausted by the end of the match."`.

2. **Nota de bază a meciului:**
   ```text
   matchInRing = avg(inRingPerf of participants)
   matchPop    = avg(popularity of participants)
   baseRating  = (matchInRing * promotion.product.inRingWeight)
               + (matchPop * promotion.product.popularityWeight)
   ```

3. **Modificatori și Plafoane:**
   - **Plafon Psychology:** Dacă `max(psychology of participants) < 60` și `durationMinutes > 15`, aplică `-8` și adaugă nota: `"The match lacked direction and psychology."`.
   - **Chimie:** Caută în `Chemistry[]` perechea de participanți (indiferent de ordine). Adaugă `modifier` (`-10` la `+10`). Dacă `>= 5` adaugă `"Great chemistry!"`, dacă `<= -5` adaugă `"Awkward chemistry."`.
   - **Road Agent Notes:**
     - `AllOut`: `+5` la rating (dar aplică `+15` oboseală extra la progresie).
     - `SlowBuild`: `+4` la rating dacă `durationMinutes > 15` și toți participanții au `psychology >= 70`; altfel `-4`.
     - `DirtyFinish`: `-3` la rating (protejează momentum-ul învinsului).
   - **Varianță:** Adaugă o valoare aleatorie între `-3` și `+3`.
   - **Clamp:** `Math.max(0, Math.min(100, Math.round(finalRating)))`.

### 6.2. Angle / Promo Engine (`angleEngine.ts`)
Se calculează pe baza celui mai bun vorbitor (sau media ponderată cu cel mai bun vorbitor) din segment:
```text
angleRating = (mic * 0.40) + (charisma * 0.30) + (starQuality * 0.15) + (popularity * 0.15)
```
Adaugă varianță `(-3, +3)` și clamp `0 - 100`.

### 6.3. Show Rating (`showEngine.ts`)
Ultimul segment din array este **Main Event**, penultimul este **Co-Main Event**, restul formează **Undercard**:
- Dacă show-ul are cel puțin 3 segmente:
  ```text
  showRating = (mainEvent * 0.55) + (coMainEvent * 0.20) + (avgUndercard * 0.25)
  ```
- Dacă are 2 segmente: `(mainEvent * 0.70) + (coMainEvent * 0.30)`.
- Dacă are 1 segment: `mainEvent`.

### 6.4. Progresie Post-Show (`progressionEngine.ts`)
La finalizarea unui show și avansarea săptămânii:
- **Popularitate:**
  - Dacă `matchRating > wrestler.popularity + 5`: câștigătorul primește `+2`, ceilalți `+1`.
  - Dacă un wrestler pierde contra unui adversar cu popularitate cu cel puțin 15 puncte mai mică: scade `-2`.
- **Momentum:**
  - Victorie: `+5` (`+2` dacă `DirtyFinish`).
  - Înfrângere: `-5` (`-1` dacă `DirtyFinish`).
- **Oboseală:**
  - Participanții la meciuri: `+ (durationMinutes * 0.8)` (plus `+15` dacă `AllOut`).
  - Wrestlerii care NU au luptat în această săptămână: `-10` (minim `0`).
- **Finanțe:**
  - Venit show: `(promotion.prestige * 100) + (showRating * 50)`.
  - Cheltuieli: salariile aferente săptămânii/aparițiilor.

---

## 7. Roadmap de Dezvoltare (Vertical Slices)
Nu trece la faza următoare până când cea curentă nu este completă și testată:
- **Faza 1 — Core DB & Roster:** Setup proiect, tipuri, date seed (15-20 wrestleri), tabel Roster cu sortare/filtrare și pagină de profil.
- **Faza 2 — Show Booker & Match Engine:** Implementare `src/engine/` + teste Vitest, ecran de booking (adăugare meciuri/angle-uri, alegere câștigător și Road Agent Notes) și ecran de rezultate (`Run Show`).
- **Faza 3 — Calendar & Progresie:** Avansare săptămână, aplicare `progressionEngine`, istoric show-uri, finanțe și Save/Load JSON.
- **Faza 4 — Storylines, Titluri & Contracte:** Centuri (istoric + prestigiu), feud-uri (heat), negocieri de contracte.
- **Faza 5 — AI World:** Promoții controlate de AI care rulează show-uri proprii și semnează wrestleri.
- **Fazele 6-21:** vezi `ROADMAP_TEW.md` (audit față de TEW IX și plan pe faze).

---

## 8. Decizii de implementare (completări la formulele de mai sus)
Reguli stabilite în timpul implementării, acolo unde secțiunile 5-6 nu erau explicite. Respectă-le ca pe restul specificației.

**Match / Angle (Faza 2)**
- **Chimie în meciuri cu 3+ participanți:** se adună modificatorii tuturor perechilor găsite, totalul se limitează la `[-10, +10]`.
- **Angle cu mai mulți participanți:** `best * 0.7 + avg(ceilalți) * 0.3`. Angle-urile ignoră oboseala și Road Agent Notes.
- **Road Agent Notes exclusive:** `CleanFinish` ↔ `DirtyFinish`, `CallInRing` ↔ `Scripted`. `CleanFinish`, `CallInRing`, `Scripted` nu modifică nota.
- **Validare booking:** meci = minim 2 wrestleri + câștigător din meci; angle = minim 1 participant; durată întreagă 1-60 min.

**Progresie, calendar, finanțe (Faza 3)**
- **Calendar pe zile:** `currentDay` e ziua absolută (ziua 1 = luni, Week 1, Year 1); săptămâna se derivă din ea (`weekOfDay`). 7 zile pe săptămână, 52 de săptămâni pe an (`Friday, Week N, Year Y`). Jucătorul avansează zi cu zi (**Advance Day**).
- **Ziua de show:** promoția jucătorului rulează un singur show pe săptămână, doar vinerea (`SHOW_DAY` în `calendar.ts`). Cardul se poate pregăti în orice zi.
- **Sfârșitul săptămânii:** la trecerea duminică → luni se aplică odihna și salariile (`advanceWeek`). Cardul se golește doar dacă show-ul a fost rulat; altfel rămâne pentru săptămâna nouă. Salvările v1 (pe săptămâni) se migrează la lunea săptămânii salvate.
- **Progresia** se aplică doar meciurilor (angle-urile nu schimbă popularity/momentum/fatigue). Comparațiile de popularitate folosesc valorile de dinainte de show. Fără câștigător → fără schimbare de momentum. Valorile se rotunjesc și se limitează la `0 - 100` la final.
- **Odihnă:** la sfârșitul săptămânii, `-10` oboseală pentru toți cei care n-au fost într-un meci în acea săptămână (inclusiv cei care au avut doar angle-uri).
- **Prestigiu:** după show, `+1` dacă `showRating >= prestige + 10`, `-1` dacă `showRating <= prestige - 10`.
- **Salarii:** `weeklyWage = round(wagePerMonth * 12 / 52)`. `Exclusive` se plătește în fiecare săptămână; `PayPerAppearance` doar în săptămânile în care wrestlerul apare în show. Venitul intră la Run Show; salariile se scad la sfârșitul săptămânii și sunt trecute ca `show.expenses`.
- **Salvare:** localStorage (cheia `wrestling-game-save`) și Export/Import folosesc același format `{ version, savedAt, data }`, validat la încărcare (`src/store/saveGame.ts`). Dacă browserul refuză scrierea (memorie plină sau blocată), jocul merge mai departe, iar `useSaveStatus` (`src/store/saveStatus.ts`) arată în antet un avertisment cu „Export save” până la următoarea salvare reușită. Salvările mai vechi se migrează automat (v1/v2 primesc titlurile inițiale, v1-v3 o listă goală de feud-uri).

**Titluri (Faza 4, `titleEngine.ts`)**
- **Schemă:** `Title { id, name, promotionId, prestige, holderId?, history: TitleReign[] }`, `TitleReign { wrestlerId, wonWeek, lostWeek?, defenses }`. `wonWeek = 0` = campion de dinainte de Week 1. Ultima domnie fără `lostWeek` e domnia curentă și trebuie să corespundă cu `holderId` (fără `holderId` = vacant). `Segment.titleId?` = titlul pus în joc.
- **Booking:** doar meciurile pot fi pentru titlu; campionul trebuie să fie în meci (un titlu vacant îl poate disputa oricine); același titlu nu poate apărea de două ori pe un card.
- **Rating:** meciul pentru titlu primește `(title.prestige - 50) / 10` (între `-5` și `+5`), aplicat după varianță, înainte de clamp.
- **După show:** câștigătorul devine campion. Dacă era deja campion: `defenses + 1`. Altfel domnia veche primește `lostWeek = show.week` și începe una nouă. Prestigiul titlului: `+1` dacă `matchRating >= prestige + 10`, `-1` dacă `matchRating <= prestige - 10`. Titlurile nu modifică progresia wrestlerilor.

**Feud-uri (Faza 4, `feudEngine.ts`)**
- **Schemă:** `Feud { id, promotionId, wrestlerIds: [a, b], heat, startedWeek, endedWeek? }`. Jucătorul pornește și încheie feud-urile manual; un wrestler poate fi într-un singur feud activ. Un feud nou pornește cu `heat = 20`.
- **Rating:** un segment (meci sau angle) în care apar ambii rivali ai unui feud activ primește `+heat / 10` (între `0` și `+10`), adunat după bonusul de titlu, înainte de clamp.
- **Heat după show:** angle cu ambii rivali `+10` (`+15` dacă nota `>= 70`); meci între rivali `+5` dacă nota `>= 60`, `-5` dacă nota `< 40`, altfel `0`. Heat-ul se limitează la `0 - 100`.
- **Final de săptămână:** feud-urile active care n-au avut niciun segment cu ambii rivali în show-ul săptămânii (sau dacă show-ul n-a avut loc) pierd `5` heat; la `0` feud-ul se încheie automat (`endedWeek` = săptămâna respectivă).
- **Salvare:** versiunea 4; salvările v1-v3 pornesc fără feud-uri.

**Contracte și negocieri (Faza 4, `contractEngine.ts`)**
- **Roster:** doar wrestlerii cu contract la promoția jucătorului apar în Roster și pot fi programați sau puși în feud-uri. Ceilalți sunt agenți liberi (pagina Contracts).
- **Expirare:** `expiresWeek` e ultima săptămână acoperită. La final de săptămână se plătesc salariile, apoi contractele cu `expiresWeek <= săptămâna încheiată` expiră: wrestlerul devine agent liber, titlurile lui devin vacante (domnia se încheie în acea săptămână), feud-urile lui se încheie.
- **Cerere salarială (lunar):** `(200 + popularity*30 + starQuality*8 + momentum*5)` × push (Main Event 1.5, Upper Midcard 1.25, Midcard 1, Opener 0.8, Jobber 0.6) × tip (Exclusive 1, PayPerAppearance 1.3) × durată (13 săpt. 1.1, 26 → 1, 52 → 0.95, 104 → 0.9) × moral (`< 40` → 1.15, `>= 80` → 0.95) × `(1 - (prestige - 50) * 0.003)`; rotunjit la $50, minim $300. Jucătorul vede doar un interval de ±10% în jurul cererii.
- **Ofertă:** raport ofertă/cerere `>= 1` acceptat (se semnează imediat, contractul nou înlocuiește pe cel vechi și acoperă `currentWeek .. currentWeek + durată - 1`); `>= 0.85` contraofertă la cerere; `>= 0.7` refuz; sub `0.7` insultă: wrestlerul nu mai negociază 2 săptămâni și pierde 5 moral.
- **Salvare:** versiunea 5 (`negotiationLocks`: wrestlerId → săptămâna de la care negociază din nou); salvările v1-v4 pornesc fără blocări.
- **Agenți liberi:** doar wrestlerii fără contract la nicio promoție. Wrestlerii promoțiilor AI nu pot fi negociați cât timp au contract.

**Lumea AI (Faza 5, `aiEngine.ts`)**
- **Rosteruri:** fiecare promoție AI (Apex Spectacle, Undertow Pro) are 8 wrestleri cu contract în seed.
- **Show-uri AI:** la final de săptămână (duminică → luni), înainte de odihnă și expirări, fiecare promoție AI rulează un show cu aceleași formule ca jucătorul (`runShow` + `processShow`: rating, progresie, venit, prestigiu) și își plătește imediat salariile săptămânii. Bonusurile și regulile de titlu și feud sunt aceleași ca la jucător.
- **Booking AI:** rosterul odihnit (oboseală `<= 50`) se ordonează după push, apoi popularitate. Main Event = primii 2 (15 min), Co-Main = următorii 2 (12 min), Undercard = următorii 2 (8 min), plus un angle (6 min) cu cel mai bun vorbitor care nu e într-un meci (oboseala nu contează la angle-uri). Pragul de 50 face ca wrestlerii AI să se odihnească aproximativ o săptămână din două și să rămână în general sub pragul de penalizare de 60. Toate meciurile au `CleanFinish`. Segmentele care nu pot fi completate se omit; fără niciun segment nu există show, dar salariile exclusive se plătesc.
- **Câștigătorul AI:** șansă proporțională cu `popularity + momentum`.
- **Titluri AI:** fiecare promoție AI are un titlu (seed: Apex Universal, Undertow Pro Championship). AI-ul folosește doar titlul cel mai prestigios: dacă campionul e disponibil, Main Event-ul e o apărare contra rivalului din feud (dacă e disponibil) sau a primului din ordine. Un titlu vacant îl dispută primii 2. Un campion obosit (sau rezervat pentru promo-ul feud-ului) nu își apără titlul în acea săptămână. În meciurile pentru titlu, scorul campionului (`popularity + momentum`) se dublează (`championEdge = 2`), ca domniile să dureze.
- **Titluri secundare AI:** al doilea titlu ca prestigiu (seed: Apex Crown, Undertow Tide Championship). Cele două meciuri din mijloc (Co-Main, apoi Undercard) se ocupă în ordinea: feud-ul (dacă rivalii luptă și nu sunt în Main Event), apoi titlul secundar, apoi următoarea pereche. Campionul secundar disponibil își apără titlul contra primului wrestler liber care nu e Main Event (sau oricine, dacă nu există). Un titlu secundar vacant îl dispută primii doi liberi care nu sunt Main Event. Un campion secundar obosit nu își apără titlul. Avantajul de campion se aplică și aici. Un campion AI nu ține ambele titluri: cine câștigă titlul principal în timp ce deține titlul secundar renunță la cel secundar după show (devine vacant).
- **Tag team-uri (`tagTeamEngine.ts`):** `TagTeam { id, name, promotionId, wrestlerIds: [a, b] }` (seed: Starfall și The Grave Shift la jucător, Heavy Freight la Apex, The Riptide la Undertow). O echipă e activă cât timp ambii membri au contract cu promoția ei. Un meci tag are `Segment.teams = [[a, b], [c, d]]` (exact 2 echipe de câte 2), iar `participantIds` = echipele concatenate. `winnerId` = cel care face pinul; toată echipa lui câștigă. Nota folosește aceleași formule ca orice meci, dar la chimie partenerii contează doar cu chimie `TagTeam`, iar adversarii doar cu chimie `Opponent` (total limitat la `[-10, +10]`). La progresie, toată echipa câștigătoare primește bonusurile de câștigător; penalizarea de înfrângere contra unui adversar mai puțin popular compară cu media popularității echipei câștigătoare. Titlurile nu se pot pune în joc în meciurile tag. În Booker, un meci poate fi Singles sau Tag; echipele se pot alege și din tag team-urile active ale jucătorului.
- **Meciuri tag AI:** după feud și titlul secundar, următorul meci din mijloc e un meci tag dacă o echipă a promoției are ambii membri disponibili: contra altei echipe disponibile sau a următorilor 2 din ordine. Câștigă o echipă cu șansă proporțională cu suma `popularity + momentum`; pinul îl face membrul cel mai popular. Un card AI pune cel mult 6 wrestleri în meciuri (`maxMatchWrestlers`, cât trei meciuri singles): un meci tag intră doar dacă încape, altfel promoția și-ar folosi tot rosterul într-o săptămână și l-ar avea obosit pe tot în următoarea. Membrii echipelor sunt aleși în singles doar când nu mai e nimeni altcineva liber (ca partenerii să lupte și să se odihnească împreună), iar partenerii nu se bat niciodată între ei. Cu rosterele de 8, meciurile tag AI apar cam o dată la 5-7 săptămâni.
- **Feud-uri AI:** cel mult un feud activ pe promoție. Dacă rivalii pot lupta amândoi, primesc Main Event-ul (când unul e campion) sau Co-Main-ul. Dacă unul e obosit, amândoi sunt scoși din meciuri și primesc angle-ul împreună, ca feud-ul să apară în fiecare săptămână. Un feud AI se încheie după 8 săptămâni. Când promoția nu are feud activ, după show pornește unul: campionul (sau primul din ordine) contra celui mai bine plasat wrestler cu care n-a mai avut feud la promoția respectivă. Scăderea de heat de la final de săptămână se aplică fiecărei promoții după propriul show.
- **Plecări:** orice wrestler al cărui contract expiră (la jucător sau la AI) își lasă titlurile vacante și își încheie feud-urile.
- **Separare:** paginile Titles, Feuds și Booker arată doar titlurile și feud-urile jucătorului; cele AI apar pe pagina World.
- **Odihnă:** wrestlerii care au luptat într-un show AI nu primesc odihna săptămânii.
- **Semnări AI:** la începutul fiecărei săptămâni (după expirări), promoțiile AI acționează în ordinea prestigiului (cea mai prestigioasă prima). Fiecare reînnoiește contractele cu `<= 4` săptămâni rămase, dacă wrestlerul are popularitate `>= 20` (altfel îl lasă să plece). Apoi semnează cel mai popular agent liber pe care și-l permite, cel mult unul pe săptămână. Rosterul AI nu are limită: contează doar banii. Contractele AI sunt `Exclusive`, pe 52 de săptămâni, la `askingWage` pentru promoția respectivă. La reînnoire, „își permite” = `money >= salariu lunar × 6`; la un agent liber nou, `money >= (salariile lunare actuale + salariul nou) × 6`, ca promoția să nu semneze peste ce poate plăti. Mișcările apar ca știri (`worldNews`: signed / renewed / left) pe pagina World, iar semnările de agenți liberi și în mesajul de final de săptămână.
- **Salvare:** versiunea 10 a adăugat `tagTeams`: salvările v1-v9 primesc tag team-urile din seed și chimiile din seed care le lipsesc (aceeași pereche și același tip; cele existente nu se schimbă). Versiunea 9: salvările v1-v8 primesc titlurile AI din seed care lipsesc (v8 = titlurile principale AI, v9 = titlurile secundare) (campionul doar dacă mai are contract cu promoția, altfel titlul e vacant). Versiunea 7 a adăugat `worldNews` (ultimele 100 de știri; salvările v1-v6 pornesc fără știri). Versiunea 6 a adăugat `worldShows` (ultimele 60 de show-uri AI). Salvările v1-v5 primesc wrestlerii din seed care le lipsesc și contractele AI ale acestora, cu `expiresWeek` decalat cu `săptămâna curentă - 1`.

**Fundația (Faza 6)**
- **Pipeline unic de show (`showPipeline.ts`):** `playShow` = rating (`runShow`) → titluri (`processTitleMatches`) → heat (`applyShowHeat`) → progresie și bani (`processShow`). Îl folosesc și jucătorul (`gameStore.runShow`), și AI-ul (`runAiWeek`). O regulă nouă legată de show se adaugă doar aici.
- **RNG cu seed (`rng.ts`):** generator mulberry32. Starea lui (`GameData.rngState`, uint32) se salvează; fiecare acțiune care folosește hazard (Run Show, sfârșitul săptămânii cu show-urile AI) pornește generatorul din starea salvată și salvează starea nouă. Un joc nou primește un seed aleatoriu (`createInitialGameData(seed?)`).
- **Simulare de referință (`simulation.golden.test.ts`):** 20 de săptămâni cu seed fix și un card automat al jucătorului în fiecare vineri, comparate cu un snapshot. O refactorizare trebuie să-l lase neschimbat; o schimbare de balans intenționată îl actualizează (`npx vitest run -u`), iar diff-ul arată efectul.
- **Constante de balans (`balance.ts`):** `MATCH`, `ANGLE`, `SHOW`, `PROGRESSION`, `TITLES`, `FEUDS`, `CONTRACTS`, `AI` stau într-un singur fișier, fără importuri din engine. Motoarele le importă de acolo și le re-exportă.
- **Migrări de salvare:** `MIGRATIONS[n]` din `saveGame.ts` aduce datele brute de la v`n` la v`n+1`; `parseSaveGame` rulează pașii în ordine, apoi validează o singură dată pe versiunea curentă. O versiune nouă = un pas nou și un test pentru el.
- **Salvare:** versiunea 11 a adăugat `rngState`; salvările v1-v10 primesc un seed aleatoriu.

**Tipuri de meci și finaluri (Faza 7, `sidesEngine.ts`)**
- **Laturi:** un meci are `Segment.sides?: string[][]` (2-8 laturi, fiecare cu 1-3 wrestleri); `participantIds` = laturile concatenate. Fără `sides`, fiecare participant e propria latură (`sidesOf`), deci meciurile singles și free-for-all vechi merg la fel. `winnerId` = cel care câștigă căderea; toată latura lui câștigă (`winnerIdsOf`). Înlocuiește `teams` din Faza 5.
- **Tipul meciului** se derivă din laturi (`matchTypeOf`): toate laturile de 1 → Singles (2), Triple Threat (3), Fatal 4-Way (4), Multi-Man (5+); laturi egale de 2 → Tag, de 3 → 6-Man Tag, 3+ echipe → Multi-Team Tag; laturi inegale → Handicap.
- **Rating:** aceleași formule. Chimia: cu măcar o latură de 2+, partenerii contează cu `TagTeam` și adversarii cu `Opponent`; altfel toate perechile, ca înainte.
- **Final (`Segment.finish`):** `Pinfall` (implicit), `Submission`, `DQ`, `CountOut`. DQ și count-out sunt permise doar cu exact 2 laturi; au același efect ca `DirtyFinish` (`-3` la rating, momentum `+2` / `-1`), fără cumul cu `DirtyFinish`, plus nota „The crowd wanted a decisive finish.”. Submission = pinfall.
- **Titluri:** se pot pune în joc doar când fiecare latură are un singur wrestler (singles, triple threat, fatal 4-way etc.; titlurile tag vin în Faza 13). La DQ / count-out, campionul care pierde își păstrează titlul (apărare reușită, `defenses + 1`), iar un titlu vacant rămâne vacant.
- **Booker:** formate rapide (Singles, Triple Threat, Fatal 4-Way, Tag Team, 6-Man Tag, Handicap) care reîmpart participanții în ordine (`reshapeSides`); cu un wrestler pe latură, fiecare wrestler adăugat e o latură nouă; cu echipe, laturile se editează pe rând, se pot adăuga sau scoate laturi și se pot alege tag team-uri. Rezultatele arată tipul meciului, finalul și cine a câștigat căderea.
- **AI:** booking-ul AI nu s-a schimbat (singles și tag 2v2); tipurile noi de meci la AI vin în Faza 19.
- **Salvare:** versiunea 12 redenumește `teams` în `sides` în card, istoric și show-urile AI.

**Stipulații, accidentări și uzură (Faza 8, `injuryEngine.ts`)**
- **Stipulații (`Segment.stipulation`):** Cage, Ladder, NoDQ, Hardcore, SubmissionMatch; doar la meciuri. Fiecare are în `STIPULATION_RULES` (`balance.ts`) un skill favorizat, un bonus de rating (după varianță), o șansă de accidentare și oboseală/uzură în plus. Cu stipulație, `primarySkill = best * 0.5 + featured * 0.5`. O stipulație exclude DQ / count-out; un Submission Match se termină doar prin `Submission`.
- **Uzură (`Wrestler.wear`, 0-100):** fiecare meci adaugă `0.3 × minute` (+2 la AllOut, + extra de stipulație). Scade doar cu odihnă: `-1` pe săptămâna fără meci, `-3` pe săptămână cât e accidentat. Stamina efectivă la meci = `stamina - wear × 0.2`.
- **Accidentări:** după fiecare show (pas 5 în `playShow`), fiecare participant la un meci are șansa `1%` + stipulație + `2%` AllOut + `0.1%` pe punct de oboseală peste 60 + `wear/100 × 4%` + `0.2%` pe an peste 35. Durata: 1-8 săptămâni (`Wrestler.injury { weeksLeft, weeks, sinceWeek }`), cu notă pe segment. Un campion accidentat 4+ săptămâni își pierde titlurile (vacante). Accidentații nu pot fi programați (validare la jucător, excluși la AI). La final de săptămână `weeksLeft - 1`; la 0 e vindecat.
- **Știri:** `worldNews` are și `injured` (cu `weeks`) și `returned` (promoția = cea a contractului; agenții liberi nu apar), pentru jucător și AI.
- **Salvare:** versiunea 13 dă `wear: 0` tuturor wrestlerilor.
**Obiective de meci și publicul (Faza 9, `crowdEngine.ts`)**
- **Obiective (`Segment.aim`, doar la meciuri; în `AIMS` din `balance.ts`):** `StealTheShow` `+4` rating, `+10` oboseală, `+1%` risc de accidentare. `Protect` `-3` rating, jumătate din oboseala de durată, învinsul nu pierde momentum. `Story` `+2` dacă meciul are 12+ minute și un participant cu psychology `>= 65`, altfel `-2`; învinsul pierde doar `3` momentum (nu la DQ / DirtyFinish). `ShortAndSweet` `+2` rating, jumătate din oboseala de durată, cel mult 8 minute (validare). Se cumulează cu Road Agent Notes și stipulațiile. AI-ul nu folosește obiective.
- **Face vs Heel (`alignmentModifier`):** un Face și un Heel pe laturi diferite ale unui meci (sau oriunde într-un angle) → `+2`; un meci doar cu Face sau doar cu Heel → `-2`. Tweenerii sunt neutri. Se aplică în `simulateSegment`, după bonusurile de titlu și feud.
- **Crowd heat:** pornește din prestigiul promoției. Fiecare segment primește `(heat - 50) / 10` (limitat la ±3), apoi heat-ul se apropie de nota segmentului cu 30% din diferență. Se salvează pe segment (`Segment.crowdHeat`, după segment) și apare în rezultate.
- **Burnout:** perechile de adversari (de pe laturi diferite) care s-au mai întâlnit în meciuri ale aceleiași promoții în ultimele 4 săptămâni: `-3` pentru fiecare repetare a celei mai repetate perechi, cel mult `-9`. Rivalii dintr-un feud activ sunt scutiți. Istoricul vine din `recentShows` (jucătorul: `showHistory`, AI: `worldShows`).
- **Ordine în `runShow`:** `simulateSegment` (meci/angle + titlu + feud + aliniere) → burnout → crowd heat → clamp → heat nou.
- **Salvare:** câmpurile noi sunt opționale, deci versiunea rămâne 13.
**Angle-uri, turn-uri, manageri și run-in-uri (Faza 10)**
- **Tipuri de angle (`Segment.angleType`, lipsă = Promo; ponderi în `ANGLE_WEIGHTS`):** Promo (formula §6.2), Interview (charisma pe primul loc), Brawl și Sneak Attack (brawling + charisma), Challenge (mic), Turn (charisma). Restul formulei (cel mai bun vorbitor 70%, varianță) e la fel.
- **Rezultate:** Brawl / Attack / Challenge pot avea un câștigător (`angleWinnerId`): el `+3` momentum, ceilalți `-2`. Challenge = exact 2 wrestleri; după show, dacă niciunul nu e într-un feud activ, pornește un feud între ei cu heat `30` (fără bonusul de heat al show-ului în care a pornit). Promo și Interview nu schimbă statisticile.
- **Turn (`turnId`, obligatoriu la Turn):** după show alinierea se schimbă (Face → Heel, Heel → Face, Tweener → Heel). Popularitate `round((charisma - 60) / 10)` (limitat la ±4) și momentum `+5` dacă nota angle-ului `>= 60`, altfel `-5`.
- **Manageri (`Wrestler.managerId`, setat din profil, doar wrestleri din rosterul jucătorului):** într-un meci, managerul (care nu e în meci și nu e accidentat) aduce `(mic - 50) / 10` (doar pozitiv); totalul pe meci e limitat la `+3`. Managerul nu trebuie programat pe card. La final de săptămână (după expirări și semnări), `releaseManagers` rupe legătura dacă managerul sau clientul nu mai are contract la aceeași promoție.
- **Run-in (`Segment.runInId`, doar la meciuri):** un wrestler din afara meciului intervine. Contează ca final murdar (aceeași penalizare `-3`, fără cumul cu DirtyFinish / DQ), plus `-1`. Momentum ca la DirtyFinish; cel care intervine primește `+2` momentum și contează ca apariție (salariu per apariție). Se validează ca un participant (contract, accidentare).
- **Pipeline:** pasul 6 din `playShow` = `applyAngleOutcomes` (turn-uri, feud-uri din provocări).
- **AI:** nu folosește încă tipurile noi de angle, managerii sau run-in-urile.
- **Salvare:** toate câmpurile noi sunt opționale, versiunea rămâne 13.

**Storylines, gimmick-uri, facțiuni și echipe (Faza 11, `storylineEngine.ts`)**
- **Storyline-uri:** `Feud.allies?: [string[], string[]]`, cel mult 2 aliați pe tabără (`validateAlly`); un wrestler e într-un singur storyline (rival sau aliat). Un segment aparține storyline-ului dacă are măcar un membru din fiecare tabără (`feudForSegment`), deci bonusul și heat-ul se aplică și meciurilor dintre aliați. Etapa (`feudStage`): Build (`< 40`), Rising (`40-69`), Climax (`>= 70`). Un rival care pleacă încheie storyline-ul; un aliat care pleacă doar iese din el.
- **Blow-off (`Segment.blowOff`, doar meciuri cu ambii rivali):** `+3` în Climax, `-3` mai devreme; după show storyline-ul se încheie în săptămâna show-ului.
- **Gimmick (`Wrestler.gimmick { name, rating, sinceWeek }`, obligatoriu):** segmentul primește media `(rating - 50) / 10` a participanților (±3). După show, rating-ul fiecărui wrestler apărut se apropie cu 10% de media notelor segmentelor lui; după 52 de săptămâni cu același gimmick pierde în plus 1 punct la fiecare apariție. Un gimmick nou (din profil) pornește de la 40.
- **Facțiuni (`GameData.stables`, `Stable { id, name, promotionId, memberIds }`):** 2-5 membri, un wrestler într-o singură facțiune, doar din rosterul jucătorului. Bonus `+1` pentru fiecare membru în plus pe aceeași latură a unui meci (sau în același angle), cel mult `+2`. La final de săptămână `pruneStables` scoate membrii fără contract la promoție și desființează facțiunile cu mai puțin de 2 membri.
- **Echipe:** `TagTeam.experience` (0-100) crește cu 5 la fiecare meci în care echipa e exact o latură; bonusul e `experience / 25` (cel mai mare dintre laturi). **Chimia evoluează:** după fiecare meci cu nota `>= 70` toate perechile primesc `+1` (partenerii `TagTeam`, adversarii `Opponent`), cu nota `<= 40` `-1`; perechile noi primesc o intrare, valorile rămân în ±10.
- **Ordine:** gimmick, facțiune, experiență și blow-off se adaugă în `simulateSegment`, înaintea alinierii. Pasul 7 din `playShow`: încheierea blow-off-urilor, progresia gimmick-urilor, chimia și experiența. Pipeline-ul returnează și `chemistry` și `tagTeams`; AI-ul le transmite de la o promoție la alta.
- **AI:** beneficiază de gimmick-uri, chimie și experiență, dar nu creează aliați, facțiuni sau blow-off-uri.
- **Salvare:** versiunea 14 adaugă `stables: []` și gimmick-ul implicit (`Original`, 50) tuturor wrestlerilor.

**Moral, personalități și backstage (Faza 12, `backstageEngine.ts`)**
- **Personalități (`Wrestler.personality?`):** Professional, Leader, PrimaDonna, Troublemaker, Loyal, MoneyDriven. Fără valoare salvată, `personalityOf` o deduce stabil din id (jumătate Professional), deci salvarea nu are nevoie de migrare. Se văd în profil.
- **Moral săptămânal (`applyWeeklyMorale`, la final de săptămână, după show-urile AI, pentru toți wrestlerii cu contract):** apariție în show-ul promoției `+2`; sănătos dar lăsat pe dinafară `-2` (PrimaDonna `-4`); victorie `+2`, înfrângere `-1` (încă `-1` pentru Main Event / Upper Midcard). Dacă promoția n-a avut show, nu contează. Bani: salariu sub 80% din cerere (calculată cu moral neutru 60) `-1` (MoneyDriven `-2`), peste 120% `+1`. Atmosfera: un Leader cu moral `>= 60` în aceeași promoție dă `+1` tuturor; un Troublemaker cu moral `< 40` dă `-1`. Loyal pierde doar jumătate.
- **Incidente:** șansa pe săptămână `2%` (+`6%` Troublemaker, +`5%` moral `< 30`). Tip Argument / NoShow / Fight, `-5` moral, `-3` momentum, știre `incident` pe pagina World.
- **Efecte:** în ring, fiecare segment primește `(moral mediu - 50) / 25` (±2), înaintea facțiunilor. La negocieri rămân multiplicatorii de moral din Faza 4; MoneyDriven cere cu 10% mai mult.
- **Backstage rating (pagina Roster):** moralul mediu al rosterului, `+5` pe Leader fericit, `-5` pe Troublemaker.
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 14.

**Titluri II (Faza 13, `titleEngine.ts`)**
- **Schemă:** `Title.holderIds: string[]` (gol = vacant) și `TitleReign.holderIds` înlocuiesc `holderId` / `wrestlerId`. `Title.tier`: World, Secondary, Midcard, Tag. Un titlu Tag e deținut de 2 wrestleri, restul de 1 (validat la încărcare). `Title.lastDefendedWeek` = ultima săptămână în care a fost pus în joc.
- **Titluri tag (seed: CHW Tag Team la The Grave Shift, Apex Tag Team la Heavy Freight, Undertow Tag Team la The Riptide):** se pun în joc doar într-un meci cu 2 laturi de câte 2; campionii trebuie să fie împreună pe o latură (un titlu vacant îl poate disputa orice două echipe). Latura câștigătoare devine campioană; DQ / count-out păstrează titlul. Dacă unul dintre campioni pleacă, titlul devine vacant. Titlurile individuale cer ca fiecare latură să fie un singur wrestler (regula s-a mutat din `sidesEngine` în `validateTitleSegment`). În Booker, un meci cu echipe arată doar titlurile Tag, unul fără echipe doar pe cele individuale; schimbarea formatului scoate titlul nepotrivit.
- **Prestigiu:** după nota meciului (ca înainte), apoi se apropie cu 5% de popularitatea medie a campionilor (`championPull`). O schimbare de campion după o domnie de sub 2 săptămâni (fără cele de dinainte de Week 1) costă încă 1. La final de săptămână (`titleInactivity`), un titlu deținut al unei promoții care a avut show, nepus în joc de 4 săptămâni, pierde 1 punct. Fără nicio apărare, se socotește de la câștigarea titlului; o domnie de dinainte de start (`wonWeek 0`) se socotește de la săptămâna de start a jocului (înainte, titlurile din seed pierdeau prestigiu chiar din prima săptămână). Pagina Titles arată pe fiecare titlu de când n-a mai fost apărat, cu galben cu o săptămână înainte de penalizare și cu roșu când penalizarea vine la finalul săptămânii.
- **AI:** titlul principal și cel secundar se aleg după `tier` (`titlesOfPromotion` exclude titlurile Tag); titlul tag (`tagTitleOf`) se pune în joc în meciul tag când una dintre echipe e campioană (echipa campioană e aleasă prima) sau când e vacant.
- **Lineage și statistici:** pagina Titles arată nivelul, campionii (și echipele), numărul domniei, cea mai lungă domnie și cine are cele mai multe domnii. Profilul arată domniile, săptămânile de campion, apărările și cea mai lungă domnie (`titleStats`).
- **Salvare:** versiunea 15 convertește titlurile (`upgradeTitles`, rulat și de migrările vechi v8/v9), deduce `tier` după prestigiu în promoție (World, Secondary, apoi Midcard) și adaugă titlurile tag din seed (campionii doar dacă au amândoi contract cu promoția).

**Calendar și tipuri de show (Faza 14, `calendar.ts`, `SHOW_TYPE_RULES` în `balance.ts`)**
- **Calendar real:** ziua absolută 1 este luni, 1 ianuarie 1990 (UTC), deci fiecare zi e o dată reală (`dateOfDay`, `dayOfDate`, `isoOfDay`, `parseIsoDate`); săptămânile merg de luni până duminică, ca înainte. Datele se afișează real: „Monday, 14 December 2026” (`formatDate`), săptămânile ca „week of 14 Dec 2026” (`formatCalendar`). Înlocuiește formatul „Week N, Year Y” din Faza 3.
- **Data de start din baza de date:** `src/data/world.json` (`{ "startDate": "YYYY-MM-DD" }`, de la 1990 încolo; seed: 2026-12-14). Un joc nou pornește în ziua aceea; săptămânile din seed (`expiresWeek` la contracte) sunt relative la start și se decalează cu săptămâna de start (`createInitialGameData(seed, startDate)`). Salvările vechi (ziua 1 = Week 1) rămân valide și pornesc, practic, în ianuarie 1990.
- **Program (`Promotion.schedule?: ShowSchedule { tvDays, houseShows, ppvs? }`):** lipsă = `DEFAULT_SCHEDULE` (TV vinerea, fără PPV-uri, fără house shows). `tvDays` = 1-3 zile distincte (`MAX_TV_DAYS`). Seed: Apex TV luni și joi, Undertow sâmbăta. Jucătorul își schimbă zilele și house show-ul din Booker (`setSchedule`).
- **PPV-uri pe date alese (`PpvEvent { id, name, date }`):** jucătorul creează un PPV cu nume și dată (`addPpv`: nume obligatoriu, dată validă, nu în trecut, nu azi dacă show-ul de azi a rulat, cel mult unul pe zi) și poate anula unul viitor (`removePpv`; cele trecute rămân în program). Un PPV dintr-o zi TV ține locul show-ului TV din ziua aceea (`showsOfWeek`, `showSlotOn`, `nextShow`, `upcomingPpvs`). Show-ul primește numele PPV-ului dacă jucătorul nu a scris altul.
- **Mai multe show-uri pe săptămână:** fiecare zi TV și fiecare PPV e un show separat, cu cardul lui. Run Show merge doar într-o zi din program, o dată pe zi; show-ul primește `type` și `day` (ziua absolută), iar cardul se golește după fiecare show. Un show fără `day` (salvare veche) blochează toată săptămâna, ca înainte.
- **Rotația rosterului:** odihna rămâne la final de săptămână, deci oboseala se adună de la un show la altul; un wrestler folosit în toate show-urile săptămânii nu se odihnește deloc.
- **Bani și storyline-uri cu mai multe show-uri:** salariile per apariție se plătesc o dată pe săptămână, pentru oricine a apărut în oricare show principal (`advanceWeek` primește `moreShows`). Un show de după altul din aceeași săptămână trece la `expenses` doar salariile per apariție noi. Un feud care apare în oricare show al săptămânii nu pierde heat (`weeklyFeudDecay` primește lista de show-uri).
- **AI:** are în continuare un singur show pe săptămână, numit după data duminicii. E PPV („… Showdown”) dacă în săptămână are un PPV programat sau dacă săptămâna conține ultima duminică din lună (`hasMonthEndSunday`): un PPV pe lună.
- **PPV:** venit ×2.5, crowd heat pornește cu `+10`, meciurile pentru titlu `+1`, un blow-off în Climax încă `+2`.
- **House show (dacă `houseShows`):** la final de săptămână, înaintea show-urilor AI, `playHouseShow` face un card automat cu wrestlerii odihniți și sănătoși ai promoției (`bookAiCard`, fără titluri și feud-uri) și îl rulează prin `playShow` cu `type: 'House'`: venit ×0.4, crowd heat `-5`, fără salarii (se plătesc o dată pe săptămână), fără schimbări de popularitate, momentum sau prestigiu, dar cu oboseală, uzură, accidentări, gimmick și chimie. Intră în `showHistory`, dar nu e un show principal (`selectTodayShow` îl ignoră); participanții nu primesc odihna săptămânii. AI-ul nu rulează house shows.
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15.

**Regiuni și popularitate regională (Faza 15, `regionEngine.ts`, `REGIONS` / `REGIONAL` în `balance.ts`)**
- **Regiuni (continente):** NorthAmerica (pondere 0.35), LatinAmerica (0.12), Europe (0.25), Asia (0.2), Oceania (0.08). Vecini: America de Nord ↔ America Latină, Europa, Oceania; America Latină ↔ Europa; Europa ↔ Asia; Asia ↔ Oceania.
- **Popularitate:** `Wrestler.regionalPopularity?` (regiune → 0-100); o regiune lipsă = `popularity`. `popularity` rămâne popularitatea globală = media ponderată a regiunilor (`overallPopularity`) și o folosesc în continuare contractele, sortările și AI-ul. Accesul se face prin `popularityIn(w, region)`.
- **Regiunea show-ului:** `Promotion.region?` (lipsă = NorthAmerica; seed: CHW și Apex în America de Nord, Undertow în Europa). Show-urile TV, house show-urile și show-urile AI au loc acasă; un PPV poate avea altă regiune (`PpvEvent.region`, aleasă la creare). `Show.region` se salvează.
- **Pipeline:** `playShow` localizează wrestlerii (popularitatea = cea din regiunea show-ului, `localize`), rulează toți pașii cu ea, apoi aplică schimbarea de popularitate doar în regiunea show-ului și recalculează popularitatea globală (`globalize`).
- **Răspândire:** la final de săptămână (`advanceWeek`), fiecare regiune urcă cu `round(10% × (cel mai popular vecin - ea))`, dacă e pozitiv. Popularitatea nu scade prin răspândire.
- **Joc nou:** `seedRegions`: acasă (regiunea promoției cu care are contract; agenții liberi: America de Nord) `+8`, vecinii la fel, restul `-12`; apoi popularitatea globală se recalculează.
- **Profil:** popularitatea pe fiecare regiune. Booker → Schedule: regiunea PPV-ului.
- **Salvare:** câmpurile noi sunt opționale; salvările vechi au aceeași popularitate peste tot până la primul show. Versiunea rămâne 15. (Tot acum: `Show.day` se validează și se păstrează la încărcare.)

**Economie (Faza 16, `economyEngine.ts`, `VENUES` / `ECONOMY` în `balance.ts`)**
- **Săli (`VenueId`):** Community Hall (800 locuri, chirie $1,000), Theater (2,500, $4,000), Arena (8,000, $15,000), Stadium (25,000, $50,000).
- **Cererea de bilete:** `(prestige² × 0.15 + putere de star × 6) × tip` (TV 1, PPV 2.5, House 0.4; reechilibrată după simularea de 5 ani: o companie mică umple o sală, una de top un teatru la TV și o arenă la PPV). Cumpărările PPV de acasă folosesc formula liniară veche (`ppvDemand`: `prestige × 3 + star × 5`). Puterea de star = media popularității celor mai populari 4 participanți, în regiunea show-ului (Faza 15). La prețul `p`: `cerere × (20 / p)^1.3` (preț între $5 și $200, referință $20). Spectatori = `min(capacitate, cerere)`.
- **Venituri:** bilete = spectatori × preț; merchandise = spectatori × 2 × (putere de star / 50); televiziune = formula veche de venit (§6.4) × tipul show-ului. `Show.revenue` = suma lor.
- **Costuri la show:** producție (TV $4,000, PPV $12,000, House $500) și chiria sălii, scăzute imediat din bani. Salariile rămân la final de săptămână (`show.expenses`). `Show.finance` (`ShowFinance`) păstrează detaliile.
- **Alegerea sălii:** jucătorul alege sala și prețul în Booker (`booking.venueId` / `ticketPrice`, păstrate de la un show la altul până la Run Show); fără alegere, `bestVenue` ia sala cu cel mai mare profit la prețul de referință. AI-ul și house show-urile folosesc mereu `bestVenue` și prețul de referință.
- **Datoria (`applyDebt`, la final de săptămână, după rosterul minim):** o companie-mamă cu bani pe minus pierde 1 prestigiu pe săptămână, iar wrestlerii ei (și ai filialelor) câte 1 moral. Negocierea nu mai e blocată de datorie decât când oferta are primă de semnare.
- **Registru (`GameData.ledger`, `LedgerEntry { day, category, amount, label }`, ultimele 2000):** doar pentru jucător. Fiecare show adaugă Tickets, Merchandise, Broadcast, Production, Venue (costurile negative); finalul de săptămână adaugă house show-ul și `Wages`. Pagina Finances arată rapoarte pe săptămâni și pe luni calendaristice (`weeklyReport`, `monthlyReport`) și ultimele intrări.
- **Profitul unui show (`lib/show.ts`):** venit − salarii − producție − chirie.
- **Salvare:** câmpurile noi sunt opționale (salvările vechi pornesc cu registrul gol); versiunea rămâne 15.

**Parteneri media și sponsori (Faza 17, `broadcastEngine.ts`, `MEDIA_PARTNERS` / `MEDIA` / `OWN_MEDIA` / `SPONSORS` în `balance.ts`)**
- **Parteneri fictivi, pe tipuri:** canale TV (Vortex TV, Summit Network, Continental One, Pacific Nine, Metro Sports Channel), streaming (StreamVault, PlayWave, Kaiju+) și distribuitori PPV (GlobeCast PPV, SkyBox PPV, Ringside Direct). Fiecare are notorietate (0-100), regiunile în care e prezent, prestigiul minim cerut și (TV / streaming) ratingul minim.
- **Contract (`Promotion.mediaDeals`, `MediaDeal`):** se negociază cu un partener pentru o parte din regiunile lui, pe 1, 3, 6, 12, 24, 36, 48 sau 60 de luni (`DEAL_MONTHS`, săptămâni = `round(luni × 52 / 12)`). Un partener difuzează o singură promoție într-o regiune; o promoție are cel mult un contract de fiecare tip într-o regiune (`freeRegions`).
- **Prețul (`quoteDeal`):** TV / streaming plătesc la fiecare show TV `baseFee (TV 40,000, streaming 30,000) × notorietate/100 × reach × (0.5 + prestige/100) × durată`, rotunjit la $100; reach = suma ponderilor de piață ale regiunilor (Faza 15, toată lumea = 1). PPV: `$20 × notorietate/100 × durată` pe cumpărare (minim $8). Durata: 1 lună ×1.15, 3 ×1.1, 6 ×1.05, 1 an ×1, 2 ×0.97, 3 ×0.95, 4 ×0.93, 5 ×0.9.
- **Banii unui show (`broadcastIncome`, în `calculateShowFinance`):** TV = suma taxelor tuturor contractelor TV și de streaming; fără niciunul, streaming propriu `prestige × 40 + rating × 20`. PPV = pentru fiecare distribuitor, cumpărări `cererea PPV × 3 × notorietate/100 × reach` × taxa; fără distribuitor, vândut singur: cererea × 0.4 cumpărări × $10. House show = 0. `ShowFinance.broadcastSource` (`Deals` / `Own` / `None`) și `ppvBuys` păstrează detaliile. Înlocuiește formula de venit din §6.4 și multiplicatorii de venit din `SHOW_TYPE_RULES` (rămân doar bonusurile de public).
- **Avertismente:** un show TV sub ratingul minim al unui partener TV / streaming e un avertisment pentru acel contract; al treilea îl rupe (`applyTvRating`, în `processShow`). Contractele expirate se încheie la final de săptămână (`weeklyBroadcasting`).
- **Sponsori fictivi:** Ironclad Energy Drink (prestigiu 30, $2,500 / săptămână), Redline Auto Parts (45, $4,000), Peak Protein (20, $1,500), Nimbus Mobile (60, $6,000). Cel mult 2 pe promoție, 26 de săptămâni, un sponsor la o singură promoție. Plătesc la final de săptămână (registru: `Sponsors`), apoi pleacă la expirare sau dacă prestigiul scade cu 5 sub minimul lor.
- **AI (`aiBroadcastDeals`):** la jocul nou și la începutul fiecărei săptămâni, în ordinea prestigiului, fiecare promoție AI fără contract de un tip semnează pe un an cea mai bună ofertă pentru regiunea ei de bază (restul lumii rămâne liber jucătorului), apoi sponsorul liber care plătește cel mai mult. Pagina World arată partenerii și sponsorii fiecărei promoții.
- **Pagina Media:** contractele curente (regiuni, plată, rating minim, avertismente, expirare), negocierea (partener, regiuni bifate, durată, oferta pe loc) și sponsorii.
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15.

**Contracte II (Faza 18, `careerEngine.ts`, `CONTRACTS_II` / `AGING` în `balance.ts`)**
- **Disponibilitate (`availability`):** un contract `Exclusive` cu altă promoție blochează negocierea; unul `PayPerAppearance` permite doar tot un contract per apariție (`NegotiationResult` `ppaOnly`). Un wrestler poate avea deci contracte per apariție la mai multe promoții. Plecările se socotesc pe perechi wrestler–promoție (`departuresOf`): titlurile, storyline-urile, facțiunile și managerii se curăță doar la promoția părăsită (`vacateDeparted`, `endDepartedFeuds`, `pruneStablesByContract`, `releaseManagersByContract`, care înlocuiesc variantele vechi în store).
- **Concediere (`releaseWrestler` / `releaseContract`):** contractul se încheie imediat; un exclusiv costă salariul săptămânal pe cel mult 4 săptămâni rămase (registru: `Wages`, „Severance”), unul per apariție nu costă nimic. Segmentele cardului în lucru în care apare se șterg. Știre `released`. AI-ul cu bani pe minus își concediază la începutul săptămânii cel mai puțin popular exclusiv (fără compensație).
- **Licitații (`runBidding`, la începutul săptămânii, după reînnoirile AI):** înlocuiesc semnarea directă a agenților liberi din Faza 5. Fiecare promoție AI (în ordinea prestigiului) face cel mult o ofertă nouă celui mai popular agent liber pe care și-l permite și una wrestlerilor altor promoții (și ai jucătorului) cu `<= 4` săptămâni rămase și popularitate `>= 45`. Oferta = cererea pentru promoția respectivă × 1.1, exclusiv, 52 de săptămâni. După 2 săptămâni de la prima ofertă, agentul liber semnează cu cea mai mare ofertă pe care promoția încă și-o permite. La expirare, un wrestler cu oferte rivale semnează imediat cu cea mai bună (`signExpiringWithRivals`). Ofertele (`GameData.rivalOffers`) se văd pe pagina Contracts.
- **Jucătorul contra licitației:** `evaluateOffer` primește cea mai bună ofertă rivală; cererea devine `max(cerere, oferta rivală)`, deci jucătorul trebuie s-o egaleze. La semnare, ofertele rivale pentru wrestler dispar.
- **Anul nou (`applyNewYear`, când săptămâna nouă începe în alt an calendaristic):** toți wrestlerii neretrași îmbătrânesc cu 1 an. Abilitățile de ring: până la 25 de ani `+1..3` (șansa 60%), 26-30 `+1` (30%), de la 35 `-1..3` (60%) la stamina, aerial și brawling, de la 40 la toate. De la 38 de ani șansa de retragere = `(vârsta - 37) × 8% + uzura/100 × 20%`; la 50 sigur. Un wrestler retras (`Wrestler.retired`) își pierde contractele (știre `retired`), nu mai poate fi semnat și nu mai îmbătrânește.
- **Salvare:** câmpurile noi sunt opționale (`rivalOffers`, `retired`); versiunea rămâne 15.

**Lumea AI II și dirt sheet (Faza 19, `worldEngine.ts`, `WORLD_II` în `balance.ts`)**
- **Stiluri de booking (`Promotion.bookingStyle?`, lipsă = dedus din product: `inRingWeight >= 0.6` Workrate, `<= 0.4` Stars, altfel Story):** `styleAiCard` se aplică după `bookAiCard`. Workrate: Main Event-ul primește `StealTheShow` și 3 minute în plus. Story: meciurile feud-ului primesc `Story`. Stars: meciurile de cel mult 8 minute primesc `ShortAndSweet`. La un PPV, Main Event-ul singles primește stipulația stilului (Workrate Ladder, Story Cage, Stars NoDQ). Show-urile AI au acum `day` (duminica săptămânii).
- **Competiție:** show-urile AI rulează duminica, acasă (`plannedAiShows`). Un show (al jucătorului sau AI, nu house show) cu un concurent în aceeași zi și regiune (`rivalShow`: cel mai prestigios) primește `Show.rival`; cererea de bilete (și de PPV) se înmulțește cu `1 - 0.4 × rival / (prestige + rival)` (`rivalShare`). `ShowFinance.lostToRival` = spectatorii pierduți, afișați la finanțele show-ului.
- **Dirt sheet (`worldNews`):** știri noi `result` (câștigătorul Main Event-ului, învinșii, nota show-ului), `titleChange` (campion nou; un titlu devenit vacant nu e știre) pentru fiecare show, inclusiv ale jucătorului (`showNews`), și `rumour` pentru fiecare ofertă rivală nouă din licitații (`rumourNews`). Pagina World le filtrează (All, Results, Contracts, Injuries, Rumours) și arată clasamentul de rating-uri al săptămânii trecute (`ratingsWar`: cel mai bun show TV / PPV al fiecărei promoții).
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15.

**UI/UX de tip TEW (Faza 20)**
- **Roster (`lib/roster.ts`):** trei liste: rosterul jucătorului, toată lumea (wrestlerii neretrași) și shortlist-ul. Filtre noi (`matchesFilter`): vârstă minimă / maximă, popularitate minimă (globală sau într-o regiune aleasă), contract (`ContractStatus`: Mine, Elsewhere = exclusiv în altă parte, PerAppearance, Free) și sănătate. Coloane noi: popularitatea în regiunea aleasă, psychology, mic, charisma, star quality, contract (săptămânile rămase la jucător sau promoția). Sortarea după contract pune primele contractele care expiră curând.
- **Preferințe de interfață (`store/uiStore.ts`, localStorage `wrestling-game-ui`, separat de salvarea jocului):** coloanele ascunse (noile coloane sunt ascunse implicit), filtrele salvate cu nume și shortlist-ul (steaua de pe rând).
- **Comparare (`ComparePanel`):** 2-3 wrestleri bifați, abilitate cu abilitate; cea mai bună valoare din fiecare rând e evidențiată (vârsta, oboseala și uzura: cea mai mică).
- **Previziune în Booker (`previewCard` în `showPipeline.ts`):** `runShow` cu varianța la mijloc (`rng = 0.5`) pe segmentele valide, cu popularitatea din regiunea show-ului următor și tipul lui (TV / PPV); nu schimbă nimic. Nota show-ului apare doar când tot cardul e valid. E aceeași notă pe care ar da-o un show rulat fără noroc în niciun sens.
- **Copierea cardului (`copyCard`, `copyLastCard`):** cardul ultimului show principal al jucătorului, cu id-uri noi și fără rezultate. Segmentele cu cineva fără contract sau accidentat se omit; titlurile care nu mai sunt ale jucătorului și run-in-urile indisponibile se scot.
- **Store pe slice-uri:** nu a fost nevoie încă (performanța e bună); rămâne pentru când lumea crește.

**Editor și pachete de date (Faza 21, `data/pack.ts`, `data/packEdit.ts`, `types/pack.ts`)**
- **Pachet (`DataPack`, `format: 'wrestling-game-pack'`, versiunea 1):** nume, descriere, data de start, promoția jucătorului, wrestleri, promoții, contracte, titluri, tag team-uri și chimii. `expiresWeek` e relativ la start (săptămâna 1 = prima săptămână a jocului), ca în seed. Pachetul implicit (`seedPack`, id `default`) e baza de date a jocului și rămâne ficțional; pachetele utilizatorilor stau separat de salvări, în localStorage `wrestling-game-packs` (`store/packStore.ts`).
- **Validare:** `parsePack` verifică forma (aceleași parsere ca seed-ul și salvările) și aruncă eroare cu calea câmpului. `packErrors` verifică legăturile: id-uri unice, promoția jucătorului există, contracte spre wrestleri și promoții existente (cel mult un contract exclusiv și niciunul în plus, un singur contract pe promoție, cel puțin până în săptămâna 1), titluri cu 1 campion (Tag: 2) sau vacante, campioni cu contract la promoția titlului, echipe cu doi wrestleri diferiți, chimii valide, ponderi de produs cu suma 1, data de start de la 1990. Un pachet cu erori nu poate porni un joc.
- **Joc nou:** `createInitialGameData(seed, startDate, pack?)` folosește pachetul în locul seed-ului (aceleași pași: regiuni, rețele AI, decalarea contractelor). `newGameFromPack` șterge salvarea și pornește din pachet; pagina Save alege pachetul la „New game”.
- **Editor (pagina Editor):** pachetul implicit e doar de citit; se copiază (`New from default`) sau se pornește din jocul curent (`packFromGame`: contractele devin relative la săptămâna curentă, titlurile păstrează domnia curentă, fără retrași, accidentări, oboseală, contracte media și sponsori). Se editează wrestlerii (atribute, personalitate, gimmick, un contract), promoțiile (bani, prestigiu, regiune, produs, stil AI), titlurile (promoție, nivel, prestigiu, campioni) și echipele. Operațiile (`packEdit.ts`) păstrează coerența: un wrestler mutat la altă promoție își lasă titlurile vacante și iese din echipele celei vechi; ștergerea unui wrestler sau a unei promoții curăță tot ce ține de ea (promoția jucătorului nu se poate șterge). Pachetele se salvează, se exportă și se importă ca `.json` (un id care se suprapune primește unul nou).
- **Salvare:** neschimbată (versiunea 15); pachetele nu fac parte din salvare.

**Developmental (după child companies din TEW IX, `developmentEngine.ts`, `DEVELOPMENT` în `balance.ts`)**
- **Filiale (`Promotion.parentId`):** o promoție AI care aparține alteia (seed: CHW Proving Ground a jucătorului, Apex Next a lui Apex; ficționale, cu câte un titlu și tineri în roster). Își rulează singură show-ul săptămânal (booking AI cu stilul ei), dar nu are bani proprii: la final de săptămână soldul ei trece la mamă (`settleChildFinances`; la jucător, registru `Developmental`). Nu semnează pe nimeni, nu licitează și nu ia parteneri media sau sponsori; mama și filiala nu își fac concurență (`rivalShow`). Un pachet validează că mama există, nu e ea însăși filială, și că promoția jucătorului nu e filială.
- **Trimis jos / adus sus:** contractul (aceleași condiții, plătit tot de familie) trece de la mamă la filială sau invers (`moveContract`). Cine pleacă dintr-o promoție a familiei își lasă titlurile vacante acolo, iese din storyline-uri, facțiuni și din cardul în lucru (`moveDevelopmental`; știri `sentDown` / `calledUp`). Pagina Contracts arată și contractele de la filială; reînnoirea și concedierea se fac tot acolo.
- **Antrenament:** în fiecare săptămână, un wrestler neaccidentat de la o filială primește +1 la o abilitate de ring aleasă la întâmplare, cu șansa 25% până la 23 de ani și 12% până la 28, fără să treacă de 80. Peste 28 de ani nu mai aduce nimic. Popularitatea o câștigă din show-urile filialei, în regiunea ei.
- **AI:** mamele AI reînnoiesc și contractele filialei (tinerii de cel mult 25 de ani rămân chiar dacă nu sunt populari). În fiecare săptămână aduc sus cel mai popular wrestler al filialei cu popularitate `>= 45` și trimit jos cel mai tânăr wrestler de cel mult 25 de ani cu popularitate `< 30`, cât timp filiala are sub 10 wrestleri. Filiala jucătorului o gestionează jucătorul (pagina Developmental).
- **Nu există încă:** împrumutul pentru un singur show (borrow din TEW) și schimbarea bookerului filialei.
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15. Salvările vechi nu primesc filialele (pornesc doar într-un joc nou sau dintr-un pachet).

**Abilități extinse și învățare (după TEW IX, `skillEngine.ts`, `SKILLS` în `balance.ts`)**
- **Abilități noi (`Wrestler.skills?: Partial<ExtraSkills>`, 0-100):** basics, consistency, safety, toughness, acting, experience, respect. O valoare lipsă se deduce stabil (`skillsOf`) din vârstă, abilitățile existente și id (±10), deci salvările și seed-ul nu au nevoie de migrare. Experiența dedusă ≈ `(vârsta - 17) × 4`.
- **Efecte în meci (`calculateInRingPerformance`):** basics sub 40 → `-(40 - basics) × 0.2` și nota „looked sloppy on the basics”; experiența `(experience - 50) / 25` (±2). **Consistency:** înainte de nota meciului, fiecare participant dă cu zarul o seară proastă cu șansa `(100 - consistency) × 0.2%` → `-8` la performanță, nota „had an off night”.
- **Accidentări (`injuryChance`):** fiecare adversar cu safety sub 50 adaugă `0.04%` pe punct; totul se înmulțește cu `1.2 - toughness / 250`.
- **Angle-uri:** Interview și Turn iau 15% din charisma și le dau actoriei.
- **Potențial (`Wrestler.potential?`, lipsă = dedus: `cea mai bună abilitate + max(0, 30 - vârsta) × 1.5 + 0..10`, cel mult 95):** plafonul până la care abilitățile de ring și basics pot crește prin învățare, dezvoltarea de la anul nou (stamina e exceptată) și antrenamentul de la filială. O abilitate deja peste el nu scade din cauza asta.
- **Învățare (`learnFromShow`, pasul 8 din `playShow`, nu la house shows):** un meci de cel puțin 5 minute dă experiență +1 cu șansa 25% (50% de la 10 minute). Dacă un adversar e mai bun cu cel puțin 5 la o abilitate de ring (sau basics), șansa `15% × factorul de vârstă` de +1 la abilitatea cu diferența cea mai mare. Un angle de cel puțin 3 minute cu un partener mai bun cu 5 la mic sau actorie: `8% × factorul de vârstă` de +1. Factorul de vârstă: până la 25 ×1.5, până la 30 ×1, până la 34 ×0.5, apoi ×0.2.
- **Respect:** la anul nou se apropie cu 3 puncte de `30 + experience × 0.3 + popularity × 0.3`. Deocamdată doar se afișează; îl vor folosi road agents (personalul).
- **UI:** profilul are cardul Career (abilitățile noi, potențialul și viteza de învățare); editorul de pachete le editează. Testele folosesc în fixture valori neutre (consistency și safety 100, restul 50).
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15.

**Personal (după TEW IX, `staffEngine.ts`, `STAFF` în `balance.ts`)**
- **Schemă:** `StaffMember { id, name, age, role, skill, respect, promotionId?, wagePerMonth? }`, rolurile `Referee`, `PlayByPlay`, `Colour`, `RoadAgent`. `GameData.staff`; contractele nu expiră (ca „ongoing” din TEW). Seed ficțional (`staff.json`): fiecare promoție (și filialele) are echipa ei, plus 6 liberi.
- **Anul nou (`ageStaff`):** personalul îmbătrânește cu 1 an. Până la 35 de ani skill-ul crește cu 0-2, de la 55 scade cu 0-2. De la 62 de ani se retrag cu șansa `(vârsta - 60) × 10%`, la 75 sigur, și dispar; AI-ul își angajează apoi înlocuitori.
- **Echipa unui show (`crewOf`):** cel mai bun angajat al promoției din fiecare rol; la road agents scorul e `skill + (respect - 50) / 5`. Se transmite prin `ShowPipelineInput.crew` → `SimulationContext.crew` (jucătorul, AI-ul, house shows, previziunea din Booker). Fără `crew` nu există niciun efect (teste).
- **Efecte:** arbitrul aduce `(skill - 50) / 25` la fiecare meci (fără arbitru `-5`; sub 30, nota „botched the count”). Road agentul aduce `(scor - 50) / 25` la fiecare segment. Ambele se adaugă la finalul `simulateSegment`. Comentariul (doar TV / PPV, în `runShow` după nota show-ului): calitate = media play-by-play și colour (fără colour: play-by-play × 0.8), nota primește `(calitate - 50) / 10`; fără play-by-play nota scade cu 20%. `Show.crew` păstrează cine a lucrat și efectul comentariului (pagina de rezultate îl arată).
- **Bani:** salariul cerut `300 + skill × 30` pe lună (rotunjit la $50). La final de săptămână fiecare promoție își plătește personalul (`payStaff`, înaintea decontării filialelor; la jucător registru `Wages`, „Staff wages”). Concedierea costă 4 săptămâni de salariu.
- **AI (`aiHireStaff`):** după plată, fiecare promoție AI (și filialele AI, cu banii mamei) care nu are pe nimeni într-un rol angajează cel mai bun liber pe care și-l permite (6 salarii lunare).
- **Pagina Staff:** personalul jucătorului și al filialelor lui (cine lucrează show-urile, rolurile lipsă, salariul săptămânal, concediere) și cei liberi (angajare pentru promoția aleasă).
- **Salvare și pachete:** o salvare sau un pachet fără personal primește personalul din seed; membrii unei promoții care lipsește devin liberi (`freeOrphans`). Pachetele îl păstrează și îl validează (id-uri unice, promoții existente). Editorul are tab-ul Staff (nume, rol, vârstă, skill, respect, promoție).

**Assistant booker (după TEW IX, `assistantEngine.ts`, `ASSISTANT` în `balance.ts`)**
- **Rol de personal:** `StaffRole` `Booker` („Assistant booker”), angajat ca restul personalului (pagina Staff, salariu după skill). Seed: Lena Marsh la CHW (58) și doi liberi (Marcus Hale 76, Toby Reyes 38). AI-ul nu angajează bookeri (își face singur cardurile).
- **Ce face (`assistantBook`, butoanele din Booker):** folosește booking-ul AI (`bookAiCard`) pe rosterul jucătorului (cu contract sau împrumutați, neaccidentați):
  - Book whole card: un card nou în locul celui în lucru (cu confirmare);
  - Fill the card: cardul lui cu wrestlerii care nu sunt deja pe card, pus înaintea segmentelor jucătorului (care rămân Main Event);
  - Add a match / Add an angle: cel mai important meci, respectiv angle-ul, din cardul lui, adăugat la începutul cardului.
- **Skill:** sub 40 pune în joc doar titlul principal; de la 40 folosește și feud-ul activ, titlul secundar, titlul tag și echipele; de la 70 aplică și stilul promoției (`styleAiCard`: aims, durate, stipulația de la PPV). Titlurile deja puse în joc pe card și cele ai căror campioni nu sunt liberi nu se folosesc. Segmentele rămân editabile.
- **Limite:** ca la AI, cel mult 6 wrestleri în meciuri pe card; nu creează storyline-uri, aliați, run-in-uri sau turn-uri.
**Mărimea companiei și percepția (după TEW IX, `sizeEngine.ts`, `SIZE` în `balance.ts`)**
- **Mărime (`companySize`, derivată din prestigiu, nu se salvează):** Insignificant (< 10), Tiny (10), Small (20), Medium (35), Big (50), Huge (65), Titanic (80). În TEW mărimea vine din popularitatea regională; aici prestigiul ține locul ei. Seed: CHW Medium, Apex Huge, Undertow Small, CHW Proving Ground Tiny, Apex Next Small.
- **Producție:** costul de producție al fiecărui show se înmulțește cu mărimea (Insignificant 0.3, Tiny 0.5, Small 0.75, Medium 1, Big 1.5, Huge 2, Titanic 3), în `calculateShowFinance`.
- **AI sub minim (`aiFillRoster`, la începutul săptămânii, după licitații):** o promoție AI (nu filialele) sub minim semnează direct cei mai populari agenți liberi pe care și-i permite (`money >= (salariile lunare ale familiei + salariul nou) × 6`), cel mult 2 pe săptămână, exclusiv pe 52 de săptămâni, la cerere. Absolvenții rezervați jucătorului sunt excluși; ofertele rivale pentru cei semnați dispar.
- **Roster minim (`applyRosterMinimum`, la final de săptămână, după decontarea filialelor):** Tiny 4, Small 6, Medium 8, Big 10, Huge 12, Titanic 14 wrestleri neretrași sub contract la promoție și filialele ei. Sub minim, prestigiul scade cu 1 pe săptămână. Filialele și companiile Insignificant sunt scutite. Antetul arată mărimea și, când lipsesc wrestleri, `roster x/minim` cu roșu.
- **Percepție (`perceptionOf`):** popularitatea wrestlerului în regiunea de bază a companiei comparată cu prestigiul ei: Major Star peste prestigiu + 6, Star >= 90%, Well Known >= 75%, Recognisable >= 50%, altfel Unknown. Profilul o arată (față de angajator sau, la agenții liberi, față de promoția jucătorului).
- **Efecte:** cererea salarială ×1.2 pentru un Major Star și ×0.9 pentru un Unknown (`askingWage`; se aplică și la „salariul corect” din moral). Un Major Star cu push sub Upper Midcard pierde 2 moral pe săptămână. Main Event-ul unui show (ultimul segment) cu participanți în medie Unknown (rang mediu sub Recognisable / 2) primește `-3` în `runShow`.
- **Nu există încă:** pragurile de storyline pe mărime din TEW, pauza de 6 luni după o scădere din Big, merchandise pe niveluri.

**Școli de antrenament (după TEW IX, `schoolEngine.ts`, `SCHOOLS` în `balance.ts`)**
- **Schemă:** `TrainingSchool { id, name, region, kind: School | Dojo, facility 1-6, training 1-5, ownerId?, affiliateIds?, lastGraduationYear? }`, în `GameData.schools`. Seed ficțional (`schools.json`): 5 școli independente (Iron Coast are ca afiliat Undertow) și Apex Performance Centre, dojo-ul lui Apex. `Wrestler.trainedAt` = școala care l-a format.
- **Absolvenți (`graduateYear`, la anul nou, după `applyNewYear`, o dată pe an și școală):** fiecare școală scoate `facility × 2` wrestleri de 18-23 de ani, cu nume ficționale combinate la întâmplare. Abilitățile de ring sunt `20 + training × 6 ± 10`, entertainment `25 + training × 4 ± 12`, potențialul `45 + training × 6 + 0..20` (cel mult 95). Popularitatea e 3-12 în regiunea școlii și jumătate în rest. Push Jobber, gimmick „Rookie”. Știre `graduated`.
- **Cine îi ia:**
  - Dojo-ul unei promoții AI: proprietarul îi semnează pe toți (la filiala lui dacă are una), exclusiv pe 52 de săptămâni, la cerere.
  - Dojo-ul jucătorului sau o școală la care jucătorul e afiliat: jucătorul are drept de prim refuz 8 săptămâni (`GameData.firstRefusal`). Licitațiile AI îi exclud (`BiddingInput.reserved`); jucătorul îi semnează din Contracts.
  - O școală cu afiliați AI (fără jucător): primul afiliat îi semnează pe cei cu potențial `>= 70`, dacă are 6 salarii în bani.
  - Restul sunt agenți liberi.
- **Bani:** costul săptămânal al unei școli e `500 + facility × 200 + training × 300`. Proprietarul plătește tot, fiecare afiliat 25% (`paySchools`, la final de săptămână, după personal; registru `Training`). Un dojo propriu costă $50,000 (pornește cu facility 3, training 2). Îmbunătățirile costă +1 facility $40,000 și +1 training $60,000. Închis, dojo-ul devine școală independentă.
- **Pagina Schools:** toate școlile (absolvenți pe an, nivel, cost, cine le conduce), afilierea, dojo-ul propriu (construire, îmbunătățiri, închidere), absolvenții cu drept de prim refuz și absolvenții recenți.
- **Editor:** tab-ul Schools (nume, regiune, facility, training, proprietar pentru dojo, un afiliat).
- **Salvare și pachete:** o salvare sau un pachet fără școli le primește pe cele din seed; proprietarii și afiliații care lipsesc se scot (`cleanSchools`). Prima promoție de absolvenți vine în ianuarie.

**Relații între wrestleri (după TEW IX, `relationshipEngine.ts`, `RELATIONSHIPS` în `balance.ts`)**
- **Schemă:** `Relationship { aId, bId, type: Family | Personal | Romance | Mentor, level? }`, în `GameData.relationships`. Personal are nivelul -3..3, fără 0: Hatred, Hostility, Strong Dislike, Friendship, Deep Friendship, Like Family. La Mentor, `aId` e mentorul și `bId` protejatul. Seed ficțional (`relationships.json`): familia Pike, surorile Crane, rivalități și prietenii în fiecare promoție, un cuplu la Apex, doi mentori.
- **Moral (`relationshipMorale`, în `applyWeeklyMorale`):** contează doar colegii din aceeași promoție. Fiecare relație bună (familie, cuplu, mentorat, prietenie) dă +1 pe săptămână, cel mult +2. Cele rele dau nivelul lor, cel mult -3. Cine are 2+ relații rele și nicio relație bună în promoție mai pierde 2 (izolare).
- **Meciuri (`partnersModifier`, la finalul `simulateSegment`):** partenerii de pe aceeași latură care se plac (prieteni, familie, cuplu) +1, cei care nu se plac -2, cu notă. Totalul pe segment e limitat la ±2. Adversarii nu contează (pentru ei e chimia). Se transmite prin `ShowPipelineInput.relationships` → `SimulationContext.relationships` (jucător, AI, house shows, previziunea din Booker).
- **Mentorat (`mentorTraining`, la final de săptămână, după antrenamentul de la filiale):** un protejat sănătos, în aceeași promoție cu mentorul, are șansa `12% × factorul de vârstă` de +1 la abilitatea de ring (sau basics) unde mentorul îl întrece cel mai mult, fără să treacă de potențial. Un mentor are cel puțin 30 de ani și experiență 60; protejatul cel mult 25 de ani și un singur mentor; nu se pot certa. Jucătorul alege mentorii din profil (`setMentorship`, doar wrestleri din rosterul lui).
- **Evoluție (`evolveRelationships`, la final de săptămână):** fiecare relație personală dintre colegi are 3% șansă să se schimbe cu 1: în sus dacă amândoi au moral `>= 60`, în jos dacă unul are sub 35 (la 0 dispare). În fiecare promoție, o pereche nouă de colegi are 10% șansă să devină prieteni (moral mediu `>= 50`) sau să nu se placă. Familia, cuplurile și mentoratul nu se schimbă.
- **Profil:** cardul Relationships (relațiile, alegerea și încheierea mentoratului).
- **Editor:** tab-ul Relationships (wrestler, tip, nivel, wrestler). Un pachet fără relații arată relațiile din seed dintre wrestlerii lui; prima modificare le copiază în pachet. Validarea cere doi wrestleri diferiți, existenți.
- **Cupluri noi:** o prietenie de nivel 2+ între doi colegi de 20-45 de ani, niciunul într-un cuplu, are 1% șansă pe săptămână să devină cuplu.
- **Rude noi:** un absolvent are 10% șansă să fie ruda unui wrestler activ: îi ia numele de familie și primesc o relație Family.
- **Nu există încă:** incidente legate de dușmani.
- **Salvare și pachete:** o salvare sau un pachet fără relații le primește pe cele din seed; relațiile cu wrestleri care lipsesc se scot (`cleanRelationships`). Versiunea rămâne 15.

**Clauze de contract (după TEW IX, `contractEngine.ts`, `CLAUSES` în `balance.ts`)**
- **Schemă:** `Contract.clauses?` și `ContractOffer.clauses?`: `ContractClauses { creativeControl?, ironClad?, signingBonus? }`. `signContract` le păstrează doar dacă există măcar una (`hasClauses`).
- **Negociere (`evaluateOffer`):** cererea se înmulțește cu `clauseFactor` (creative control ×0.85, iron clad ×0.9), apoi se compară cu `offerValue` = salariul lunar + prima de semnare × 1.1 / lunile contractului. O ofertă rivală rămâne pragul minim. Intervalul auzit de jucător ține cont de clauze și de primă.
- **Prima de semnare:** se plătește la semnare din banii promoției (registru `Wages`, „Signing bonus”). Fără bani, negocierea răspunde `cantAfford`.
- **Creative control (`creativeControlMorale`, în `applyWeeklyMorale`):** un wrestler care pierde în show-ul săptămânii un meci în fața unei laturi al cărei cel mai popular membru e mai puțin popular decât el pierde 5 moral.
- **Iron clad:** concedierea costă tot salariul săptămânal rămas, nu cel mult 4 săptămâni.
- **Moral:** „salariul corect” (Faza 12) se înmulțește cu `clauseFactor`, ca un contract cu clauze să nu pară prost plătit.
- **UI:** pagina Contracts are în negociere prima de semnare și bifele Creative control și Iron clad; contractele din roster arată `CC` și `IC`.
- **AI (`aiClausesFor`, `aiOffer`):** dă creative control unui Major Star (percepția față de promoție) și iron clad unui wrestler cu popularitate `>= 70`. La reînnoiri, salariul e cererea × `clauseFactor`; la licitațiile câștigate, clauzele se adaugă la salariul licitat. Semnările la expirare cu oferta rivală (`signExpiringWithRivals`) rămân fără clauze. La reînnoiri, un wrestler cu popularitate `>= 60` primește o primă de semnare de 2 salarii lunare, iar salariul lunar scade cu cât valorează prima. Primele contractelor AI noi se plătesc din banii promoției (filialele: ai mamei) la final de săptămână (`chargeSigningBonuses`).
- **Bonus pe victorii (`ContractClauses.winBonus`):** suma plătită pentru fiecare meci câștigat (latura câștigătoare) în show-urile promoției, inclusiv house show-ul. În negociere valorează `winBonus × 1.5` pe lună. Jucătorul îl plătește la final de săptămână (`winBonuses`, registru `Wages`, „Win bonuses”). AI-ul dă wrestlerilor cu popularitate `>= 55` un bonus de 3% din salariul lunar (rotunjit la $100), cu salariul scăzut pe măsură.
- **Travel (`ContractClauses.travel`):** compania plătește drumul la fiecare apariție într-un show principal (nu house show): $200, $800 când show-ul e în afara regiunii de bază. Cererea ×0.95 (în `clauseFactor`). Jucătorul plătește la final de săptămână (`travelCosts`, registru `Production`, „Travel”). AI-ul nu oferă clauza.
- **AI:** bonusurile pe victorii și drumurile promoțiilor AI se scad la final de săptămână (`chargeAiClauseCosts`; filialele: plătește mama).
- **Nu există încă:** clauze de house shows.
- **Salvare:** câmpurile noi sunt opționale; versiunea rămâne 15.

**Merchandising pe niveluri (după TEW IX, `merchEngine.ts`, `MERCH` în `balance.ts`)**
- **Schemă:** `Promotion.merchLevel?` 0-4; lipsă = 1 (Basic).

  | Nivel | Vânzări la show | Online / săptămână | Cost / săptămână | Prestigiu minim |
  |---|---|---|---|---|
  | None | ×0 | – | – | – |
  | Basic | ×1 | – | – | – |
  | Standard | ×1.6 | ×1.5 | $3,000 | 20 |
  | Premium | ×2.3 | ×3.5 | $8,000 | 35 |
  | Global | ×3 | ×7 | $20,000 | 60 |

- **La show (`calculateShowFinance`):** merchandise-ul din Faza 16 se înmulțește cu factorul nivelului.
- **Online (`weeklyMerch`, la final de săptămână, după școli):** `media popularității celor mai populari 5 wrestleri ai promoției × prestige × factorul online`, minus costul nivelului. La jucător, registrul `Merchandise` are „Online store” și „Merchandise line”. Filialele nu au merchandising propriu.
- **Schimbarea nivelului (`changeMerchLevel`):** urcarea cere prestigiul minim și costă 2 săptămâni din costul noului nivel; coborârea e gratuită. Nivelul nu scade singur dacă prestigiul scade.
- **AI (`aiMerchMoves`, după `weeklyMerch`):** urcă la cel mai mare nivel permis la care vânzările online acoperă singure costul, dacă are de 3 ori costul de pornire. Coboară un nivel când online-ul nu mai acoperă costul (nu sub Basic).
- **Pagina Finances:** cardul Merchandise arată nivelurile, cât ar aduce online fiecare acum, costurile, vedetele care vând și schimbarea nivelului.
- **Pe wrestler (`sellerPull`, `salesByWrestler`):** fiecare vedetă vinde după `popularitate × (0.8 + gimmick / 250)`; online-ul folosește media acestor valori și se împarte între vedete. Cardul Merchandise arată vânzările fiecăreia.
- **Salvare:** câmpul e opțional; versiunea rămâne 15.

**Relații între companii (după TEW IX, `companyEngine.ts`, `COMPANIES` în `balance.ts`)**
- **Schemă:** `GameData.companyRelations?: Record<"a|b", number>` (id-uri sortate, -100..100). Filialele folosesc relația mamei; în familie relația e 100. Etichete (`stanceOf`): War `<= -60`, Hostile `<= -20`, Friendly `>= 20`, Alliance `>= 60`, altfel Neutral (Family pentru propria familie). Seed: CHW–Apex -30, CHW–Undertow 30, Apex–Undertow -10. Un joc dintr-un pachet pornește neutru.
- **Război (`warRival`):** când o companie e în război cu concurentul din aceeași zi și regiune (Faza 19), prestigiul concurentului contează ×1.5 în `rivalShare`. Se aplică la show-urile jucătorului și la cele AI.
- **Împrumuturi (`loanQuote`, `GameData.loans`):** jucătorul împrumută un wrestler sub contract la o companie Friendly sau mai bună (sau la filiala lui, gratuit) pentru show-urile săptămânii curente. Taxa e 2 salarii săptămânale, minim $500, și merge la compania wrestlerului (registru `Wages`, „Loan”). Wrestlerul împrumutat poate fi programat ca unul cu contract (`signedIdsOf`, `selectBookableIds`), dar nu primește salariu per apariție. Împrumuturile se șterg la final de săptămână.
- **Evoluție (`weeklyRelations`, la final de săptămână, după toate mișcările de contracte):**
  - fiecare relație are 25% șansă să se apropie cu 1 de 0;
  - un wrestler semnat de la altă companie (din afara familiei) aduce -10;
  - fiecare show principal cu un concurent în aceeași zi și regiune aduce -1;
  - un împrumut folosit într-un show aduce +3 cu compania care l-a dat.
- **Jucătorul (pagina World, cardul Company relations):** relația cu fiecare companie, împrumutul unui wrestler, un gest de bunăvoință ($10,000 pentru +10, registru `Production`) și declararea războiului (relația coboară la -60).
- **Împrumuturi AI (`aiLoans`, la final de săptămână, înaintea show-urilor AI):** o promoție AI (nu filialele) cu mai puțin de 6 wrestleri sănătoși împrumută cel mult 2 wrestleri, cei mai populari, de la cea mai prietenoasă companie AI (Friendly sau mai bine, niciodată de la jucător sau de la filialele lui). Compania care împrumută trebuie să aibă ea însăși cel puțin 8 wrestleri sănătoși. Taxa e aceeași. `TalentLoan.borrowerId` = cine a împrumutat (lipsă = jucătorul). Știre `loan`.
- **Card AI:** în `runAiWeek`, un wrestler împrumutat altcuiva în acea săptămână (inclusiv jucătorului) lipsește de pe cardul companiei lui, iar cei împrumutați de ea intră pe card.
- **Diplomație AI (`aiDiplomacy`, după `weeklyRelations`):** fiecare relație dintre companii-mamă cu nivelul `<= -45` (încă nu război) are 10% șansă pe săptămână să devină război (-70). Una `>= 45` (încă nu alianță) are aceeași șansă să devină alianță (70). Când una dintre companii e a jucătorului, declară cealaltă. Știri `war` / `alliance`.
- **Bunăvoință AI (în `aiDiplomacy`):** o relație între -45 și 0 are 5% șansă pe săptămână de un gest de bunăvoință (+10, costă $10,000) din partea unei companii AI cu cel puțin $100,000. Jucătorul nu plătește niciodată. Știre `goodwill`.
- **Schimburi (`tradeWrestlers`, cardul Trade din profilul unui wrestler exclusiv al altei companii):** jucătorul oferă unul dintre wrestlerii lui exclusivi. Valoarea (`tradeValue`) = `popularity + potențial / 4 + max(0, 30 - vârsta) / 2`. Compania acceptă (`evaluateTrade`) dacă relația e peste -20 și valoarea oferită `>= valoarea cerută × (1 - relație / 400)`. Fiecare preia contractul celuilalt, cu aceleași condiții (`swapContracts`); plecările curăță titlurile, storyline-urile, facțiunile și cardul; relația crește cu 5. Știri `traded`. AI-ul nu propune schimburi.
- **Schimburi AI (`aiTrades`, la final de săptămână, după diplomație):** două companii-mamă AI cu relația Friendly sau mai bine au 3% șansă pe săptămână să-și schimbe perechea de wrestleri exclusivi, sănătoși, cu valorile cele mai apropiate (cel mult 10 diferență). Campionii și wrestlerii din storyline-uri nu se schimbă. Relația +5, știri `traded`. AI-ul nu propune schimburi jucătorului.
- **Salvare:** câmpurile noi sunt opționale; o salvare fără relații primește relațiile din seed. Versiunea rămâne 15.

**Arhiva istoriei și Hall of Fame (Faza W1 din `ROADMAP_WISHLIST.md`, `historyEngine.ts`, `HISTORY` în `balance.ts`)**
- **Schemă (`types/history.ts`):** `GameData.history?: HistoryArchive { matches, shows, feuds, legends }`, păstrată toată salvarea, separată de `showHistory` și `worldShows`. `Feud.peakHeat?` = heat-ul maxim atins (`trackPeakHeat`, după fiecare show al jucătorului și după show-urile AI).
- **Show-uri și meciuri (`archiveShows`, la Run Show și la final de săptămână pentru show-urile AI; nu house shows):** pe promoție, cele mai bune 20 de show-uri după notă plus cele mai mari 10 după spectatori, și cele mai bune 50 de meciuri. Un show deja arhivat nu se adaugă din nou.
- **Storyline-uri (`archiveFeuds`):** un feud care se încheie (blow-off, heat 0, plecări, durata AI) intră în arhivă cu segmentele lui din show-urile promoției, între start și final: heat maxim, număr de segmente, nota medie, blow-off, titluri. Scor = `heat maxim × 0.4 + nota medie × 0.4 + min(segmente, 15) + blow-off 8 + titlu 5`; peste 60 e un storyline mare. Cele fără segmente nu se arhivează.
- **Legende (`crownLegends`, la anul nou):** pentru fiecare contract la o promoție-mamă, scorul (`legendScore`) = 10 pe domnie + 0.5 pe săptămână de campion la titlurile World (celelalte titluri la jumătate) + 3 pe meci în topul arhivat + 10 pe storyline mare. Domniile de dinainte de începutul jocului (`wonWeek 0`) contează ca domnii, fără săptămâni. Cu scor `>= 100` și popularitate `>= 60`, wrestlerul devine legendă a promoției pentru totdeauna (+10 respect, știre `legend`).
- **Pagina Hall of Fame (`/hall-of-fame`):** pentru promoția aleasă: legendele și cei pe drum spre statut, cei mai mari campioni (săptămânile din această salvare) și cele mai lungi domnii, cele mai mari storyline-uri, cele mai bune meciuri, show-uri și cele mai mari săli pline.
- **Săptămâna de start (`GameData.startWeek`, `selectStartWeek`):** un joc nou o salvează; o salvare veche o deduce din cel mai vechi show cunoscut (altfel săptămâna curentă). `reignLength` și `titleStats` numără o domnie de dinainte de start (`wonWeek 0`) de la ea, nu din 1990 (profil, Titles, World, Hall of Fame).
- **Salvare și pachete:** câmpul e opțional (versiunea rămâne 15); un pachet poate avea `history` (aceeași formă, `parseHistory`), ca o lume să pornească cu legende și storyline-uri istorice.
- **Următoarele faze** (rivalități, asistent cu sugestii, echipa creativă) sunt în `ROADMAP_WISHLIST.md`.

**Rivalități care își amintesc (Faza W2 din `ROADMAP_WISHLIST.md`, `rivalryEngine.ts`, `RIVALRY` în `balance.ts`)**
- **Schemă:** `HistoryArchive.rivalries?: Rivalry[]` (perechea sortată, puncte, meciuri, suma și cea mai bună notă, meciuri pentru titlu, prima și ultima săptămână, `recognizedWeek`, `revivals`, `lastRevivalWeek`). `Feud.expectation?` = nota așteptată de public la un feud reluat.
- **Puncte (`updateRivalries`, după fiecare show al jucătorului și după show-urile AI; nu house shows):** în segmentele cu cel mult 4 wrestleri, fiecare pereche de adversari (laturi diferite; într-un angle, toți) primește la un meci cu nota `>= 55` `(nota - 50) / 10` puncte, +2 dacă e pentru titlu; la un angle cu nota `>= 60`, +1. Într-un feud activ între ei, punctele ×1.5. O pereche fără puncte nu se ține minte.
- **Recunoaștere:** de la 20 de puncte și 4 meciuri. Știre `rivalry`. Dacă nu au nicio relație și amândoi au moral `>= 40`, capătă respect: prietenie de nivel 1 (`rivalRespect`).
- **Reluare (`reviveFeuds`, la orice feud nou: `startFeud`, provocări, feud-urile AI):** dacă rivalii sunt recunoscuți și ultimul lor feud (din arhivă, sau ultima reluare; fără feud, ultimul meci) s-a încheiat de cel puțin 26 de săptămâni, feud-ul pornește cu heat în plus `min(30, puncte / 2) × 0.5^reluări` și cu `expectation` = media notelor meciurilor lor. Dacă acum se urăsc (relație personală `<= -2`), nu există nostalgie. Știre `revival`.
- **Așteptări (`expectationHeat`, în `applyShowHeat`):** un meci între rivalii unui feud reluat cu nota `>= expectation` aduce +5 heat („lived up to the legend”), unul cu peste 10 sub ea -5 („Fans remember it better than this”).
- **UI:** Hall of Fame are „Great rivalries” (toate promoțiile); profilul are cardul Rivalries (puncte, medie, cea mai bună notă, dacă e gata de reluare); pagina Feuds arată așteptarea unui feud reluat.
- **Joc nou:** `createInitialGameData` pune mereu `history` (gol sau din pachet), ca un joc nou să nu moștenească arhiva celui vechi (`setState` face merge; asta strica și determinismul simulării de referință).

**Asistentul cu sugestii (Faza W3 din `ROADMAP_WISHLIST.md`, `suggestionEngine.ts`, `SUGGESTIONS` în `balance.ts`)**
- **Doar sugestii:** `assistantSuggestions` le calculează din starea jocului (nu se salvează); fiecare are un text, o prioritate și, opțional, o acțiune (`bookMatch`, `startFeud`, `open`). Cel mult 6, după prioritate.
- **Fără assistant booker (sau skill sub 40):** PPV în cel mult 7 zile cu cardul gol; titlu nepus în joc de 3+ săptămâni (cu meciul gata: campionul contra celui mai popular și în formă, la titlurile individuale); contractul unui wrestler cu popularitate `>= 40` care expiră în cel mult 4 săptămâni.
- **Cu booker de la 40:** în plus storyline-uri care n-au apărut în ultimele 2 show-uri (cu meciul gata dacă rivalii sunt sănătoși), wrestleri cu momentum `>= 75` sub Upper Midcard, cei mai populari 2 wrestleri sănătoși nefolosiți în ultimele 3 show-uri și rivalitățile recunoscute gata de reluare (buton: pornește feud-ul, cu nostalgia din Faza W2).
- **Ascundere:** `hideSuggestion` salvează în `GameData.hiddenSuggestions` (id → săptămâna); o sugestie ascunsă revine după 4 săptămâni dacă e tot valabilă. Id-ul se schimbă când situația se schimbă (titlul e apărat, apare un show nou).
- **UI:** cardul Assistant din Booker (`AssistantPanel`). `addSuggestedMatch` pune meciul pe card (câștigătorul îl alege jucătorul; un meci existent pentru același titlu e înlocuit).
- **Salvare:** câmpul e opțional; versiunea rămâne 15.

**Echipa creativă și energia creativă (Faza W4 din `ROADMAP_WISHLIST.md`, `creativeEngine.ts`, `CREATIVE` în `balance.ts`)**
- **Scriitori:** `StaffRole` `Writer`, angajați ca restul personalului. Seed ficțional: Iris Kade la CHW (62), Owen Sallow (74) și Mira Banks (60) la Apex, Tomas Reed (55) la Undertow, plus trei liberi (Cleo Vance 78, Ned Harlow 58, Lila Fenn 44). AI-ul nu angajează scriitori. Calitatea echipei (`writersQuality`) = media celor mai buni 2 scriitori ai promoției.
- **Energia (`GameData.creativeEnergy`, 0-100, lipsă = 100):** doar pentru promoția jucătorului; AI-ul nu e afectat.
- **Consum (`showCreativeCost`, după fiecare show al jucătorului):** 8, plus 3 pentru fiecare meci cu o pereche de adversari care s-a mai întâlnit în ultimele 4 săptămâni, 2 pentru fiecare tip de angle repetat în același show și 2 pentru fiecare stipulație folosită și în ultimele 4 săptămâni; cel mult 30.
- **Refacere (`weeklyCreativeRegen`, la final de săptămână):** `6 + calitatea / 8` (de exemplu +14 cu scriitori de 64); fără scriitori +4.
- **Efecte (prin `ShowPipelineInput.creativeEnergy` → `SimulationContext.creativeEnergy`):** de la 80 (Inspired) angle-urile primesc +1; între 40 și 79 (Fresh) nimic; sub 40 (Tired, sub 20 Burnt out) angle-urile pierd `(40 - energie) / 10`, cel mult 4 („The writing felt stale.”), iar câștigurile de heat din `applyShowHeat` se înmulțesc cu `0.5 + energie / 80` (pierderile rămân întregi). Meciurile nu sunt atinse. Previziunea din Booker folosește energia curentă.
- **UI:** cardul de energie creativă din Booker (bara, starea, efectul, refacerea pe săptămână și cât costă cardul în lucru, cu repetările); pagina Staff are rolul Writer.
- **Salvare:** câmpul e opțional; o salvare veche pornește cu energia plină. Versiunea rămâne 15.

**Propunerile wrestlerilor și încrederea (Faza W5 din `ROADMAP_WISHLIST.md`, `pitchEngine.ts`, `PITCHES` în `balance.ts`, `types/pitch.ts`)**
- **Schemă:** `GameData.pitches?: Pitch[]` (`kind` Feud / TitleShot / Turn / Stipulation, ținta, titlul sau stipulația, săptămâna, termenul de răspuns, `status`, termenul de livrare, nota). `GameData.trust?: Record<wrestlerId, number>` = încrederea în jucător, 0-100, lipsă = 50. Doar pentru rosterul jucătorului.
- **Propuneri noi (`generatePitches`, la final de săptămână, cu RNG-ul jocului):** un wrestler sănătos din roster, cu moral `>= 35` și fără altă propunere în curs, vine cu o idee cu șansa 4% (+3% cu momentum `>= 60`). Cel mult 2 noi pe săptămână și 4 deschise. Ideea, în ordine: într-un feud cu heat `>= 40`, un meci cu stipulația lui (după stil: aerian Ladder, tehnic Submission, brawler Hardcore, altfel Cage); o șansă la un titlu individual al cărui campion nu e cu peste 5 mai popular; un turn dacă are momentum sub 40 sau gimmick sub 45; fără feud, un feud cu un rival recunoscut (Faza W2) sau cu cel mai popular adversar liber de aliniere opusă.
- **Răspuns (`answerPitch`, cardul „Pitches from the locker room” din Booker), în 2 săptămâni:**
  - Accept: ideea intră în joc imediat: feud-ul pornește (`startFeud`, cu nostalgia W2), meciul pentru titlu (`addSuggestedMatch`), meciul cu stipulația sau angle-ul de Turn se pun pe card. Câștigătorul îl alege jucătorul. Devine promisiune, de livrat în 4 săptămâni.
  - Decline: încredere -4, moral -3.
  - Fără răspuns: expiră, încredere -2.
- **Livrare (`resolvePitches`, după fiecare show al jucătorului):** primul segment cu nota calculată care conține ideea (rivalii împreună; meciul pentru titlu cu wrestlerul; angle-ul Turn al lui; meciul cu stipulația contra rivalului). Nota `>= 60`: Done, încredere +10, moral +5; altfel Flopped, încredere -3. Nelivrată la termen: Broken, încredere -8, moral -4 (`expirePitches`). Propunerile wrestlerilor care pleacă din roster dispar; se păstrează ultimele 30 închise.
- **Efectele încrederii:** la negocieri cererea × `1 - (încredere - 50) × 0.002` (±10%, `trustWageFactor`, și în intervalul auzit); moral săptămânal +1 de la 75, -1 sub 25 (`trustMorale`). Profilul arată încrederea (bara „Trust in you”).
- **Joc nou:** `createInitialGameData` resetează propunerile, încrederea, energia creativă și sugestiile ascunse (altfel `setState` le-ar păstra din jocul vechi).
- **Salvare:** câmpurile sunt opționale; propunerile stricate se omit la încărcare. Versiunea rămâne 15.

**Scouting (Faza W6 din `ROADMAP_WISHLIST.md`, `scoutingEngine.ts`, `SCOUTING` în `balance.ts`)**
- **Cunoaștere (`knowledgeOf`, 0-100):** wrestlerii cu contract în familia jucătorului se știu complet. Ceilalți: cel puțin `popularitate × 0.8` (faima), sau cât au aflat scoutii (`GameData.scouting`, wrestlerId → valoare).
- **Ce se vede (`estimate`):** de la 90 valoarea exactă; sub 20 „?”; între ele un interval de lățime `(100 - cunoaștere) × 0.4` care conține mereu valoarea reală (poziția adevărului în interval e stabilă, din id și atribut). Potențialul se vede abia de la 60. Se aplică la abilitățile de ring, entertainment și potențial: în profil (`ScoutedStat`, `ScoutedValue`), în coloanele Roster (stil, psychology, mic, charisma, star quality) și în Compare.
- **Scouti:** `StaffRole` `Scout`, cu `StaffMember.region?` (lipsă = regiunea promoției; jucătorul o schimbă pe pagina Scouting, `setScoutRegion`). Seed ficțional: Rosa Delgado la CHW (60), Hal Brenner la Apex (72), liberi Yuki Tanabe (Asia, 74), Pablo Ferrer (America Latină, 66), Greta Lind (Europa, 58), Colin Ashe (Oceania, 46). AI-ul nu folosește scouting.
- **Săptămâna (`weeklyScouting`, la final de săptămână):** fiecare țintă de pe lista urmărită (`GameData.scoutTargets`, cel mult 3 pe scout, `toggleScoutTarget`) primește câștigul celui mai bun scout: `6 + skill / 8`, ×1.5 când wrestlerul e din regiunea scoutului (regiunea wrestlerului = a promoției lui, altfel cea în care e cel mai popular). Fiecare scout mai observă la întâmplare 3 wrestleri din regiunea lui, cu jumătate din câștig. Cei ajunși în roster ies din listă.
- **Talente ascunse:** un wrestler de cel mult 25 de ani cu potențial `>= 75` care trece de cunoaștere 60 aduce știrea `scouted` și apare pe pagina Scouting.
- **Pagina Scouting (`/scouting`):** scoutii și regiunile lor, lista urmărită (cât se știe, potențialul estimat), talentele găsite și cei mai puțin cunoscuți tineri, pe regiuni. Profilul unui wrestler din afara rosterului are raportul de scouting și butonul Scout.
- **Cardul Career:** basics, consistency, safety, toughness, acting, experience și respect se ascund la fel.
- **Sortarea în Roster** după stil, psychology, mic, charisma și star quality folosește mijlocul intervalului vizibil (`RosterInfo.knowledgeOf`); cei necunoscuți („?”) ajung la coadă, deci ordinea nu dezvăluie valorile reale.
- **Salvare:** câmpurile sunt opționale; un joc nou le resetează. Versiunea rămâne 15.

**Economie la scară reală (recalibrare pe cifrele din 2024: WWE, AEW, TNA, indie)**
Înlocuiește sumele din secțiunile de mai sus (Faza 16, 17, contracte, personal, merchandising, școli, companii); formulele care nu sunt numite aici rămân.
- **Repere:** prestigiul 90 ≈ WWE (~11,000 de spectatori la TV, bilet ~$70), 72 ≈ AEW (~4,000, ~$58), 45 ≈ TNA (~1,000, ~$42), 20 ≈ un indie mare (~250, ~$27).
- **Cererea de bilete:** `85 × e^(prestige / 18.5) × (0.6 + putere de star / 125) × tip` (TV 1, PPV 2.5, House 0.4). Cumpărările PPV (`ppvDemand`) folosesc aceeași cerere.
- **Prețul de referință (`referencePrice`):** `15 + prestige × 0.6`. Cererea la prețul `p` = `cerere × (referință / p)^1.3`, preț între $5 și $500. AI-ul, house show-urile și recomandarea din Booker folosesc referința companiei.
- **Săli:** Community Hall 800 locuri / $2,000, Theater 3,000 / $12,000, Arena 15,000 / $80,000, Stadium 50,000 / $400,000.
- **Producție:** suma unui show TV vine din mărimea companiei (Insignificant $1,500, Tiny $3,000, Small $8,000, Medium $25,000, Big $60,000, Huge $150,000, Titanic $400,000), × tipul show-ului (PPV ×3, House ×0.1). Merchandise la show: spectatori × $15 × (putere de star / 50) × nivelul de merchandising.
- **Salarii cerute:** `114 × e^(scor / 18)`, cu scor = `popularity + starQuality × 0.15 + momentum × 0.1`, apoi multiplicatorii de push, tip, durată, moral, percepție, personalitate și încredere. Piața înlocuiește factorul de prestigiu: `× e^((prestige - 50) / 40)`, deci o companie mare plătește mai mult pentru același om (în licitații câștigă de obicei compania mare). Minim $800 pe lună. Salariile contractelor din seed sunt recalculate cu formula nouă.
- **Personal:** `1000 + skill × 100` pe lună.
- **Media:** TV / streaming plătesc pe show `baseFee (TV 10,000,000, streaming 8,000,000) × notorietate/100 × reach × (prestige/100)³ × durată`, rotunjit la $1,000. PPV: `$50 × notorietate/100 × durată` pe cumpărare (minim $15); cumpărări = cererea PPV × 8 × notorietate/100 × reach. Fără parteneri: streaming propriu `200 × (prestige / 10)³ + rating × 100`, PPV propriu = cererea × 2 cumpărări × $30.
- **Sponsori pe săptămână:** Peak Protein $25,000, Ironclad $60,000, Redline $120,000, Nimbus $250,000.
- **Merchandising:** costul nivelurilor și factorul online recalibrate (Standard $90,000 / ×30, Premium $240,000 / ×60, Global $600,000 / ×120). Factorii online inițiali (×45 / ×105 / ×210) făceau Premium cea mai bună alegere din prima zi; acum Standard e cel mai bun la prestigiu ~45, Premium de la ~55, Global de la ~65.
- **Școli:** cost săptămânal `5,000 + facility × 2,000 + training × 3,000`; dojo $1,000,000, +1 facility $400,000, +1 training $600,000.
- **Companii:** împrumutul minim $5,000; bunăvoința $250,000 (AI-ul o face de la $2,500,000); travel $500 / $2,000 în afara regiunii.
- **Bani de start (seed):** CHW $6,000,000, Apex $40,000,000, Undertow $1,500,000.
- **Prestigiul crește încet (`updatePrestige`):** urcarea cu 1 cere în plus ca ultima urcare să fi fost acum cel puțin 4 săptămâni (`Promotion.lastPrestigeGain`) și ca media popularității celor mai populari 5 wrestleri ai promoției să fie cel puțin cât prestigiul. Scăderea rămâne ca înainte.
- **Dividende AI (`aiDividends`, la final de săptămână, înaintea datoriei):** o companie-mamă AI cu mai mult decât rezerva mărimii ei (Insignificant $250k, Tiny $500k, Small $2M, Medium $10M, Big $30M, Huge $80M, Titanic $250M) scoate 25% din surplus în fiecare săptămână, ca AI-ul să nu strângă sute de milioane.
- **Salvare:** `lastPrestigeGain` e opțional; versiunea rămâne 15. Salvările vechi păstrează banii și salariile lor (sume mici); un joc nou pornește la scara reală.

**Cereri de plecare (`releaseEngine.ts`, `RELEASE` în `balance.ts`)**
- **Banca (`Wrestler.benchedWeeks`, `trackBench`, la final de săptămână):** pentru fiecare wrestler sub contract, dacă promoția lui a avut cel puțin un show principal în săptămâna aceea: o apariție în oricare show al ei (meci, angle, run-in, inclusiv house show) readuce contorul la 0; un wrestler sănătos nefolosit primește +1; unul accidentat rămâne cum era. Fără show, nimic nu se schimbă. Moralul scade oricum cu -2 pe săptămână pe bancă (Faza 12).
- **Cererea (`releaseRequests`, la începutul săptămânii, după reînnoirile AI):** de la 6 săptămâni pe bancă și moral sub 35, wrestlerul cere să plece (știre `askedRelease`).
  - La o promoție AI (și filialele ei), cererea e acceptată pe loc: contractul se încheie fără compensație (știre `released`), iar plecarea curăță titlurile și storyline-urile ca orice plecare.
  - În familia jucătorului, cererea intră în `GameData.releaseRequests` (wrestlerId → săptămâna) și apare pe pagina Contracts. Let go = concediere fără compensație (`releaseWrestler(id, true)`). Refuse = -5 moral, -5 încredere, contorul de bancă de la 0. O cerere ignorată costă -2 moral pe fiecare săptămână în care wrestlerul rămâne pe bancă și dispare singură când e folosit din nou.
- **Nu toți cer plecarea:** odată îndeplinite condițiile, șansa pe săptămână depinde de personalitate (`askChance`): Loyal 8%, Professional 25%, Leader 30%, MoneyDriven 40%, Troublemaker 50%, PrimaDonna 60%.
- **Prima și timpul liber (`givePerk`, cel mult o dată la 8 săptămâni pentru același wrestler, `Wrestler.lastPerkWeek`):**
  - Prima costă un salariu lunar (registru `Wages`, „Morale bonus”) și aduce +10 moral (MoneyDriven +20, PrimaDonna +5).
  - Timpul liber aduce +8 moral, readuce banca la 0 și dă 3 săptămâni (`Wrestler.timeOffUntil`, începând cu cea curentă) în care banca nu crește și lipsa din show-uri nu scade moralul (`moraleCauses` primește săptămâna). Wrestlerul poate fi totuși programat.
  - Jucătorul le dă din profil (orice wrestler din familia lui) sau ca răspuns la o cerere (cererea dispare fără penalizare).
  - AI-ul, când unul de-al lui cere plecarea: prima pentru popularitate `>= 40` dacă mama are 6 salarii lunare în bani, timp liber pentru `>= 25`, altfel îl lasă să plece. Un gest recent (sub 8 săptămâni) nu se repetă, deci cine rămâne nefolosit pleacă la următoarea cerere.
- **Efect (simularea de 5 ani):** rosterele AI se opresc la ~25-40 de wrestleri (înainte ~78), iar moralul mediu al lumii rămâne la ~50-55 (înainte ~23). Școlile scot 32 de absolvenți pe an, dintre care ~24 rămân liberi.
- **Navigația (după biroul din TEW IX, `AppLayout.tsx`, `OfficePage.tsx`):** meniu lateral pe grupe (`NAV_GROUPS`): Office; Booking (Booker, Results, Storylines, Titles, Show history); Talent (Roster, Contracts, Scouting, Developmental, Schools, Staff); Business (Finances, Media & sponsors); World (News & companies, Hall of Fame); Game (Save & load, Editor). Sub `md` devine un rând derulabil sub antet. Office (`/office`) e pagina de start: show-ul următor, compania, „Needs your decision” (cereri de plecare, contracte care expiră în 4 săptămâni, propuneri deschise, fiecare cu legătură spre ecranul lui), vestiarul și ultimele știri. O pagină nouă intră într-o grupă, nu într-o listă plată.
- **Plafon moale al notelor (`softCap` în `runShow`, `SHOW.softCapFrom` / `softCapFactor`):** după toate bonusurile unui segment (burnout, public, percepție), punctele de peste 80 contează pe jumătate (90 → 85, 100 → 90), apoi clamp. Comentariul se aplică după, la nota show-ului. Motiv: vedetele cu popularitate 90+ plus bonusurile fixe (titlu, feud, personaje, public, vestiar, road agent) duceau show-urile AI la 99-100, iar notele mari umflau și mai mult popularitatea. În simularea de 5 ani, Apex ajunge la ~90-92 (înainte 100).
- **Tag team-uri noi la AI (`aiFormTagTeams` în `tagTeamEngine.ts`, `TAG_TEAMS` în `balance.ts`, la final de săptămână):** o promoție AI (și filialele AI) cu mai puțin de 2 echipe active își formează una pe săptămână. Candidați: sănătoși, neretrași, sub contract, nu Main Event, fără titlu individual, fără altă echipă activă. Întâi perechea cu cea mai bună chimie `TagTeam` pozitivă; altfel cel mai popular candidat cu partenerul de aceeași aliniere și popularitate cea mai apropiată (cel mult 20 diferență). Numele e ficțional („The Iron Wolves”, unic), chimia `TagTeam` cel puțin 2, știrea `teamFormed` (filtrul Results). Echipele jucătorului le face tot jucătorul. Cu asta titlurile tag AI nu mai rămân vacante până la prestigiu 0.
- **Agenții liberi se lasă de wrestling (`freeAgentCareers`, la final de săptămână, după toate mișcările de contracte):** fiecare wrestler neretras fără niciun contract primește +1 la `Wrestler.freeWeeks` (cine are contract revine la 0; absolvenții cu drept de prim refuz nu se numără). După 52 de săptămâni la rând fără contract, cu popularitate sub 20, se retrage (`retired`, știre `leftBusiness`, filtrul Contracts pe pagina World). Cu regula asta agenții liberi rămân la ~30-37 în 5 ani (înainte ~120).
- **Salvare:** câmpurile sunt opționale; un joc nou le resetează. Versiunea rămâne 15.

**Dezvoltare dirijată (Faza W7 din `ROADMAP_WISHLIST.md`, `developmentEngine.ts`, `DEVELOPMENT` în `balance.ts`)**
- **Focus (`GameData.devFocus`, wrestlerId → `DevFocus`):** jucătorul alege pentru fiecare wrestler de la filiala lui o abilitate de ring, mic, basics sau experiență (pagina Developmental, coloana Focus; `setDevFocus`). Cu focus, `developmentTraining` aruncă întâi cu șansa ×2 pentru abilitatea aleasă; dacă nu iese, cu șansa ×0.5 pentru o abilitate de ring oarecare (alta decât focusul). Un focus ajuns la plafon (potențial și 80; mic și stamina doar 80; experiența 100) lasă antrenamentul obișnuit. Focusul celor plecați din familia jucătorului se șterge la final de săptămână. AI-ul nu folosește focus.
- **Antrenori:** `StaffRole` `Trainer`. Cel mai bun antrenor al filialei înmulțește șansele cu `1 + skill / 200` (`trainerFactor`; fără antrenor ×1). Seed ficțional: Dana Holt la CHW Proving Ground (56), Viktor Sand la Apex Next (70), liberi June Okafor (78), Reggie Moss (62), Ellie Park (45). AI-ul nu angajează antrenori.
- **Mai multe meciuri:** un wrestler de cel mult 28 de ani apărut în show-ul filialei în săptămâna aceea primește +1 experiență cu șansa 30% (pentru toate filialele, și la AI).
- **Progresul (`GameData.devGains`, `logGains`):** câștigurile din antrenament și apariții ale wrestlerilor din familia jucătorului, ultimele 52 de săptămâni. Pagina Developmental arată totalul pe ultimul an (detaliile la hover) și antrenorul filialei; profilul arată focusul și progresul („+3 Technical, +1 Experience”). Plafonul estimat e potențialul din Career (exact pentru ai jucătorului).
- **Salvare:** câmpurile sunt opționale; un joc nou le resetează. Versiunea rămâne 15.
