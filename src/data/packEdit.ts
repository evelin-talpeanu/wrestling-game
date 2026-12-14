import { cleanSchools } from '@/engine/schoolEngine';
import { freeOrphans } from '@/engine/staffEngine';
import type { Contract, Promotion, TagTeam, Title, Wrestler } from '@/types/game';
import type { DataPack } from '@/types/pack';

/** Operații pure de editare pe un pachet (Faza 21): fiecare returnează un pachet nou, cu legăturile curățate. */

export function blankWrestler(id: string): Wrestler {
  return {
    id,
    name: 'New Wrestler',
    age: 25,
    alignment: 'Face',
    push: 'Midcard',
    inRing: { brawling: 50, technical: 50, aerial: 50, psychology: 50, selling: 50, stamina: 50 },
    entertainment: { mic: 50, charisma: 50, starQuality: 50 },
    popularity: 30,
    momentum: 50,
    fatigue: 0,
    morale: 60,
    wear: 0,
    gimmick: { name: 'Original', rating: 50, sinceWeek: 0 },
  };
}

export function blankPromotion(id: string): Promotion {
  return { id, name: 'New Promotion', money: 100_000, prestige: 30, product: { inRingWeight: 0.5, popularityWeight: 0.5 } };
}

export function blankTitle(id: string, promotionId: string): Title {
  return { id, name: 'New Championship', promotionId, prestige: 40, tier: 'Midcard', holderIds: [], history: [] };
}

export function blankTagTeam(id: string, promotionId: string, wrestlerIds: [string, string]): TagTeam {
  return { id, name: 'New Team', promotionId, wrestlerIds };
}

/** Un id nou, unic în listă: `prefix-1`, `prefix-2`… */
export function nextId(prefix: string, ids: readonly string[]): string {
  const taken = new Set(ids);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export function upsert<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((x) => x.id === item.id) ? items.map((x) => (x.id === item.id ? item : x)) : [...items, item];
}

/** Titlurile nu pot rămâne la cineva fără contract cu promoția lor: devin vacante. */
function vacateUnsigned(titles: readonly Title[], contracts: readonly Contract[]): Title[] {
  return titles.map((t) => {
    if (t.holderIds.every((id) => contracts.some((c) => c.wrestlerId === id && c.promotionId === t.promotionId))) return t;
    return { ...t, holderIds: [], history: [] };
  });
}

/**
 * Contractul unui wrestler în editor (unul singur): înlocuiește toate contractele lui; `undefined` = agent liber.
 * Titlurile și echipele de la promoțiile pe care le părăsește se curăță.
 */
export function setContract(pack: DataPack, wrestlerId: string, contract: Omit<Contract, 'id' | 'wrestlerId'> | undefined): DataPack {
  const others = pack.contracts.filter((c) => c.wrestlerId !== wrestlerId);
  const contracts = contract ? [...others, { ...contract, id: `c-${wrestlerId}`, wrestlerId }] : others;
  const promotionOf = contract?.promotionId;
  return {
    ...pack,
    contracts,
    titles: vacateUnsigned(pack.titles, contracts),
    tagTeams: pack.tagTeams.filter((t) => !t.wrestlerIds.includes(wrestlerId) || t.promotionId === promotionOf),
  };
}

/** Șterge un wrestler cu tot ce ține de el (contracte, titluri, echipe, chimii, manageri). */
export function removeWrestler(pack: DataPack, wrestlerId: string): DataPack {
  const contracts = pack.contracts.filter((c) => c.wrestlerId !== wrestlerId);
  return {
    ...pack,
    ...(pack.relationships ? { relationships: pack.relationships.filter((r) => r.aId !== wrestlerId && r.bId !== wrestlerId) } : {}),
    wrestlers: pack.wrestlers
      .filter((w) => w.id !== wrestlerId)
      .map((w) => {
        if (w.managerId !== wrestlerId) return w;
        const { managerId: _m, ...rest } = w;
        return rest;
      }),
    contracts,
    titles: vacateUnsigned(pack.titles, contracts),
    tagTeams: pack.tagTeams.filter((t) => !t.wrestlerIds.includes(wrestlerId)),
    chemistry: pack.chemistry.filter((c) => c.wrestlerAId !== wrestlerId && c.wrestlerBId !== wrestlerId),
  };
}

/** Șterge o promoție (nu pe a jucătorului): contractele ei se încheie, titlurile și echipele ei dispar. */
export function removePromotion(pack: DataPack, promotionId: string): DataPack {
  if (promotionId === pack.playerPromotionId) return pack;
  return {
    ...pack,
    // Școlile ei devin independente.
    ...(pack.schools ? { schools: cleanSchools(pack.schools, pack.promotions.filter((p) => p.id !== promotionId)) } : {}),
    // Personalul ei devine liber.
    ...(pack.staff ? { staff: freeOrphans(pack.staff, pack.promotions.filter((p) => p.id !== promotionId)) } : {}),
    // Filialele ei devin independente.
    promotions: pack.promotions
      .filter((p) => p.id !== promotionId)
      .map((p) => {
        if (p.parentId !== promotionId) return p;
        const { parentId: _p, ...rest } = p;
        return rest;
      }),
    contracts: pack.contracts.filter((c) => c.promotionId !== promotionId),
    titles: pack.titles.filter((t) => t.promotionId !== promotionId),
    tagTeams: pack.tagTeams.filter((t) => t.promotionId !== promotionId),
  };
}

/** Campionii unui titlu în editor: domnia curentă pornește dinainte de start (`wonWeek` 0). */
export function setHolders(title: Title, holderIds: string[]): Title {
  return { ...title, holderIds, history: holderIds.length > 0 ? [{ holderIds, wonWeek: 0, defenses: 0 }] : [] };
}
