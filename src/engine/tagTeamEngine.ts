import type { Chemistry, Contract, TagTeam } from '@/types/game';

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
