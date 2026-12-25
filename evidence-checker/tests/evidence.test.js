// Zero-dependency tests: Node's built-in runner.
// Run from the repo root:  node --test "evidence-checker/tests/*.test.js"

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Tests run against the exact checker the app uses (app/lib/evidence.ts),
// so the benchmark proves the shipped logic, not a copy of it.
import { extractRequirements, analyseEvidence as analyse, formatReport, PASS_STANDARD } from '../../app/lib/evidence.ts';
import { runBenchmark, BENCHMARK_VERSION } from '../lib/benchmark.js';
import { learnFromMistakes } from '../lib/learning.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = (f) => fs.readFileSync(path.join(DATA, f), 'utf8');
const analystResume = read('sample_data_analyst_resume.txt');
const analystJd = read('sample_data_analyst_jd.txt');
const nurseResume = read('sample_nurse_resume.txt');
const nurseJd = read('sample_nurse_jd.txt');

test('extracts JD requirements in order of appearance', () => {
  const names = extractRequirements(analystJd).map((r) => r.name);
  assert.deepEqual(names, [
    'SQL', 'Python', 'Excel', 'Power BI', 'Statistics', 'A/B Testing',
    'Stakeholder Communication',
  ]);
});

test('longer phrase wins: stakeholder communication is not double-counted', () => {
  const names = extractRequirements('Requirements: stakeholder communication.').map((r) => r.name);
  assert.deepEqual(names, ['Stakeholder Communication']);
});

test('unknown skills are extracted from an explicit requirements list', () => {
  const names = extractRequirements(
    'Warehouse Assistant. Requirements: forklift operation, barcode scanning.',
  ).map((r) => r.name);
  assert.deepEqual(names, ['Forklift Operation', 'Barcode Scanning']);
});

test('unknown skill is evidenced by a reworded resume line', () => {
  const result = analyse(
    '- Operated a forklift to move 200 pallets a week',
    'Requirements: forklift operation.',
  );
  assert.equal(result.matched.length, 1);
  assert.match(result.matched[0].evidence, /Operated a forklift/);
});

test('matched requirement quotes the exact resume line', () => {
  const result = analyse(analystResume, analystJd);
  const sql = result.requirements.find((r) => r.name === 'SQL');
  assert.equal(sql.evidence, '- Built SQL queries to analyse weekly sales for 12 stores');
});

test('"excellent" is not evidence for Excel', () => {
  const result = analyse(
    'Excellent communication skills.\n- Did various tasks',
    'Requirements: Excel.',
  );
  assert.deepEqual(result.missing.map((r) => r.name), ['Excel']);
});

test('synonyms count as evidence (Salesforce -> CRM, EHR)', () => {
  const sales = analyse('- Kept 120 accounts in Salesforce', 'Requirements: CRM.');
  assert.equal(sales.matched.length, 1);
  const nurse = analyse('- Updated the EHR for 20 patients', 'Requirements: electronic health records.');
  assert.equal(nurse.matched.length, 1);
});

test('gaps list every requirement with no evidence line', () => {
  const result = analyse(analystResume, analystJd);
  assert.deepEqual(result.missing.map((r) => r.name), ['Power BI', 'Statistics', 'A/B Testing']);
});

test('vague claims are flagged with the quoted line', () => {
  const result = analyse(analystResume, analystJd);
  assert.equal(result.vagueFlags.length, 2);
  assert.match(result.vagueFlags[0].line, /Results-driven/);
  assert.ok(result.vagueFlags[0].phrases.includes('team player'));
});

test('bullets without a number are flagged as unquantified', () => {
  const result = analyse(analystResume, analystJd);
  assert.equal(result.bullets.length, 5);
  assert.equal(result.quantifiedBullets.length, 2);
  assert.equal(result.unquantifiedBullets.length, 3);
});

test('headline score recomputes by hand: 40 + 8 + 6 = 54', () => {
  // 4/7 requirements x 70 = 40; 2/5 quantified bullets x 20 = 8;
  // specificity 10 - 2 vague lines x 2 = 6. Total 54/100 = 0.54.
  const b = analyse(analystResume, analystJd).breakdown;
  assert.equal(b.requirementPoints, 40);
  assert.equal(b.impactPoints, 8);
  assert.equal(b.specificityPoints, 6);
  assert.equal(b.totalPoints, 54);
  assert.equal(b.score, 0.54);
  assert.equal(b.meetsStandard, false);
});

test('same engine, unlike role: nurse sample scores 59 with named gaps', () => {
  // 4/8 requirements x 70 = 35; 4/5 quantified x 20 = 16; 10 - 2 = 8.
  const result = analyse(nurseResume, nurseJd);
  assert.equal(result.breakdown.totalPoints, 59);
  assert.deepEqual(result.missing.map((r) => r.name),
    ['Triage', 'Infection Control', 'Care Planning', 'BLS']);
});

test('deterministic: same input gives byte-identical report', () => {
  const a = formatReport(analyse(analystResume, analystJd));
  const b = formatReport(analyse(analystResume, analystJd));
  assert.equal(a, b);
});

test('report traces points to quoted lines and names the standard', () => {
  const report = formatReport(analyse(analystResume, analystJd));
  assert.match(report, /Score: 54\/100 \(0\.54\)/);
  assert.match(report, /"Built SQL queries to analyse weekly sales for 12 stores"/);
  assert.match(report, /Power BI \| MISSING/);
  assert.match(report, /pass standard 0\.80/);
});

test('empty JD scores requirement evidence as 0 with an explanation', () => {
  const result = analyse('- Built SQL queries for 12 stores', '');
  assert.equal(result.requirements.length, 0);
  assert.equal(result.breakdown.requirementPoints, 0);
  assert.ok(result.feedback.some((f) => f.includes('No requirements could be extracted')));
});

test('empty resume matches nothing and does not crash', () => {
  const result = analyse('', analystJd);
  assert.equal(result.matched.length, 0);
  assert.equal(result.missing.length, 7);
  assert.equal(result.breakdown.score, 0.1); // specificity only
});

test(`Benchmark ${BENCHMARK_VERSION} meets the chosen 0.80 standard`, () => {
  const bench = runBenchmark();
  assert.equal(bench.version, 'v1');
  assert.equal(bench.passStandard, PASS_STANDARD);
  assert.equal(bench.totalLabels, 25);
  assert.equal(bench.totalCorrect, 24); // one known miss kept on purpose
  assert.ok(bench.accuracy >= 0.8);
  assert.equal(bench.passes, true);
});

test('benchmark covers unlike roles, not just data jobs', () => {
  const ids = runBenchmark().results.map((r) => r.id);
  assert.deepEqual(ids, ['data-analyst', 'nurse', 'sales-rep', 'teacher', 'warehouse', 'data-engineer']);
});

test('learn loop: score climbs 0.54 -> 0.66 -> 0.87 and meets the standard', () => {
  const journey = learnFromMistakes(analystResume, analystJd);
  assert.deepEqual(journey.rounds.map((r) => r.score.toFixed(2)), ['0.54', '0.66', '0.87']);
  assert.equal(journey.meetsStandard, true);
  assert.deepEqual(journey.rounds.at(-1).missing, []);
});

test('learn loop only applies supplied revisions, never invents bullets', () => {
  const journey = learnFromMistakes(analystResume, analystJd, []);
  assert.equal(journey.rounds.length, 1);
  assert.equal(journey.revisedResume, analystResume);
  assert.equal(journey.meetsStandard, false);
});

test('feedback is specific and warns against inventing experience', () => {
  const result = analyse(analystResume, analystJd);
  assert.ok(result.feedback.some((f) => f.includes('No evidence line for "Power BI"')));
  assert.ok(result.feedback.every((f) => !f.includes('undefined')));
  assert.ok(result.feedback.some((f) => f.includes('Do not invent experience')));
});

test('negation guard: "no experience with X" is not evidence', () => {
  const result = analyse(
    '- No experience with SQL\n- Not familiar with Python\n- Power BI: none',
    'Requirements: SQL, Python, Power BI.',
  );
  assert.equal(result.matched.length, 0);
  assert.equal(result.missing.length, 3);
});

test('negation guard does not block a real line elsewhere', () => {
  const result = analyse(
    '- No experience with SQL at first\n- Built SQL queries for 12 stores',
    'Requirements: SQL.',
  );
  assert.equal(result.matched.length, 1);
  assert.match(result.matched[0].evidence, /Built SQL queries/);
});

test('synonyms count as evidence: MySQL for SQL, PowerBI, k8s', () => {
  const result = analyse(
    '- Wrote MySQL queries for 12 stores\n- Built PowerBI dashboards for 30 managers\n- Deployed services on k8s',
    'Requirements: SQL, Power BI, Kubernetes.',
  );
  assert.equal(result.matched.length, 3);
});
