/**
 * Learn-from-mistakes loop.
 *
 * Honest framing: this is behaviour-level improvement, not model
 * training. The checker gives specific feedback (which requirement has
 * no evidence, which bullet has no number, which claim is vague), the
 * person revises the resume, and the same deterministic checker
 * re-scores it. The score climbs only when real evidence lines appear.
 * Revisions are supplied by the person - the tool never invents
 * experience, and every suggested bullet says "only if true".
 */

import { analyseEvidence as analyse, PASS_STANDARD } from '../../app/lib/evidence.ts';

/** Demo revisions for the sample data-analyst resume. */
const DEMO_REVISIONS = [
  {
    addresses: 'Power BI gap + unquantified dashboards',
    bullet: '- Built Power BI dashboards used by 30 managers, refreshed daily',
  },
  {
    addresses: 'Statistics and A/B Testing gaps',
    bullet: '- Used statistical analysis and A/B testing on checkout data from 8,000 customers, lifting conversion by 6%',
  },
];

/**
 * Apply supplied revisions one round at a time, re-scoring after each,
 * until the chosen standard is met or revisions run out.
 */
function learnFromMistakes(resumeText, jdText, revisions = DEMO_REVISIONS, standard = PASS_STANDARD) {
  const rounds = [];
  let current = resumeText;
  let result = analyse(current, jdText);
  rounds.push({
    round: 0,
    score: result.breakdown.score,
    totalPoints: result.breakdown.totalPoints,
    matched: result.matched.map((r) => r.name),
    missing: result.missing.map((r) => r.name),
    feedback: result.feedback,
    appliedRevision: null,
  });

  for (const revision of revisions) {
    if (result.breakdown.score >= standard) break;
    current = `${current.trimEnd()}\n${revision.bullet}\n`;
    result = analyse(current, jdText);
    rounds.push({
      round: rounds.length,
      score: result.breakdown.score,
      totalPoints: result.breakdown.totalPoints,
      matched: result.matched.map((r) => r.name),
      missing: result.missing.map((r) => r.name),
      feedback: result.feedback,
      appliedRevision: revision,
    });
  }

  return {
    standard,
    rounds,
    finalScore: result.breakdown.score,
    meetsStandard: result.breakdown.score >= standard,
    revisedResume: current,
    finalResult: result,
  };
}

function formatLearning(journey) {
  const out = [
    `# Learn from mistakes (chosen standard ${journey.standard.toFixed(2)})`,
    '',
    'Behaviour-level improvement, not model training: specific feedback ->',
    'person revises the resume -> same deterministic checker re-scores.',
    'Only add a bullet if it is true; the tool never invents experience.',
    '',
  ];
  for (const round of journey.rounds) {
    out.push(`## Round ${round.round}: ${round.totalPoints.toFixed(2).replace(/\.?0+$/, '')}/100 (${round.score.toFixed(2)})`);
    if (round.appliedRevision) {
      out.push(`Revision applied (${round.appliedRevision.addresses}):`);
      out.push(`> ${round.appliedRevision.bullet}`);
    }
    out.push(`Matched: ${round.matched.join(', ') || 'none'}`);
    out.push(`Missing: ${round.missing.join(', ') || 'none'}`);
    if (round.feedback.length && round.score < journey.standard) {
      out.push('Top feedback:');
      for (const item of round.feedback.slice(0, 3)) out.push(`- ${item}`);
    }
    out.push('');
  }
  out.push(
    `Journey: ${journey.rounds.map((r) => r.score.toFixed(2)).join(' -> ')} ` +
    `(${journey.meetsStandard ? 'standard met' : 'standard not yet met - more true evidence needed'})`,
    '',
  );
  return out.join('\n');
}

export { DEMO_REVISIONS, learnFromMistakes, formatLearning };
