# Roadmap „Lumea care își amintește” (după un wishlist video pentru un viitor TEW)

Sursa: un video de pe YouTube cu 10 idei pentru o versiune nouă de TEW („TEW X Wishlist: 10 Ideas To Change The Game”). Tema comună: jocul să nu dea doar mai multe lucruri de programat, ci să ajute la crearea poveștilor și să țină minte istoria salvării. Mai jos sunt cele 10 idei rezumate, ce avem deja și cum le-am face. Ordinea fazelor ține cont de dependențe: istoria vine prima, pentru că o folosesc rivalitățile, asistentul și ideile.

## Cele 10 idei și starea lor la noi

| # | Ideea din video | Ce avem deja | Ce lipsește |
|---|---|---|---|
| 1 | **Scouting cu rapoarte:** un scout descrie în cuvinte punctele forte, slabe și potențialul; poate greși, iar unii scouti se pricep mai bine la anumite tipuri de wrestleri | Potențial (`potentialOf`), abilități extinse, absolvenții școlilor | Rol de scout, rapoarte text, incertitudine (valori văzute ca intervale), wrestleri „necunoscuți” până sunt scoutați |
| 2 | **Wrestlerii propun idei:** vor să lucreze cu cineva, un storyline, un turn, o echipă; le accepți, modifici sau refuzi; contează personalitatea, experiența, poziția pe card și relațiile | Personalități, relații, moral, turn-uri, tag team-uri, feud-uri | Mesaje cu propuneri, efect asupra moralului când accepți sau refuzi |
| 3 | **Istoria și legendele promoției:** cei mai mari campioni, cele mai lungi domnii, cele mai mari show-uri, cele mai bune meciuri, cele mai mari atracții; legendele create de tine | Istoric de titluri și statistici (`titleStats`), `showHistory` (doar jucătorul, nelimitat), `worldShows` (ultimele 60) | Arhivă compactă pe termen lung, pagina Hall of Fame, statutul de legendă câștigat în joc |
| 4 | **Sistem de dezvoltare:** pui un tânăr cu un veteran, îi dai mai multe meciuri, îl trimiți la antrenament, alegi pe ce se concentrează; personalul influențează viteza | Mentorat, filiale, școli, învățarea din meciuri, potențial | Focus de antrenament ales de jucător, efectul personalului (un antrenor), un raport de progres |
| 5 | **Comitetul de booking ca „creative room”:** membri cu puncte forte diferite (angle-uri, psihologia meciurilor, tineri) propun idei, iar tu decizi | Assistant booker (face carduri) | Mai mulți membri, specializări, ședința săptămânală cu propuneri |
| 6 | **Storyline-uri istorice:** jocul ține minte feud-urile mari (participanți, meciuri, angle-uri, titluri, succes) și le poți readuce; un bonus de interes, dar și așteptări mari; editabile în editor | Feud-uri cu heat, etape, blow-off | Arhiva feud-urilor încheiate cu un scor, reluarea lor, așteptările publicului, câmpul în pachete |
| 7 | **Personalități și relații dinamice:** unii vor mai multe șanse, alții creative control, loialitate, lideri; relațiile se schimbă în timp, inclusiv cu tine | Personalități, relații care evoluează, cupluri noi, creative control | Relația fiecărui wrestler cu jucătorul (încrederea în booker), respectul câștigat între rivali, ambiții personale |
| 8 | **Creative energy care produce idei:** cantitatea și calitatea ideilor depind de echipa creativă | – | O resursă săptămânală a echipei creative, consumată de idei |
| 9 | **Asistentul (după un alt joc de management):** după show îți spune ce poate scăpa: un storyline blocat, un titlu neapărat, cineva care crește în popularitate, un wrestler nefolosit, o oportunitate; doar sugestii | Assistant booker (doar carduri), avertismente de roster minim | Inbox de sugestii după fiecare show, fiecare cu un buton care o aplică |
| 10 | **Rivali care își amintesc de ce:** doi wrestleri care se înfruntă des, cu meciuri bune, titluri și angle-uri, devin rivali recunoscuți; reluarea ani mai târziu aduce un bonus de nostalgie care scade și așteptări mai mari | Burnout pe perechi, chimie `Opponent` care evoluează | Detecția rivalităților, istoria lor, bonusul și riscul reluării |

## Faze propuse

### Faza W1 — Arhiva istoriei (ideile 3 și 6, baza pentru restul)
- `GameData.history` compactă, separată de `showHistory`: cele mai bune meciuri (top 50 pe promoție), show-urile record (rating, spectatori, venit), domniile încheiate și feud-urile încheiate cu un **scor de storyline** (heat maxim, numărul de segmente, nota medie, dacă a avut blow-off, titlu în joc).
- Pagina **Hall of Fame / History II:** cei mai mari campioni, cele mai lungi domnii, show-urile și meciurile record, cele mai mari atracții (vânzări de bilete pe wrestler), cele mai mari storyline-uri.
- **Legende:** un wrestler devine legendă a promoției după un prag de merite (ani în companie, domnii, Main Event-uri, popularitate maximă). Statutul îi aduce respect și popularitate care scade mai încet.
- Câmpuri opționale în salvare și în pachete: un editor poate scrie istoria unei lumi.

### Faza W2 — Rivalități care își amintesc (ideile 6 și 10)
- **Detecție (`rivalryEngine`):** o pereche capătă puncte de rivalitate din meciuri cu notă bună între ei, titluri disputate, angle-uri împreună și feud-uri. Peste un prag devine **rivalitate recunoscută**, cu nume și istoric (primul meci, cel mai bun meci, palmares).
- **Reluare:** după o pauză (de exemplu 26+ săptămâni), un feud nou între ei pornește cu heat-ul de nostalgie `f(scorul vechi)`. Publicul are o **așteptare** egală cu nota medie de atunci: meciurile sub așteptare pierd mai mult heat, peste ea câștigă dublu. Nostalgia scade cu fiecare reluare.
- **Relații:** rivalii care s-au respectat (meciuri bune, fără incidente) pot trece de la dușmănie la respect, ca relație nouă. Unul care nu mai vrea (moral sau relație proastă) refuză reluarea.

### Faza W3 — Asistentul cu sugestii (ideea 9)
- Un **inbox** după fiecare show și la începutul săptămânii, cu reguli simple și testabile: storyline fără segment de 2 săptămâni, titlu neapărat de 3+ săptămâni, wrestler în creștere (popularitate +5 într-o lună), wrestler sănătos nefolosit de 3 săptămâni, contract important care expiră, PPV care vine fără card pregătit, rivalitate veche care poate fi reluată, aniversarea unui moment istoric.
- Fiecare sugestie are un buton care o aplică: deschide Booker-ul cu segmentul pregătit, pornește feud-ul sau duce la contract. Poate fi ignorată sau ascunsă.
- Folosește assistant bookerul existent: calitatea sugestiilor crește cu skill-ul lui; fără booker sunt doar avertismentele de bază.

### Faza W4 — Echipa creativă și creative energy (ideile 5 și 8)
- Comitetul de booking: până la 3 membri `Booker` (rolul există deja), fiecare cu o **specializare** (Angles, Matches, Youth, Big picture), derivată stabil sau editabilă.
- **Creative energy** săptămânală = suma skill-urilor echipei, plus moralul companiei. Fiecare idee consumă energie; ideile neconsumate nu se adună.
- **Ședința creativă (pagina Creative):** 2-5 propuneri pe săptămână, după specializări: turn, echipă nouă, facțiune, push spre titlu, reluarea unei rivalități, un angle pentru feud. Fiecare se poate **accepta** (se aplică), **modifica** (deschide editorul potrivit) sau **respinge**. Un membru ale cărui idei sunt respinse des își pierde moralul; ideile acceptate care reușesc îi cresc respectul.

### Faza W5 — Wrestlerii propun idei (ideile 2 și 7)
- Mesaje de la wrestleri, cu șansă după personalitate (PrimaDonna cere push, Leader propune echipe și mentorat, MoneyDriven cere bani, Troublemaker vrea să schimbe partenerii), experiență, push și relații (vor să lucreze cu prietenii, nu cu dușmanii).
- Tipuri: lucrul cu cineva anume, turn, echipă, gimmick nou, un feud, mai multe apariții, mentorat.
- Accept / modific / refuz. Refuzul costă moral, mai mult la cei cu ego. Ideile acceptate care merg bine cresc **încrederea în booker** (`Wrestler.trust`, noua relație cu jucătorul). Încrederea scăzută crește cererea salarială și șansa să plece.

### Faza W6 — Scouting (ideea 1)
- Rolul de personal `Scout`, cu skill și o regiune sau un tip de wrestler la care se pricepe.
- Wrestlerii din afara companiei, nescoutați, se văd ca **intervale** (de exemplu psychology 55-75) și potențialul ca „?”. Un raport de scouting (durează 1-2 săptămâni, costă) îngustează intervalele după skill și scrie un **raport text** cu punctele forte, cele slabe și potențialul. Un scout slab poate greși (un decalaj ascuns în raport).
- Seed și pachete: valorile reale rămân în date; incertitudinea e doar ce vede jucătorul.

### Faza W7 — Dezvoltare dirijată (ideea 4)
- Pentru fiecare tânăr: un **focus** (o abilitate de ring, mic, basics, experiență) care dublează șansa la abilitatea aleasă și o înjumătățește la celelalte.
- Rolul `Trainer` la filiale și la dojo: skill-ul lui înmulțește șansele de antrenament.
- „Mai multe meciuri”: un tânăr cu apariții regulate la filială primește bonus de experiență.
- Profilul arată progresul pe ultimul an și o estimare a plafonului (din raportul scoutului).

## Principii comune
- Totul rămâne sugestie: jocul nu bookează în locul jucătorului fără un clic.
- Fiecare regulă e o funcție pură în `src/engine/`, cu teste și cu constante în `balance.ts`. Câmpurile noi sunt opționale, deci versiunea salvării rămâne 15.
- Fiecare fază are o secțiune în `CLAUDE.md` §8 și trece prin simularea de referință (golden).
- Conținutul rămâne ficțional: exemplele din video cu wrestleri reali nu intră în date.
