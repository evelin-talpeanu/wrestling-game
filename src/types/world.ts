/** Ce s-a întâmplat: mișcări de contract la promoțiile AI și accidentări la orice promoție. */
export type WorldEventKind =
  | 'signed' // A semnat un agent liber
  | 'renewed' // A reînnoit un contract care expira
  | 'left' // Contractul a expirat fără reînnoire: wrestlerul e agent liber
  | 'injured' // S-a accidentat într-un meci (`weeks` = durata)
  | 'returned' // S-a vindecat și poate lupta din nou
  | 'incident' // Incident backstage (Faza 12)
  | 'released' // Concediat (Faza 18)
  | 'retired' // S-a retras (Faza 18)
  | 'result' // Main Event-ul unui show (Faza 19): wrestlerId = câștigătorul
  | 'titleChange' // Titlu nou câștigat (Faza 19): wrestlerId = noul campion
  | 'rumour' // Zvon (Faza 19): otherPromotionId vrea să-l semneze pe wrestlerId
  | 'calledUp' // Developmental: adus în rosterul principal (promotionId = mama)
  | 'sentDown' // Developmental: trimis la filială (promotionId = mama)
  | 'graduated' // Școli: a absolvit (promotionId = promoția cu drept de prim refuz sau care l-a semnat, altfel '')
  | 'war' // Relații între companii: promotionId a intrat în război cu otherPromotionId (wrestlerId = '')
  | 'alliance' // Relații între companii: alianță între promotionId și otherPromotionId (wrestlerId = '')
  | 'loan' // Relații între companii: promotionId l-a împrumutat pe wrestlerId de la otherPromotionId
  | 'goodwill' // Relații între companii: promotionId a făcut un gest de bunăvoință față de otherPromotionId
  | 'traded' // Schimb: wrestlerId a trecut la promotionId de la otherPromotionId
  | 'legend' // Faza W1: wrestlerId a devenit legendă a promoției promotionId
  | 'rivalry' // Faza W2: wrestlerId și opponentIds[0] au o rivalitate recunoscută
  | 'teamFormed' // O promoție AI a format un tag team nou (wrestlerId = primul membru, opponentIds = [partenerul], showName = numele echipei)
  | 'leftBusiness' // Un agent liber nesemnat mult timp s-a lăsat de wrestling (wrestlerId; promotionId gol)
  | 'askedRelease' // Un wrestler nefolosit, cu moral scăzut, a cerut să plece (wrestlerId, promotionId)
  | 'scouted' // Faza W6: scoutii jucătorului au descoperit un talent ascuns (wrestlerId; promotionId = jucătorul)
  | 'revival'; // Faza W2: rivalitatea dintre wrestlerId și opponentIds[0] a fost reluată (rating = heat-ul de nostalgie)

export const WORLD_EVENT_KINDS: readonly WorldEventKind[] = ['signed', 'renewed', 'left', 'injured', 'returned', 'incident', 'released', 'retired', 'result', 'titleChange', 'rumour', 'calledUp', 'sentDown', 'graduated', 'war', 'alliance', 'loan', 'goodwill', 'traded', 'legend', 'rivalry', 'revival', 'scouted', 'askedRelease', 'leftBusiness', 'teamFormed'];

/** O știre din lume (pagina World). */
export interface WorldEvent {
  week: number; // Săptămâna absolută în care s-a întâmplat
  promotionId: string;
  wrestlerId: string;
  kind: WorldEventKind;
  wagePerMonth?: number; // Pentru signed / renewed
  weeks?: number; // Pentru injured: câte săptămâni lipsește
  incident?: IncidentType; // Pentru incident
  showName?: string; // result
  rating?: number; // result: nota show-ului
  opponentIds?: string[]; // result: învinșii Main Event-ului
  titleId?: string; // titleChange
  otherPromotionId?: string; // rumour: promoția interesată
  schoolId?: string; // graduated: școala
}

export type IncidentType = 'Argument' | 'NoShow' | 'Fight';
export const INCIDENT_TYPES: readonly IncidentType[] = ['Argument', 'NoShow', 'Fight'];
