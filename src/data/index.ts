import chemistryJson from './chemistry.json';
import contractsJson from './contracts.json';
import promotionsJson from './promotions.json';
import wrestlersJson from './wrestlers.json';
import { parseChemistry, parseContract, parseList, parsePromotion, parseWrestler } from './parse';

export const seedWrestlers = parseList(wrestlersJson, parseWrestler, 'wrestlers');
export const seedPromotions = parseList(promotionsJson, parsePromotion, 'promotions');
export const seedChemistry = parseList(chemistryJson, parseChemistry, 'chemistry');
export const seedContracts = parseList(contractsJson, parseContract, 'contracts');

/** Promoția controlată de jucător la începutul unui joc nou. */
export const PLAYER_PROMOTION_ID = 'p-crimson-harbor';
