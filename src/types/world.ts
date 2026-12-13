/** Ce s-a întâmplat: mișcări de contract la promoțiile AI și accidentări la orice promoție. */
export type WorldEventKind =
  | 'signed' // A semnat un agent liber
  | 'renewed' // A reînnoit un contract care expira
  | 'left' // Contractul a expirat fără reînnoire: wrestlerul e agent liber
  | 'injured' // S-a accidentat într-un meci (`weeks` = durata)
  | 'returned' // S-a vindecat și poate lupta din nou
  | 'incident'; // Incident backstage (Faza 12)

export const WORLD_EVENT_KINDS: readonly WorldEventKind[] = ['signed', 'renewed', 'left', 'injured', 'returned', 'incident'];

/** O știre din lume (pagina World). */
export interface WorldEvent {
  week: number; // Săptămâna absolută în care s-a întâmplat
  promotionId: string;
  wrestlerId: string;
  kind: WorldEventKind;
  wagePerMonth?: number; // Pentru signed / renewed
  weeks?: number; // Pentru injured: câte săptămâni lipsește
  incident?: IncidentType; // Pentru incident
}

export type IncidentType = 'Argument' | 'NoShow' | 'Fight';
export const INCIDENT_TYPES: readonly IncidentType[] = ['Argument', 'NoShow', 'Fight'];
