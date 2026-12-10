import chemistryJson from './chemistry.json';
import promotionsJson from './promotions.json';
import wrestlersJson from './wrestlers.json';
import { parseChemistry, parseList, parsePromotion, parseWrestler } from './parse';

export const seedWrestlers = parseList(wrestlersJson, parseWrestler, 'wrestlers');
export const seedPromotions = parseList(promotionsJson, parsePromotion, 'promotions');
export const seedChemistry = parseList(chemistryJson, parseChemistry, 'chemistry');

/** Promoția controlată de jucător la începutul unui joc nou. */
export const PLAYER_PROMOTION_ID = 'p-crimson-harbor';
