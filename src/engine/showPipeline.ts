import type { ShowPipelineInput, ShowPipelineOutcome } from '@/types/progression';
import type { Rng } from '@/types/simulation';
import { applyAngleOutcomes } from './angleEngine';
import { applyShowHeat } from './feudEngine';
import { applyGimmickProgress, endBlownOffFeuds, evolveChemistry, gainTeamExperience } from './storylineEngine';
import { applyShowInjuries } from './injuryEngine';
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
 *    tag team-urile câștigă experiență.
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
  const rated = runShow(draft, { wrestlers, promotion, chemistry, titles, feuds, recentShows, tagTeams, stables }, rng);
  const withTitles = processTitleMatches(rated, titles, wrestlers);
  const withHeat = applyShowHeat(withTitles.show, feuds, wrestlers);
  const outcome = processShow({ show: withHeat.show, wrestlers, promotion, contracts });
  const hurt = applyShowInjuries(outcome.show, wrestlers, outcome.wrestlers, withTitles.titles, rng);
  const angles = applyAngleOutcomes(hurt.show, hurt.wrestlers, withHeat.feuds);
  return {
    ...outcome,
    show: hurt.show,
    wrestlers: globalize(input.wrestlers, applyGimmickProgress(hurt.show, angles.wrestlers), region),
    titles: hurt.titles,
    feuds: endBlownOffFeuds(hurt.show, angles.feuds),
    injuries: hurt.injuries,
    chemistry: evolveChemistry(hurt.show, chemistry),
    tagTeams: gainTeamExperience(hurt.show, tagTeams),
  };
}
