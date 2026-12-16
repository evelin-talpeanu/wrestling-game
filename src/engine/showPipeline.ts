import type { Segment } from '@/types/game';
import type { ShowPipelineInput, ShowPipelineOutcome } from '@/types/progression';
import type { Rng } from '@/types/simulation';
import { applyAngleOutcomes } from './angleEngine';
import { applyShowHeat } from './feudEngine';
import { applyGimmickProgress, endBlownOffFeuds, evolveChemistry, gainTeamExperience } from './storylineEngine';
import { applyShowInjuries } from './injuryEngine';
import { learnFromShow } from './skillEngine';
import { processShow } from './progressionEngine';
import { runShow } from './showEngine';
import { processTitleMatches } from './titleEngine';
import { globalize, homeRegion, localize } from './regionEngine';

/**
 * Pipeline-ul complet al unui show, același pentru jucător și pentru promoțiile AI:
 * 1. rating-uri (segmente și show, cu bonusurile de titlu și feud);
 * 2. titluri (schimbări de campion, apărări, prestigiu);
 * 3. heat-ul feud-urilor;
 * 4. progresie (popularitate, momentum, oboseală), venit, salarii, prestigiul promoției;
 * 5. uzură și accidentări (un campion accidentat pe termen lung își lasă titlurile vacante);
 * 6. rezultatele angle-urilor: turn-uri (aliniere) și provocări (feud nou);
 * 7. storylines și echipe: blow-off-ul încheie feud-ul, gimmick-urile evoluează, chimia evoluează,
 *    tag team-urile câștigă experiență;
 * 8. învățarea: experiență și abilități de la adversari și parteneri mai buni (nu la house shows).
 * Faza 15: show-ul are loc într-o regiune (draft.region, implicit regiunea promoției). Toate calculele folosesc
 * popularitatea din regiunea aceea, iar schimbările de popularitate se aplică doar acolo (globalize).
 * O regulă nouă care ține de show se adaugă aici o singură dată. Funcție pură (cu `rng` opțional).
 */
export function playShow(input: ShowPipelineInput, rng: Rng = Math.random): ShowPipelineOutcome {
  const { promotion, contracts, chemistry, titles, feuds, recentShows } = input;
  const region = input.draft.region ?? homeRegion(promotion);
  const draft = { ...input.draft, region };
  const wrestlers = localize(input.wrestlers, region);
  const tagTeams = input.tagTeams ?? [];
  const stables = input.stables ?? [];
  const crew = input.crew;
  const rated = runShow(draft, { wrestlers, promotion, chemistry, titles, feuds, recentShows, tagTeams, stables, ...(crew ? { crew } : {}), ...(input.relationships ? { relationships: input.relationships } : {}), ...(input.creativeEnergy !== undefined ? { creativeEnergy: input.creativeEnergy } : {}) }, rng);
  const withTitles = processTitleMatches(rated, titles, wrestlers);
  const withHeat = applyShowHeat(withTitles.show, feuds, wrestlers, input.creativeEnergy);
  const outcome = processShow({ show: withHeat.show, wrestlers, promotion, contracts });
  const hurt = applyShowInjuries(outcome.show, wrestlers, outcome.wrestlers, withTitles.titles, rng);
  const angles = applyAngleOutcomes(hurt.show, hurt.wrestlers, withHeat.feuds);
  return {
    ...outcome,
    show: hurt.show,
    wrestlers: globalize(input.wrestlers, learnFromShow(hurt.show, applyGimmickProgress(hurt.show, angles.wrestlers), rng).wrestlers, region),
    titles: hurt.titles,
    feuds: endBlownOffFeuds(hurt.show, angles.feuds),
    injuries: hurt.injuries,
    chemistry: evolveChemistry(hurt.show, chemistry),
    tagTeams: gainTeamExperience(hurt.show, tagTeams),
  };
}

/** Previziunea unui card (Faza 20): nota fiecărui segment valid și nota show-ului, fără hazard și fără efecte. */
export interface CardPreview {
  segments: Record<string, number>; // segmentId → nota estimată
  overall?: number; // Doar dacă tot cardul e valid
}

/**
 * Previziunea cardului din Booker: rulează `runShow` cu varianța la mijloc (`rng = 0.5`) pe segmentele valide,
 * cu popularitatea din regiunea show-ului. Nu schimbă nimic (fără titluri, progresie sau bani).
 */
export function previewCard(
  input: Omit<ShowPipelineInput, 'contracts'>,
  validIds: ReadonlySet<string>,
): CardPreview {
  const region = input.draft.region ?? homeRegion(input.promotion);
  const segments = input.draft.segments.filter((s) => validIds.has(s.id));
  if (segments.length === 0) return { segments: {} };
  const rated = runShow(
    { ...input.draft, region, segments },
    {
      wrestlers: localize(input.wrestlers, region),
      promotion: input.promotion,
      chemistry: input.chemistry,
      titles: input.titles,
      feuds: input.feuds,
      recentShows: input.recentShows,
      tagTeams: input.tagTeams ?? [],
      stables: input.stables ?? [],
      ...(input.crew ? { crew: input.crew } : {}),
      ...(input.relationships ? { relationships: input.relationships } : {}),
      ...(input.creativeEnergy !== undefined ? { creativeEnergy: input.creativeEnergy } : {}),
    },
    () => 0.5,
  );
  const all = segments.length === input.draft.segments.length;
  return {
    segments: Object.fromEntries(rated.segments.map((s) => [s.id, s.rating ?? 0])),
    ...(all && rated.overallRating !== undefined ? { overall: rated.overallRating } : {}),
  };
}

/**
 * Copierea unui card (Faza 20): segmentele unui show vechi, cu id-uri noi și fără rezultate (notă, note, heat).
 * Segmentele cu cineva care nu mai e disponibil (`available` = id-urile care pot fi programate) se omit, la fel
 * titlurile care nu mai există și run-in-urile indisponibile.
 */
export function copyCard(
  segments: readonly Segment[],
  available: ReadonlySet<string>,
  titleIds: ReadonlySet<string>,
  newId: () => string,
): Segment[] {
  return segments
    .filter((s) => s.participantIds.every((id) => available.has(id)))
    .map((s) => {
      const { rating: _r, notes: _n, crowdHeat: _h, titleId, runInId, ...rest } = s;
      return {
        ...rest,
        id: newId(),
        ...(titleId !== undefined && titleIds.has(titleId) ? { titleId } : {}),
        ...(runInId !== undefined && available.has(runInId) ? { runInId } : {}),
      };
    });
}
