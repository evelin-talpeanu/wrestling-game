import type { Chemistry, Contract, Promotion, TagTeam, Title, Wrestler } from '@/types/game';
import type { WorldEvent } from '@/types/world';
import type { Rng } from '@/types/simulation';
import { TAG_TEAMS } from './balance';

/** Câți wrestleri are un tag team cu nume. */
export const TAG_TEAM_SIZE = 2;

/**
 * Chimia unui meci cu echipe (laturi), limitată la [-10, +10]: partenerii de pe aceeași latură contează doar
 * cu chimie `TagTeam`, adversarii doar cu chimie `Opponent`.
 */
export function tagChemistryModifier(teams: readonly (readonly string[])[], chemistry: readonly Chemistry[]): number {
  const find = (a: string, b: string, type: Chemistry['type']) =>
    chemistry.find(
      (c) => c.type === type && ((c.wrestlerAId === a && c.wrestlerBId === b) || (c.wrestlerAId === b && c.wrestlerBId === a)),
    )?.modifier ?? 0;
  let total = 0;
  teams.forEach((team, t) => {
    for (let i = 0; i < team.length; i++) {
      const a = team[i];
      if (a === undefined) continue;
      for (let j = i + 1; j < team.length; j++) {
        const b = team[j];
        if (b !== undefined) total += find(a, b, 'TagTeam');
      }
      for (const other of teams.slice(t + 1)) for (const b of other) total += find(a, b, 'Opponent');
    }
  });
  return Math.max(-10, Math.min(10, total));
}

/** Echipele active ale unei promoții: ambii membri au contract cu ea. */
export function activeTagTeams(tagTeams: readonly TagTeam[], contracts: readonly Contract[], promotionId: string): TagTeam[] {
  const signed = new Set(contracts.filter((c) => c.promotionId === promotionId).map((c) => c.wrestlerId));
  return tagTeams.filter((t) => t.promotionId === promotionId && t.wrestlerIds.every((id) => signed.has(id)));
}

/** Echipa cu exact acești doi membri (în orice ordine), dacă există. */
export function tagTeamOf(ids: readonly string[], tagTeams: readonly TagTeam[]): TagTeam | undefined {
  if (ids.length !== TAG_TEAM_SIZE) return undefined;
  return tagTeams.find((t) => t.wrestlerIds.every((id) => ids.includes(id)));
}

/** Eticheta unei echipe dintr-un meci: numele echipei sau „A & B”. */
export function teamLabel(ids: readonly string[], tagTeams: readonly TagTeam[], nameOf: (id: string) => string): string {
  return tagTeamOf(ids, tagTeams)?.name ?? ids.map(nameOf).join(' & ');
}

const TEAM_FIRST = ['Iron', 'Crimson', 'Midnight', 'Steel', 'Wild', 'Golden', 'Savage', 'Silent', 'Thunder', 'Rogue', 'Neon', 'Hollow', 'Black', 'Rapid', 'Stone'];
const TEAM_SECOND = ['Wolves', 'Brigade', 'Syndicate', 'Hounds', 'Express', 'Kings', 'Riot', 'Engine', 'Vipers', 'Outlaws', 'Ravens', 'Machine', 'Order', 'Storm', 'Bulls'];

/** Un nume ficțional de echipă („The Iron Wolves”) care nu e deja folosit. */
export function teamName(taken: ReadonlySet<string>, rng: Rng = Math.random): string {
  for (let i = 0; i < 20; i++) {
    const name = `The ${TEAM_FIRST[Math.floor(rng() * TEAM_FIRST.length)] ?? 'Iron'} ${TEAM_SECOND[Math.floor(rng() * TEAM_SECOND.length)] ?? 'Wolves'}`;
    if (!taken.has(name)) return name;
  }
  return `The ${TEAM_FIRST[0]} ${TEAM_SECOND[0]} ${taken.size + 1}`;
}

export interface FormTeamsInput {
  week: number;
  playerPromotionId: string;
  promotions: readonly Promotion[];
  wrestlers: readonly Wrestler[];
  contracts: readonly Contract[];
  tagTeams: readonly TagTeam[];
  titles: readonly Title[];
  chemistry: readonly Chemistry[];
}

/**
 * AI-ul formează tag team-uri noi (la final de săptămână): o promoție AI (și filialele AI) cu mai puțin de
 * `aiMinTeams` echipe active își face una. Candidați: wrestleri sănătoși, neretrași, sub contract, care nu sunt
 * Main Event, n-au un titlu individual și nu sunt deja într-o echipă activă. Întâi perechea cu cea mai bună chimie
 * `TagTeam` pozitivă; altfel cel mai popular candidat cu partenerul de aceeași aliniere cu popularitatea cea mai
 * apropiată (cel mult `maxPopularityGap`). Echipa primește chimie `TagTeam` cel puțin `startChemistry` și știrea `teamFormed`.
 */
export function aiFormTagTeams(input: FormTeamsInput, rng: Rng = Math.random): { tagTeams: TagTeam[]; chemistry: Chemistry[]; events: WorldEvent[] } {
  const playerFamily = new Set(
    input.promotions.filter((p) => p.id === input.playerPromotionId || p.parentId === input.playerPromotionId).map((p) => p.id),
  );
  let tagTeams = [...input.tagTeams];
  let chemistry = [...input.chemistry];
  const events: WorldEvent[] = [];
  const byId = new Map(input.wrestlers.map((w) => [w.id, w]));
  const singlesHolders = new Set(input.titles.filter((t) => t.tier !== 'Tag').flatMap((t) => t.holderIds));
  const names = new Set(tagTeams.map((t) => t.name));
  const chemOf = (a: string, b: string) =>
    chemistry.find((c) => c.type === 'TagTeam' && ((c.wrestlerAId === a && c.wrestlerBId === b) || (c.wrestlerAId === b && c.wrestlerBId === a)))?.modifier;

  for (const promotion of input.promotions) {
    if (playerFamily.has(promotion.id)) continue;
    let active = activeTagTeams(tagTeams, input.contracts, promotion.id);
    for (let made = 0; made < TAG_TEAMS.aiPerWeek && active.length < TAG_TEAMS.aiMinTeams; made++) {
      const teamed = new Set(input.promotions.flatMap((p) => activeTagTeams(tagTeams, input.contracts, p.id)).flatMap((t) => t.wrestlerIds));
      const candidates = input.contracts
        .filter((c) => c.promotionId === promotion.id)
        .map((c) => byId.get(c.wrestlerId))
        .filter((w): w is Wrestler => w !== undefined && !w.retired && !w.injury && w.push !== 'Main Event' && !singlesHolders.has(w.id) && !teamed.has(w.id))
        .toSorted((a, b) => b.popularity - a.popularity);
      let pair: [Wrestler, Wrestler] | undefined;
      let best = 0;
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const a = candidates[i]!;
          const b = candidates[j]!;
          const chem = chemOf(a.id, b.id) ?? 0;
          if (chem > best) {
            best = chem;
            pair = [a, b];
          }
        }
      }
      if (!pair) {
        for (const a of candidates) {
          const partner = candidates
            .filter((b) => b.id !== a.id && b.alignment === a.alignment && Math.abs(b.popularity - a.popularity) <= TAG_TEAMS.maxPopularityGap)
            .toSorted((x, y) => Math.abs(x.popularity - a.popularity) - Math.abs(y.popularity - a.popularity))[0];
          if (partner) {
            pair = [a, partner];
            break;
          }
        }
      }
      if (!pair) break;
      const [a, b] = pair;
      const name = teamName(names, rng);
      names.add(name);
      const team: TagTeam = { id: `tt-${promotion.id}-${input.week}-${made}`, name, promotionId: promotion.id, wrestlerIds: [a.id, b.id] };
      tagTeams = [...tagTeams, team];
      const chem = chemOf(a.id, b.id);
      if (chem === undefined) chemistry = [...chemistry, { wrestlerAId: a.id, wrestlerBId: b.id, type: 'TagTeam', modifier: TAG_TEAMS.startChemistry }];
      else if (chem < TAG_TEAMS.startChemistry)
        chemistry = chemistry.map((c) =>
          c.type === 'TagTeam' && ((c.wrestlerAId === a.id && c.wrestlerBId === b.id) || (c.wrestlerAId === b.id && c.wrestlerBId === a.id))
            ? { ...c, modifier: TAG_TEAMS.startChemistry }
            : c,
        );
      events.push({ week: input.week, promotionId: promotion.id, wrestlerId: a.id, kind: 'teamFormed', opponentIds: [b.id], showName: name });
      active = activeTagTeams(tagTeams, input.contracts, promotion.id);
    }
  }
  return { tagTeams, chemistry, events };
}
