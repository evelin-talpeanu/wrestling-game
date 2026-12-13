import type { ShowPipelineInput, ShowPipelineOutcome } from '@/types/progression';
import type { Rng } from '@/types/simulation';
import { applyAngleOutcomes } from './angleEngine';
import { applyShowHeat } from './feudEngine';
import { applyShowInjuries } from './injuryEngine';
import { processShow } from './progressionEngine';
import { runShow } from './showEngine';
import { processTitleMatches } from './titleEngine';

/**
 * Pipeline-ul complet al unui show, același pentru jucător și pentru promoțiile AI:
 * 1. rating-uri (segmente și show, cu bonusurile de titlu și feud);
 * 2. titluri (schimbări de campion, apărări, prestigiu);
 * 3. heat-ul feud-urilor;
 * 4. progresie (popularitate, momentum, oboseală), venit, salarii, prestigiul promoției;
 * 5. uzură și accidentări (un campion accidentat pe termen lung își lasă titlurile vacante);
 * 6. rezultatele angle-urilor: turn-uri (aliniere) și provocări (feud nou).
 * O regulă nouă care ține de show se adaugă aici o singură dată. Funcție pură (cu `rng` opțional).
 */
export function playShow(input: ShowPipelineInput, rng: Rng = Math.random): ShowPipelineOutcome {
  const { draft, wrestlers, promotion, contracts, chemistry, titles, feuds, recentShows } = input;
  const rated = runShow(draft, { wrestlers, promotion, chemistry, titles, feuds, recentShows }, rng);
  const withTitles = processTitleMatches(rated, titles, wrestlers);
  const withHeat = applyShowHeat(withTitles.show, feuds, wrestlers);
  const outcome = processShow({ show: withHeat.show, wrestlers, promotion, contracts });
  const hurt = applyShowInjuries(outcome.show, wrestlers, outcome.wrestlers, withTitles.titles, rng);
  const angles = applyAngleOutcomes(hurt.show, hurt.wrestlers, withHeat.feuds);
  return {
    ...outcome,
    show: hurt.show,
    wrestlers: angles.wrestlers,
    titles: hurt.titles,
    feuds: angles.feuds,
    injuries: hurt.injuries,
  };
}
