/**
 * Evidence-first resume checker — the proof behind the score.
 *
 * Used by the results screen (app/routes/resume.tsx) so a user never
 * sees a plain AI number without real feedback: matched requirements
 * quote the exact resume line, missing ones are named, and every
 * point below traces to a quoted line. The AI score stays as a
 * secondary estimate; evidence decides.
 *
 * Deterministic and offline: no network, no API key, no randomness.
 * Every score point traces to a quoted resume line (or to a quoted
 * line that lost points), so a job seeker or recruiter can audit it.
 *
 * Score (100 points):
 *   70  requirement evidence  - matched requirements / all JD requirements
 *   20  quantified impact     - bullets containing a number / all bullets
 *   10  specificity           - starts at 10, -2 per vague-claim line
 */


export interface RequirementEvidence {
    name: string;
    matched: boolean;
    evidence: string | null;
}

export interface EvidenceBreakdown {
    requirementPoints: number;
    requirementMax: number;
    impactPoints: number;
    impactMax: number;
    specificityPoints: number;
    specificityMax: number;
    totalPoints: number;
    score: number;
    passStandard: number;
    meetsStandard: boolean;
}

export interface EvidenceResult {
    requirements: RequirementEvidence[];
    matched: RequirementEvidence[];
    missing: RequirementEvidence[];
    bullets: string[];
    quantifiedBullets: string[];
    unquantifiedBullets: string[];
    vagueFlags: { line: string; phrases: string[] }[];
    feedback: string[];
    breakdown: EvidenceBreakdown;
}

interface Requirement {
    name: string;
    aliases: string[];
    explicit: boolean;
}

export const PASS_STANDARD = 0.8;
export const WEIGHTS = { requirements: 70, quantifiedImpact: 20, specificity: 10 };

// Canonical requirement -> aliases that count as evidence for it.
// Broad on purpose: the same engine must work for a data analyst,
// a nurse, a sales rep, a teacher, ... Unknown skills are still picked
// up from explicit JD lists (see extractExplicitRequirements).
const LEXICON: [string, string[]][] = [
  // Data / tech
  ['SQL', ['sql', 'mysql', 'postgresql', 'postgres']],
  ['Python', ['python']],
  ['Excel', ['excel', 'microsoft excel', 'ms excel']],
  ['Power BI', ['power bi', 'powerbi']],
  ['Tableau', ['tableau']],
  ['Statistics', ['statistics', 'statistical analysis', 'statistical modelling', 'statistical modeling', 'statistical']],
  ['Data Visualisation', ['data visualisation', 'data visualization', 'dashboards', 'dashboard']],
  ['Data Analysis', ['data analysis', 'analysed data', 'analyzed data', 'analysing data', 'analyzing data']],
  ['A/B Testing', ['a/b testing', 'ab testing', 'a/b tests', 'experimentation']],
  ['ETL', ['etl', 'data pipelines', 'data pipeline']],
  ['Machine Learning', ['machine learning', 'ml models']],
  ['JavaScript', ['javascript']],
  ['TypeScript', ['typescript']],
  ['React', ['react', 'reactjs']],
  ['Git', ['git', 'github']],
  ['AWS', ['aws', 'amazon web services']],
  ['Docker', ['docker']],
  ['Kubernetes', ['kubernetes', 'k8s']],
  ['Stakeholder Communication', ['stakeholder communication', 'stakeholders', 'stakeholder']],
  // Healthcare
  ['Patient Assessment', ['patient assessment', 'patient assessments', 'assessed patients', 'assessing patients']],
  ['Medication Administration', ['medication administration', 'administered medication', 'administering medication', 'gave medication']],
  ['Wound Care', ['wound care', 'wound dressing', 'changed dressings', 'changing dressings']],
  ['Electronic Health Records', ['electronic health records', 'electronic medical records', 'ehr', 'emr']],
  ['Triage', ['triage', 'triaged', 'triaging']],
  ['Infection Control', ['infection control']],
  ['Care Planning', ['care planning', 'care plans', 'care plan']],
  ['Vital Signs', ['vital signs', 'vitals']],
  ['BLS', ['bls', 'basic life support']],
  ['CPR', ['cpr']],
  // Sales / customer
  ['CRM', ['crm', 'salesforce', 'hubspot']],
  ['Prospecting', ['prospecting', 'prospected', 'lead generation']],
  ['Negotiation', ['negotiation', 'negotiated', 'negotiating']],
  ['Pipeline Management', ['pipeline management', 'sales pipeline']],
  ['Customer Service', ['customer service', 'customer support']],
  // Education
  ['Lesson Planning', ['lesson planning', 'lesson plans', 'lesson plan']],
  ['Classroom Management', ['classroom management']],
  ['Teaching', ['teaching', 'taught']],
  // Operations / general
  ['Inventory Management', ['inventory management', 'inventory counts', 'stock counts']],
  ['Safety Compliance', ['safety compliance', 'safety procedures', 'health and safety']],
  ['Cash Handling', ['cash handling', 'handled cash', 'cash register']],
  ['Project Management', ['project management', 'managed projects', 'project delivery']],
  ['Communication', ['communication', 'communicated', 'communicating']],
  ['Teamwork', ['teamwork', 'collaboration', 'collaborated', 'collaborating']],
  ['Leadership', ['leadership', 'mentored', 'mentoring']],
  ['Problem Solving', ['problem solving', 'problem-solving']],
  ['Time Management', ['time management']],
  ['Training', ['training', 'trained']],
  ['Reporting', ['reporting', 'reports', 'reported']],
  ['Presentation', ['presentation', 'presentations', 'presented', 'presenting']],
  ['Documentation', ['documentation', 'documented', 'documenting']],
];

const VAGUE_PHRASES = [
  'results-driven', 'results driven', 'detail-oriented', 'detail oriented',
  'team player', 'hardworking', 'hard-working', 'responsible for various',
  'various duties', 'various tasks', 'excellent communication',
  'excellent interpersonal', 'synergy', 'go-getter', 'self-starter',
  'dynamic individual', 'proven track record', 'etc.', 'and so on',
  'duties as assigned', 'other duties',
];

const STOP_TOKENS = new Set([
  'a', 'an', 'the', 'of', 'with', 'and', 'or', 'in', 'on', 'for', 'to',
  'strong', 'good', 'excellent', 'proven', 'ability', 'skills', 'skill',
  'experience', 'knowledge', 'working', 'using', 'use', 'years', 'year',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-phrase, case-insensitive search. Returns index or -1. */
function phraseIndex(text: string, phrase: string): number {
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(phrase.toLowerCase())}(?![a-z0-9])`, 'i');
  const m = re.exec(text.toLowerCase());
  return m ? m.index : -1;
}

function containsPhrase(text: string, phrase: string): boolean {
  return phraseIndex(text, phrase) !== -1;
}

const NEGATORS = new Set([
  'no', 'not', 'never', 'without', 'lack', 'lacking', 'none',
  'unfamiliar', 'inexperienced',
]);

/**
 * Negation guard: "no experience with SQL" must not count as SQL
 * evidence. An occurrence is negated when a negator appears in the
 * few words before it ("no experience with X", "not familiar with X",
 * "without X") or a null marker follows it ("X: none", "X - n/a").
 * This is a simple guard, not language understanding: it can still
 * miss unusual phrasings, which is why matched lines are quoted for
 * a human to audit.
 */
function isNegated(line: string, index: number, length: number): boolean {
  const before = line.slice(0, index).toLowerCase().split(/[^a-z0-9/]+/).filter(Boolean);
  if (before.slice(-5).some((w) => NEGATORS.has(w))) return true;
  const after = line.slice(index + length).trim().toLowerCase();
  return /^[:\-–—]\s*(none|no|n\/a|nil)\b/.test(after);
}

/** True when the line mentions the phrase outside a negation. */
function evidencesPhrase(line: string, phrase: string): boolean {
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(phrase.toLowerCase())}(?![a-z0-9])`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(line.toLowerCase())) !== null) {
    if (!isNegated(line, m.index, phrase.length)) return true;
  }
  return false;
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function cleanExplicitItem(raw: string): string {
  let item = raw.trim().toLowerCase();
  item = item.replace(/^\d+\+?\s*(years?|yrs?)\s*(of\s*)?/, '');
  item = item.replace(/^(a|an|the|strong|good|excellent|proven)\s+/, '');
  item = item.replace(/\s+(skills?|experience|knowledge)$/, '');
  item = item.replace(/[.:;]+$/, '').trim();
  return item;
}

/**
 * Requirements named in explicit JD lists that are not in the lexicon,
 * e.g. "Requirements: forklift operation, barcode scanning".
 * This is what makes the checker generic for roles/skills it has
 * never seen, instead of only recognising a fixed skill list.
 */
function extractExplicitRequirements(jdText: string): { name: string; index: number }[] {
  const found: { name: string; index: number }[] = [];
  const lines = jdText.split(/\r?\n/);
  let offset = 0;

  const considerList = (listText: string, baseIndex: number) => {
    for (const part of listText.split(/[,;]|\band\b/i)) {
      const item = cleanExplicitItem(part);
      const words = item.split(/\s+/).filter(Boolean);
      if (!item || words.length > 5 || item.length < 3 || item.length > 45) continue;
      if (words.every((w) => STOP_TOKENS.has(w))) continue;
      // Already covered by the lexicon (e.g. "strong communication skills")?
      if (LEXICON.some(([, aliases]) => aliases.some((a) => containsPhrase(item, a)))) continue;
      if (found.some((f) => f.name.toLowerCase() === item)) continue;
      found.push({ name: titleCase(item), index: baseIndex + listText.toLowerCase().indexOf(part.trim().toLowerCase()) });
    }
  };

  for (const line of lines) {
    const label = line.match(/(?:^|[.;]\s*)\s*[-*•]?\s*(skills|required skills|requirements|must[- ]haves?|qualifications)\s*:\s*(.+)$/i);
    if (label) considerList(label[2], offset + line.indexOf(label[2]));

    const experience = line.match(/\b(?:experience with|knowledge of|proficiency in|proficient in|familiar with|skilled in)\s+([^.;]+)/i);
    if (experience) considerList(experience[1], offset + line.indexOf(experience[1]));

    // Short bullet that is just a named skill: "- Phlebotomy"
    const bullet = line.match(/^\s*[-*•]\s+([A-Za-z][A-Za-z /&-]{2,40})$/);
    if (bullet && bullet[1].trim().split(/\s+/).length <= 4) {
      considerList(bullet[1], offset);
    }
    offset += line.length + 1;
  }
  return found;
}

/**
 * Extract JD requirements in order of first appearance.
 * Overlapping lexicon hits keep the longer, more specific phrase
 * ("stakeholder communication" beats plain "communication").
 */
export function extractRequirements(jdText: string): Requirement[] {
  const hits: (Requirement & { index: number; end: number })[] = [];
  for (const [name, aliases] of LEXICON) {
    let best: (Requirement & { index: number; end: number }) | null = null;
    for (const alias of aliases) {
      const index = phraseIndex(jdText, alias);
      if (index !== -1 && (!best || index < best.index)) {
        best = { name, aliases, explicit: false, index, end: index + alias.length };
      }
    }
    if (best) hits.push(best);
  }
  hits.sort((a, b) => (b.end - b.index) - (a.end - a.index));
  const accepted: (Requirement & { index: number; end: number })[] = [];
  for (const hit of hits) {
    if (!accepted.some((a) => hit.index < a.end && a.index < hit.end)) accepted.push(hit);
  }
  for (const explicit of extractExplicitRequirements(jdText)) {
    if (!accepted.some((a) => a.name.toLowerCase() === explicit.name.toLowerCase())) {
      accepted.push({ name: explicit.name, aliases: [explicit.name.toLowerCase()], index: explicit.index, end: explicit.index, explicit: true });
    }
  }
  return accepted
    .sort((a, b) => a.index - b.index)
    .map(({ name, aliases, explicit }) => ({ name, aliases, explicit: Boolean(explicit) }));
}

/** Resume lines, trimmed, empties dropped. Exact text is kept for quoting. */
function resumeLines(resumeText: string): string[] {
  return resumeText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

function isBullet(line: string): boolean {
  return /^[-*•]\s+/.test(line) || /^\d+[.)]\s+/.test(line);
}

export function stripBullet(line: string): string {
  return line.replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, '');
}

function hasNumber(line: string): boolean {
  return /\d/.test(line);
}

/** Loose token match so "operated a forklift" evidences "forklift operation". */
function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const prefix = Math.min(a.length, b.length, 5);
  return prefix >= 4 && a.slice(0, prefix) === b.slice(0, prefix);
}

function lineEvidences(line: string, requirement: Requirement): boolean {
  if (requirement.aliases.some((alias) => evidencesPhrase(line, alias))) return true;
  // Explicit (non-lexicon) requirement only: every significant token must
  // appear. Lexicon skills match on aliases alone, so "excellent" can
  // never count as evidence for "Excel".
  if (!requirement.explicit) return false;
  const wanted = requirement.name.toLowerCase().split(/[^a-z0-9/]+/)
    .filter((t) => t.length > 2 && !STOP_TOKENS.has(t));
  if (wanted.length === 0) return false;
  const present = line.toLowerCase().split(/[^a-z0-9/]+/).filter(Boolean);
  if (!wanted.every((w) => present.some((p) => tokensMatch(w, p)))) return false;
  // Same negation guard for explicit requirements: "no forklift
  // operation experience" is a gap, not evidence.
  const firstTokenIndex = line.toLowerCase().indexOf(wanted[0]);
  return firstTokenIndex === -1 || !isNegated(line, firstTokenIndex, wanted[0].length);
}

/**
 * Analyse a resume against a job description.
 * Returns matched/missing requirements with quoted evidence, quality
 * flags, specific feedback, and the fully traced score breakdown.
 */
export function analyseEvidence(resumeText: string, jdText: string): EvidenceResult {
  const lines = resumeLines(resumeText || '');
  const requirements = extractRequirements(jdText || '');

  const checked = requirements.map((req) => {
    const evidence = lines.find((line) => lineEvidences(stripBullet(line), req)) || null;
    return { name: req.name, matched: evidence !== null, evidence };
  });
  const matched = checked.filter((r) => r.matched);
  const missing = checked.filter((r) => !r.matched);

  const bullets = lines.filter(isBullet);
  const quantifiedBullets = bullets.filter(hasNumber);
  const unquantifiedBullets = bullets.filter((b) => !hasNumber(b));

  const vagueFlags: { line: string; phrases: string[] }[] = [];
  for (const line of lines) {
    const phrases = VAGUE_PHRASES.filter((p) => line.toLowerCase().includes(p));
    if (phrases.length > 0) vagueFlags.push({ line, phrases });
  }

  const requirementPoints = requirements.length === 0
    ? 0
    : (WEIGHTS.requirements * matched.length) / requirements.length;
  const impactPoints = bullets.length === 0
    ? 0
    : (WEIGHTS.quantifiedImpact * quantifiedBullets.length) / bullets.length;
  const specificityPoints = Math.max(0, WEIGHTS.specificity - 2 * vagueFlags.length);
  const totalPoints = requirementPoints + impactPoints + specificityPoints;

  const feedback: string[] = [];
  for (const req of missing) {
    feedback.push(
      `No evidence line for "${req.name}". If it is true, add a bullet that names it ` +
      'with scale or result (how many, how often, what changed). Do not invent experience.',
    );
  }
  for (const bullet of unquantifiedBullets) {
    feedback.push(`Bullet has no quantified impact: "${stripBullet(bullet)}" - add a number (count, %, time, money) if you have one.`);
  }
  for (const flag of vagueFlags) {
    feedback.push(`Vague/unsupported claim (${flag.phrases.join(', ')}): "${stripBullet(flag.line)}" - replace it with a specific, provable line or remove it.`);
  }
  if (requirements.length === 0) {
    feedback.push('No requirements could be extracted from the job description, so requirement evidence scores 0. Paste a JD with a skills/requirements list.');
  }
  if (bullets.length === 0) {
    feedback.push('No bullet lines found, so quantified impact scores 0. Use "- " bullets for experience.');
  }

  return {
    requirements: checked,
    matched,
    missing,
    bullets,
    quantifiedBullets,
    unquantifiedBullets,
    vagueFlags,
    feedback,
    breakdown: {
      requirementPoints,
      requirementMax: WEIGHTS.requirements,
      impactPoints,
      impactMax: WEIGHTS.quantifiedImpact,
      specificityPoints,
      specificityMax: WEIGHTS.specificity,
      totalPoints,
      score: totalPoints / 100,
      passStandard: PASS_STANDARD,
      meetsStandard: totalPoints / 100 >= PASS_STANDARD,
    },
  };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

/** Human-readable report. Every point is shown next to its quoted line. */
export function formatReport(result: EvidenceResult, title = 'Evidence-first resume check'): string {
  const b = result.breakdown;
  const out: string[] = [];
  out.push(`# ${title}`, '');
  out.push(
    `**Score: ${fmt(b.totalPoints)}/100 (${b.score.toFixed(2)})** - ` +
    `chosen pass standard ${b.passStandard.toFixed(2)}: ${b.meetsStandard ? 'MET' : 'NOT YET MET'}`,
    '',
    '## Where every point came from',
    '',
    '| Part | Points | How it was earned |',
    '|---|---|---|',
    `| Requirement evidence | ${fmt(b.requirementPoints)}/${b.requirementMax} | ${result.matched.length} of ${result.requirements.length} JD requirements have a quoted resume line below |`,
    `| Quantified impact | ${fmt(b.impactPoints)}/${b.impactMax} | ${result.quantifiedBullets.length} of ${result.bullets.length} bullets contain a number |`,
    `| Specificity | ${fmt(b.specificityPoints)}/${b.specificityMax} | starts at ${b.specificityMax}, -2 per vague-claim line (${result.vagueFlags.length} found) |`,
    '',
    '## Requirement evidence (exact resume lines)',
    '',
    '| Requirement | Status | Exact resume line proving it |',
    '|---|---|---|',
  );
  for (const req of result.requirements) {
    out.push(`| ${req.name} | ${req.matched ? 'MATCHED' : 'MISSING'} | ${req.evidence ? `"${stripBullet(req.evidence).replace(/\|/g, '\\|')}"` : '- no line proves this -'} |`);
  }
  out.push('', '## Gaps (no evidence)', '');
  out.push(result.missing.length
    ? result.missing.map((r) => `- ${r.name}`).join('\n')
    : '- None. Every extracted requirement has evidence.');
  out.push('', '## Bullets without quantified impact', '');
  out.push(result.unquantifiedBullets.length
    ? result.unquantifiedBullets.map((l) => `- "${stripBullet(l)}"`).join('\n')
    : '- None.');
  out.push('', '## Vague / unsupported claims', '');
  out.push(result.vagueFlags.length
    ? result.vagueFlags.map((f) => `- (${f.phrases.join(', ')}) "${stripBullet(f.line)}"`).join('\n')
    : '- None.');
  out.push('', '## Specific next fixes', '');
  out.push(result.feedback.length
    ? result.feedback.map((f, i) => `${i + 1}. ${f}`).join('\n')
    : 'Nothing to fix against this JD.');
  out.push('');
  return out.join('\n');
}

