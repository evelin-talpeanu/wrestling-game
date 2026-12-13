import type { Chemistry, Contract, Segment, TagTeam } from '@/types/game';

/** Câți wrestleri are fiecare echipă într-un meci tag. */
export const TAG_TEAM_SIZE = 2;

/** Meci tag = meci cu echipe. */
export function isTagMatch(segment: Segment): segment is Segment & { teams: [string[], string[]] } {
  return segment.type === 'Match' && segment.teams !== undefined;
}

/**
 * Câștigătorii unui meci: la tag, toată echipa celui care face pinul (`winnerId`);
 * altfel doar `winnerId`. Fără câștigător → listă goală.
 */
export function winnerIdsOf(segment: Segment): string[] {
  const { winnerId } = segment;
  if (winnerId === undefined) return [];
  if (!isTagMatch(segment)) return [winnerId];
  return segment.teams.find((team) => team.includes(winnerId)) ?? [winnerId];
}

/** Erorile specifice meciurilor tag (listă goală = valid sau nu e meci tag). */
export function validateTagSegment(segment: Segment): string[] {
  if (segment.teams === undefined) return [];
  if (segment.type !== 'Match') return ['Only matches can have teams.'];
  const errors: string[] = [];
  if (segment.teams.some((team) => team.length !== TAG_TEAM_SIZE)) {
    errors.push(`Each team needs exactly ${TAG_TEAM_SIZE} wrestlers.`);
  }
  const flat = segment.teams.flat();
  if (flat.length !== segment.participantIds.length || flat.some((id, i) => segment.participantIds[i] !== id)) {
    errors.push('Teams and participants are out of sync.');
  }
  if (segment.titleId !== undefined) errors.push('Titles cannot be defended in tag matches.');
  return errors;
}

/**
 * Chimia unui meci tag, limitată la [-10, +10]: partenerii din aceeași echipă contează doar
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
