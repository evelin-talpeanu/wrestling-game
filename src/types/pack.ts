import type { HistoryArchive } from './history';
import type { Chemistry, Contract, Promotion, Relationship, StaffMember, TagTeam, Title, TrainingSchool, Wrestler } from './game';

export const PACK_FORMAT = 'wrestling-game-pack';
export const PACK_VERSION = 1;

/**
 * Un pachet de date (Faza 21): lumea de la care pornește un joc nou, separată de salvări.
 * `expiresWeek` la contracte e relativ la start (săptămâna 1 = prima săptămână a jocului), ca în seed.
 */
export interface DataPack {
  format: typeof PACK_FORMAT;
  version: number;
  id: string;
  name: string;
  description?: string;
  startDate: string; // YYYY-MM-DD
  playerPromotionId: string;
  wrestlers: Wrestler[];
  promotions: Promotion[];
  contracts: Contract[];
  titles: Title[];
  tagTeams: TagTeam[];
  chemistry: Chemistry[];
  staff?: StaffMember[]; // Personalul; lipsă = cel din seed
  schools?: TrainingSchool[]; // Școlile de antrenament; lipsă = cele din seed
  relationships?: Relationship[]; // Relațiile dintre wrestleri; lipsă = cele din seed
  history?: HistoryArchive; // Faza W1: istoria lumii (legende, storyline-uri, meciuri și show-uri record); lipsă = fără istorie
}
