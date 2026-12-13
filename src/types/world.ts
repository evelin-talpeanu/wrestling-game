/** Ce s-a întâmplat cu un contract la o promoție AI. */
export type WorldEventKind =
  | 'signed' // A semnat un agent liber
  | 'renewed' // A reînnoit un contract care expira
  | 'left'; // Contractul a expirat fără reînnoire: wrestlerul e agent liber

/** O știre din lumea AI (pagina World). */
export interface WorldEvent {
  week: number; // Săptămâna absolută în care s-a întâmplat
  promotionId: string;
  wrestlerId: string;
  kind: WorldEventKind;
  wagePerMonth?: number; // Pentru signed / renewed
}
