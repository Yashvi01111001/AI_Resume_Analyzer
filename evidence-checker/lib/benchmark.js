/**
 * Benchmark v1 - labelled resume/JD cases with known matched/missing
 * requirements, across unlike roles.
 *
 * A number can never be perfect, so we choose a benchmark and measure
 * against it: pass standard 0.80 label accuracy, not perfection.
 * When a real mistake is found, add it as a labelled case and bump the
 * version - the benchmark is how improvement is proved, not claimed.
 *
 * One known miss is kept in v1 on purpose: "spreadsheet models" should
 * count as Excel evidence but currently does not. The benchmark shows
 * that honestly (24/25) instead of hiding it.
 */

import { analyseEvidence as analyse, PASS_STANDARD } from '../../app/lib/evidence.ts';

export const BENCHMARK_VERSION = 'v1';

const CASES = [
  {
    id: 'data-analyst',
    jd: 'Data Analyst. Requirements: SQL, Python, Excel, Power BI, statistical analysis.',
    resume: [
      '- Built SQL queries for 12 stores',
      '- Automated a Python script that cut reporting time by 40%',
      '- Built spreadsheet models for monthly budgets',
    ].join('\n'),
    expectedMatched: ['SQL', 'Python', 'Excel'],
    expectedMissing: ['Power BI', 'Statistics'],
  },
  {
    id: 'nurse',
    jd: 'Staff Nurse. Requirements: triage, wound care, BLS, infection control.',
    resume: [
      '- Triaged 30 patients per shift in the emergency unit',
      '- Provided wound care for 6 patients daily',
    ].join('\n'),
    expectedMatched: ['Triage', 'Wound Care'],
    expectedMissing: ['BLS', 'Infection Control'],
  },
  {
    id: 'sales-rep',
    jd: 'Sales Representative. Requirements: CRM, prospecting, negotiation, pipeline management.',
    resume: [
      '- Kept 120 accounts updated in Salesforce',
      '- Prospected 40 new businesses each week',
      '- Negotiated contracts worth 2 million in a year',
    ].join('\n'),
    expectedMatched: ['CRM', 'Prospecting', 'Negotiation'],
    expectedMissing: ['Pipeline Management'],
  },
  {
    id: 'teacher',
    jd: 'Primary Teacher. Requirements: lesson planning, classroom management, teaching, documentation.',
    resume: [
      '- Wrote lesson plans for 3 classes',
      '- Taught mathematics to 35 pupils',
      '- Documented pupil progress every term',
    ].join('\n'),
    expectedMatched: ['Lesson Planning', 'Teaching', 'Documentation'],
    expectedMissing: ['Classroom Management'],
  },
  {
    id: 'warehouse',
    // "forklift operation" and "barcode scanning" are not in the lexicon:
    // they must be picked up from the explicit requirements list.
    jd: 'Warehouse Assistant. Requirements: forklift operation, inventory management, safety compliance, barcode scanning.',
    resume: [
      '- Operated a forklift to move 200 pallets a week',
      '- Led inventory management counts for 4 aisles',
    ].join('\n'),
    expectedMatched: ['Forklift Operation', 'Inventory Management'],
    expectedMissing: ['Safety Compliance', 'Barcode Scanning'],
  },
  {
    id: 'data-engineer',
    jd: 'Data Engineer. Requirements: Python, ETL, machine learning, project management.',
    resume: [
      '- Wrote Python jobs processing 1 million rows daily',
      '- Built ETL pipelines from 5 source systems',
    ].join('\n'),
    expectedMatched: ['Python', 'ETL'],
    expectedMissing: ['Machine Learning', 'Project Management'],
  },
];

function runBenchmark(cases = CASES) {
  const results = cases.map((testCase) => {
    const result = analyse(testCase.resume, testCase.jd);
    const predictedMatched = result.matched.map((r) => r.name);
    const predictedMissing = result.missing.map((r) => r.name);
    const expected = [...testCase.expectedMatched, ...testCase.expectedMissing];
    const predicted = [...predictedMatched, ...predictedMissing];
    // Accuracy over the union of labels, so extra extracted
    // requirements count against the score instead of being ignored.
    const labels = [...new Set([...expected, ...predicted])];
    let correct = 0;
    const mistakes = [];
    for (const label of labels) {
      const expectedMatched = testCase.expectedMatched.includes(label);
      const actualMatched = predictedMatched.includes(label);
      const known = expected.includes(label);
      if (known && expectedMatched === actualMatched) {
        correct += 1;
      } else {
        mistakes.push(
          `${label}: expected ${known ? (expectedMatched ? 'MATCHED' : 'MISSING') : 'not extracted'}, ` +
          `got ${predicted.includes(label) ? (actualMatched ? 'MATCHED' : 'MISSING') : 'not extracted'}`,
        );
      }
    }
    return { id: testCase.id, labels: labels.length, correct, mistakes, predictedMatched, predictedMissing };
  });

  const totalLabels = results.reduce((sum, r) => sum + r.labels, 0);
  const totalCorrect = results.reduce((sum, r) => sum + r.correct, 0);
  const accuracy = totalLabels === 0 ? 0 : totalCorrect / totalLabels;
  return {
    version: BENCHMARK_VERSION,
    passStandard: PASS_STANDARD,
    results,
    totalLabels,
    totalCorrect,
    accuracy,
    passes: accuracy >= PASS_STANDARD,
  };
}

function formatBenchmark(bench) {
  const out = [
    `# Benchmark ${bench.version} (labelled cases, chosen pass standard ${bench.passStandard.toFixed(2)})`,
    '',
  ];
  for (const r of bench.results) {
    out.push(`- ${r.id}: ${r.correct}/${r.labels} labels correct` +
      (r.mistakes.length ? ` - mistakes: ${r.mistakes.join('; ')}` : ''));
  }
  out.push(
    '',
    `**Label accuracy: ${bench.totalCorrect}/${bench.totalLabels} = ${bench.accuracy.toFixed(2)}** ` +
    `(standard ${bench.passStandard.toFixed(2)}: ${bench.passes ? 'PASS' : 'FAIL'})`,
    '',
    'Known v1 miss kept on purpose: "spreadsheet models" is labelled as Excel',
    'evidence but is not recognised yet. Fixing it means adding the alias,',
    're-running this benchmark, and bumping the version - proof, not a claim.',
    '',
  );
  return out.join('\n');
}

export { CASES, runBenchmark, formatBenchmark };
