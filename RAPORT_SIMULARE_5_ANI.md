# Raport: simulare de 5 ani (decembrie 2026 – decembrie 2031)

## Cum s-a făcut
- Am folosit un joc nou (pachetul implicit) și am jucat 260 de săptămâni din store, prin aceleași acțiuni ca interfața.
- Seed-uri: 777, 2027 și 31337, plus o variantă cu un contract TV semnat la start.
- **Jucătorul automat (CHW):**
  - bookează fiecare show cu booking-ul AI;
  - reînnoiește contractele care expiră, pe 52 de săptămâni, la cerere;
  - semnează agenți liberi când are sub 14 wrestleri;
  - acceptă toate propunerile wrestlerilor.
- **Verificări în fiecare săptămână:**
  - statistici în 0-100, fără valori NaN;
  - campionii au contract;
  - nimeni nu are două contracte exclusive sau două feud-uri active;
  - retrașii nu au contract.
- **O dată pe an:** salvare și reîncărcare completă.

## Erori găsite și reparate

| # | Problemă | Efect | Reparație |
|---|---|---|---|
| 1 | În război, prestigiul concurentului se salvează ×1.5 (ajunge la 125-129), dar la încărcare se acceptă doar 0-100 | **Salvarea nu se mai poate încărca** (pe toate cele 3 seed-uri, cam din săptămâna 47) | Validarea acceptă 0-150 (`parse.ts`) |
| 2 | Negocierea răspundea „cantAfford” la orice ofertă când banii erau pe minus, chiar fără primă de semnare | Odată pe minus, jucătorul nu mai putea reînnoi pe nimeni: rosterul ajungea la 0 în anul 3 | Blocarea se aplică doar când există primă (`gameStore.ts`) |

După reparații: 0 erori, 260 de show-uri jucate din 260 și salvarea se reîncarcă identic în fiecare an.

## Probleme de balans (nereparate, de discutat)

1. **Economia jucătorului e negativă oricât de bine merge.**
   - Cu rating 93-97 și prestigiu 91, CHW ajunge la −1.15M în 5 ani; în anul 2, $1.6M cheltuieli la $1.2M venituri.
   - Cauza 1: cererea de bilete e mică. `(prestige × 3 + star × 5)` dă cam 620 de spectatori la TV, deci **Community Hall (800 de locuri) e mereu cea mai bună sală**. Theater, Arena și Stadium nu se umplu niciodată.
   - Cauza 2: costul de producție crește cu mărimea companiei (Titanic ×3 = $12,000 pe show), dar biletele rămân limitate la 800. Succesul face compania mai săracă.
   - Cauza 3: fără contracte media, streamingul propriu aduce puțin. Un contract TV ajută, dar nu acoperă diferența.
   - **Reparat ulterior:** cererea e acum `prestige² × 0.15 + star × 6`. La re-rulare, CHW umple un teatru la fiecare show TV și câștigă +0.6..0.9M pe an la vârf (bilete 1.85M, salarii −0.8..1M, producție −0.6M).
2. **Nu există faliment.** Banii pot coborî la −1.1M fără nicio consecință. **Reparat ulterior:** o companie pe minus pierde 1 prestigiu pe săptămână, iar wrestlerii ei 1 moral.
3. **AI-ul acumulează fără limită.**
   - Apex ajunge la $18.8M și 41-72 de wrestleri, Undertow la $12M.
   - Rosterul AI nu are plafon, deci AI-ul semnează aproape tot ce e valoros.
4. **Moralul general se prăbușește:** media scade de la 70 la 21-23. În rosterele AI de 40-70 de oameni, cei lăsați pe dinafară pierd 2-4 moral pe săptămână. Valorile sunt polarizate (0 sau 100), iar incidentele domină știrile (41 din ultimele 100).
5. **Inflație de rating, popularitate și prestigiu.**
   - Show-urile AI au media 95-99, iar Apex și Undertow se blochează la prestigiu 91.
   - Wrestlerii cu popularitate de cel puțin 80 cresc de la 4 la 25-29. Top 10 e între 93 și 95, iar 7 dintre ei sunt la Undertow.
6. **Titlurile tag AI mor.** Apex Tag e vacant din anul 2 până la final, iar Undertow Tag are prestigiu 0. AI-ul pune titlul tag în joc doar cu echipe existente și nu formează echipe noi.
7. **Energia creativă nu contează.** Cu un show pe săptămână, costul de 8 se reface (+14) și energia stă la 100 tot timpul.
8. **Agenți liberi neangajați:** 57-60 la final, mai ales absolvenți slabi. Lumea crește de la 45 la 198 de wrestleri activi.
9. **Salvarea crește:** 700 KB după un an, 0.9-1.1 MB după 5 ani. Pentru localStorage (limita e cam 5 MB) e în regulă pe 5 ani, nu și pe 20.

## Ce merge bine
- Viteza: cam 10 ms pe săptămână simulată, fără încetinire în anul 5.
- Invariantele au ținut tot timpul: fără statistici în afara intervalului, campioni fără contract, contracte duble sau retrași cu contract.
- Sistemele noi lucrează pe termen lung: 337 de rivalități, 11 legende în Hall of Fame, 132 de feud-uri, absolvenți anuali, retrageri (7-10), propuneri și încredere.

## Limitele testului
Jucătorul automat e simplu:
- nu apără titlurile secundare (de aici unele titluri CHW vacante);
- nu reînnoiește contractele de la filială (CHW Proving Ground rămâne goală din anul 2);
- nu-și respectă promisiunile (încrederea medie scade la 34);
- nu alege sala și nu reînnoiește contractul TV.

Problemele 1-6 nu depind însă de jucător.

Scriptul de simulare a fost temporar și nu e în repo.

## Recalibrare la scară reală (după raport)

Economia a fost recalibrată pe cifrele reale din 2024 (detalii în CLAUDE.md, secțiunea "Economie la scară reală").

| Reper real (2024) | Cifră reală | În joc acum |
|---|---|---|
| WWE, spectatori la TV | ~10,900 | prestigiu 90: ~11,000 |
| AEW Dynamite | 2,700-4,100 | prestigiu 72: ~4,000 |
| TNA | 750-1,600 | prestigiu 45: ~1,000 |
| Indie | 100-500 | prestigiu 20: ~250 |
| Bilet mediu WWE / AEW | ~$73 / ~$51 | $69 / $58 |
| AEW, salariu mediu | ~$540k pe an | main eventer la prestigiu 72: ~$1M pe an |

Simularea de 5 ani rulată din nou (seed 777 și 31337), 0 erori:
- CHW pornește cu $6M, câștigă $2.5-2.7M în primul an și ~$34-40M în anul 5, după ce urcă la prestigiu ~90 (sală Theater la început, Arena din anul 2).
- Apex se oprește la ~$272M (rezerva Huge plus dividende), în loc de $1.6 miliarde înainte.
- Prestigiul urcă mai încet: CHW 47 → 57 → 70 → 83 → 91 în 5 ani.

Rămân deschise: rosterele AI fără limită (până la ~78), moralul mondial care scade (~23), inflația de rating la AI și titlurile tag AI.
## Cereri de plecare (rosterele AI fără limită)

Wrestlerii sănătoși nefolosiți 6 săptămâni la rând, cu moral sub 35, cer să plece; AI-ul îi lasă, jucătorul decide pe pagina Contracts. Simularea de 5 ani (seed 777 și 31337), 0 erori:

| | Înainte | După |
|---|---|---|
| Rosterul Apex după 5 ani | 72-78 | 25-30 |
| Moralul mediu al lumii | ~23 | ~52-56 |

Agenții liberi ajung în schimb la ~130 după 5 ani. Rămân deschise: agenții liberi care se adună, inflația de rating la AI și titlurile tag AI.
## Personalitate, prime și timp liber

Doar o parte dintre wrestlerii nefolosiți cer plecarea (după personalitate), iar companiile îi pot păstra cu o primă sau timp liber. Simularea de 5 ani (seed 777 și 31337), 0 erori: rosterul Apex 30-37, moralul lumii ~52, agenți liberi ~120. Agenții liberi vin în principal din școli: 32 de absolvenți pe an, dintre care ~24 nu semnează nicăieri.
## Agenții liberi se lasă de wrestling

Un agent liber nesemnat 52 de săptămâni la rând, cu popularitate sub 20, se retrage. Simularea de 5 ani (seed 777 și 31337), 0 erori: agenții liberi rămân la 31-37 (înainte ~120), rosterele AI la 26-35, moralul lumii la 47-55.

## Rating-uri și titluri tag AI

- Plafon moale: punctele de peste 80 ale unui segment contează pe jumătate. Apex ajunge la 90-92 după 5 ani (înainte 100), prestigiul se oprește la 85-86 (înainte 91).
- AI-ul își formează tag team-uri noi când are sub 2 echipe active. Titlurile tag AI nu mai rămân vacante până la prestigiu 0 (un singur titlu vacant, de 9 săptămâni, la final, într-unul din seed-uri).
- Simularea de 5 ani (seed 777 și 31337): 0 erori.
