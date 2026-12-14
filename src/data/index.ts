import chemistryJson from './chemistry.json';
import contractsJson from './contracts.json';
import promotionsJson from './promotions.json';
import tagTeamsJson from './tagTeams.json';
import titlesJson from './titles.json';
import wrestlersJson from './wrestlers.json';
import worldJson from './world.json';
import staffJson from './staff.json';
import schoolsJson from './schools.json';
import {
  parseChemistry,
  parseContract,
  parseList,
  parsePromotion,
  parseTagTeam,
  parseTitle,
  parseWrestler,
  parseWorld,
  parseStaffMember,
  parseSchool,
} from './parse';

export const seedWrestlers = parseList(wrestlersJson, parseWrestler, 'wrestlers');
export const seedPromotions = parseList(promotionsJson, parsePromotion, 'promotions');
export const seedChemistry = parseList(chemistryJson, parseChemistry, 'chemistry');
export const seedContracts = parseList(contractsJson, parseContract, 'contracts');
export const seedTitles = parseList(titlesJson, parseTitle, 'titles');
/** Data de start a unui joc nou (din baza de date, `world.json`). */
export const seedWorld = parseWorld(worldJson, 'world');
export const seedTagTeams = parseList(tagTeamsJson, parseTagTeam, 'tagTeams');
/** Personalul (arbitri, comentatori, road agents), ficțional. */
export const seedStaff = parseList(staffJson, parseStaffMember, 'staff');
/** Școlile de antrenament, ficționale. */
export const seedSchools = parseList(schoolsJson, parseSchool, 'schools');

/** Promoția controlată de jucător la începutul unui joc nou. */
export const PLAYER_PROMOTION_ID = 'p-crimson-harbor';
