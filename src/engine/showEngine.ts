import { creativeAngleModifier } from './creativeEngine';
import { partnersModifier } from './relationshipEngine';
import { mainEventPerceptionModifier } from './sizeEngine';
import { applyCommentary, crewSegmentModifier } from './staffEngine';
import type { Segment, Show } from '@/types/game';
import type { Rng, SegmentResult, SimulationContext } from '@/types/simulation';
import { simulateAngle } from './angleEngine';
import { alignmentModifier, burnoutPenalty, crowdHeatModifier, nextCrowdHeat } from './crowdEngine';
import { feudForSegment, feudModifier } from './feudEngine';
import { simulateMatch } from './matchEngine';
import { titleMatchModifier } from './titleEngine';
import { moraleModifier } from './backstageEngine';
import { blowOffModifier, gimmickModifier, stableModifier, teamExperienceModifier } from './storylineEngine';
import { average, clampRating, resolveParticipants } from './utils';
import { PPV, SHOW, SHOW_TYPE_RULES } from './balance';

export { SHOW } from './balance';

/**
 * Nota finală a show-ului din notele segmentelor, în ordinea de pe card.
 * Ultimul = Main Event, penultimul = Co-Main Event, restul = Undercard.
 */
export function calculateShowRating(segmentRatings: readonly number[]): number {
  const n = segmentRatings.length;
  const mainEvent = segmentRatings[n - 1];
  const coMainEvent = segmentRatings[n - 2];

  if (mainEvent === undefined) return 0;
  if (coMainEvent === undefined) return clampRating(mainEvent);
  if (n === 2) {
    return clampRating(mainEvent * SHOW.twoSegmentMain + coMainEvent * SHOW.twoSegmentCoMain);
  }
  const undercard = average(segmentRatings.slice(0, n - 2));
  return clampRating(mainEvent * SHOW.mainEvent + coMainEvent * SHOW.coMainEvent + undercard * SHOW.undercard);
}

function signed(n: number): string {
  const shown = Math.round(n);
  return `${shown >= 0 ? '+' : ''}${shown}`;
}

export function simulateSegment(segment: Segment, ctx: SimulationContext, rng: Rng = Math.random): SegmentResult {
  const result = segment.type === 'Match' ? simulateMatch(segment, ctx, rng) : simulateAngle(segment, ctx, rng);
  let rating = result.rating;
  const notes = [...result.notes];

  // Meci cu titlu în joc: bonus/penalizare după prestigiul titlului (vezi titleEngine).
  const title = segment.type === 'Match' ? ctx.titles?.find((t) => t.id === segment.titleId) : undefined;
  if (title) {
    const modifier = titleMatchModifier(title);
    rating += modifier;
    notes.push(`The ${title.name} was on the line (${signed(modifier)}).`);
    if (ctx.showType === 'PPV') {
      rating += PPV.titleBonus;
      notes.push(`A title on pay-per-view means more (${signed(PPV.titleBonus)}).`);
    }
  }

  // Rivalii dintr-un feud activ: bonus după heat (meciuri și angle-uri, vezi feudEngine).
  const feud = ctx.feuds ? feudForSegment(segment, ctx.feuds) : undefined;
  if (feud && feud.heat > 0) {
    const modifier = feudModifier(feud);
    rating += modifier;
    notes.push(`The crowd was invested in the feud (${signed(modifier)}).`);
  }

  // Gimmick-uri, facțiuni, experiența echipelor și blow-off (Faza 11, vezi storylineEngine).
  const gimmick = gimmickModifier(resolveParticipants(segment.participantIds, ctx.wrestlers));
  if (Math.round(gimmick) !== 0) {
    rating += gimmick;
    notes.push(gimmick > 0 ? `The characters connected with the crowd (${signed(gimmick)}).` : `The gimmicks fell flat (${signed(gimmick)}).`);
  }
  // Moralul (Faza 12): wrestlerii nemulțumiți lucrează mai slab.
  const morale = moraleModifier(resolveParticipants(segment.participantIds, ctx.wrestlers));
  if (Math.round(morale) !== 0) {
    rating += morale;
    notes.push(morale > 0 ? `A happy locker room showed (${signed(morale)}).` : `Unhappy workers went through the motions (${signed(morale)}).`);
  }
  const stable = stableModifier(segment, ctx.stables ?? []);
  if (stable.bonus > 0) {
    rating += stable.bonus;
    notes.push(`${stable.names.join(' and ')} worked as a unit (${signed(stable.bonus)}).`);
  }
  const teamwork = teamExperienceModifier(segment, ctx.tagTeams ?? []);
  if (teamwork.team && Math.round(teamwork.bonus) !== 0) {
    rating += teamwork.bonus;
    notes.push(`${teamwork.team.name} worked like a well-oiled machine (${signed(teamwork.bonus)}).`);
  }
  const blowOff = blowOffModifier(segment, ctx.feuds ?? []);
  if (blowOff.modifier !== 0) {
    rating += blowOff.modifier;
    if (blowOff.note) notes.push(`${blowOff.note} (${signed(blowOff.modifier)})`);
    if (blowOff.modifier > 0 && ctx.showType === 'PPV') {
      rating += PPV.blowOffBonus;
      notes.push(`The pay-per-view stage made the blow-off bigger (${signed(PPV.blowOffBonus)}).`);
    }
  }

  // Face vs Heel (Faza 9, vezi crowdEngine).
  const alignment = alignmentModifier(segment, ctx.wrestlers);
  if (alignment.modifier !== 0) {
    rating += alignment.modifier;
    if (alignment.note) notes.push(`${alignment.note} (${signed(alignment.modifier)})`);
  }

  // Personalul: arbitrul la meciuri și road agentul la toate segmentele (vezi staffEngine).
  const crew = crewSegmentModifier(segment, ctx.crew);
  rating += crew.modifier;
  notes.push(...crew.notes);
  // Relațiile: partenerii care se plac (sau nu) pe aceeași latură.
  const partners = partnersModifier(segment, ctx.relationships);
  rating += partners.modifier;
  notes.push(...partners.notes);
  // Faza W4: energia creativă (doar angle-urile).
  const creative = creativeAngleModifier(segment, ctx.creativeEnergy);
  rating += creative.modifier;
  if (creative.note) notes.push(`${creative.note} (${signed(creative.modifier)})`);

  return { rating: clampRating(rating), notes };
}

/** Plafonul moale al notei unui segment: peste `softCapFrom`, punctele în plus contează cu `softCapFactor`. */
export function softCap(rating: number): number {
  return rating <= SHOW.softCapFrom ? rating : SHOW.softCapFrom + (rating - SHOW.softCapFrom) * SHOW.softCapFactor;
}

/**
 * Rulează un show complet. Returnează un Show NOU cu `rating`, `notes` și `crowdHeat` pe fiecare segment
 * și `overallRating` calculat. Segmentele rulează în ordine: crowd heat-ul pornește din prestigiul promoției,
 * dă un bonus/penalizare fiecărui segment și se apropie apoi de nota lui. Meciurile repetate (burnout) se penalizează.
 * Nu aplică progresie și nu calculează finanțe.
 */
export function runShow(show: Show, baseCtx: SimulationContext, rng: Rng = Math.random): Show {
  const showType = show.type ?? 'TV';
  const ctx: SimulationContext = { ...baseCtx, showType };
  // Faza 14: publicul de PPV pornește mai încins, cel de house show mai rece.
  let heat = ctx.promotion.prestige + SHOW_TYPE_RULES[showType].crowdBonus;
  const segments = show.segments.map((segment, index) => {
    const result = simulateSegment(segment, ctx, rng);
    let rating = result.rating;
    const notes = [...result.notes];

    const burnout = burnoutPenalty(segment, show, ctx.recentShows ?? [], ctx.feuds);
    if (burnout.penalty > 0) {
      rating -= burnout.penalty;
      notes.push(
        `The crowd has seen this match ${burnout.repeats} time${burnout.repeats === 1 ? '' : 's'} recently (${signed(-burnout.penalty)}).`,
      );
    }

    const crowd = crowdHeatModifier(heat);
    if (Math.round(crowd) !== 0) {
      rating += crowd;
      notes.push(crowd > 0 ? `The crowd was hot (${signed(crowd)}).` : `The crowd was flat (${signed(crowd)}).`);
    }

    // Percepția: un Main Event cu necunoscuți pentru companie nu convinge.
    const perception = mainEventPerceptionModifier(segment, index === show.segments.length - 1, ctx.wrestlers, ctx.promotion.prestige);
    if (perception.modifier !== 0) {
      rating += perception.modifier;
      if (perception.note) notes.push(perception.note);
    }

    rating = clampRating(softCap(rating));
    heat = nextCrowdHeat(heat, rating);
    return { ...segment, rating, notes, crowdHeat: Math.round(heat) };
  });
  // Comentariul ridică sau coboară nota show-ului (TV / PPV).
  const commentary = applyCommentary(calculateShowRating(segments.map((s) => s.rating)), ctx.crew, showType);
  return {
    ...show,
    segments,
    overallRating: commentary.rating,
    ...(commentary.crew ? { crew: commentary.crew } : {}),
  };
}
