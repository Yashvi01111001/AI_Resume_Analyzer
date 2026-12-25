#!/usr/bin/env node
/**
 * Usage:
 *   node evidence-checker/cli.js resume.txt jd.txt   check your own files
 *   node evidence-checker/cli.js --demo              sample data analyst
 *   node evidence-checker/cli.js --demo nurse        sample nurse (unlike role)
 *   node evidence-checker/cli.js --benchmark         labelled Benchmark v1
 *   node evidence-checker/cli.js --learn             feedback -> revise -> rescore
 *   add --json to a check for machine-readable output
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyseEvidence as analyse, formatReport } from '../app/lib/evidence.ts';
import { runBenchmark, formatBenchmark } from './lib/benchmark.js';
import { learnFromMistakes, formatLearning } from './lib/learning.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const SAMPLES = {
  analyst: ['sample_data_analyst_resume.txt', 'sample_data_analyst_jd.txt', 'Evidence-first check: sample data analyst'],
  nurse: ['sample_nurse_resume.txt', 'sample_nurse_jd.txt', 'Evidence-first check: sample nurse (same engine, unlike role)'],
};

function readSample(name) {
  const [resumeFile, jdFile, title] = SAMPLES[name];
  return {
    resume: fs.readFileSync(path.join(DATA, resumeFile), 'utf8'),
    jd: fs.readFileSync(path.join(DATA, jdFile), 'utf8'),
    title,
  };
}

function printCheck(resume, jd, title, asJson) {
  const result = analyse(resume, jd);
  if (asJson) {
    console.log(JSON.stringify({
      score: result.breakdown.score,
      totalPoints: result.breakdown.totalPoints,
      meetsStandard: result.breakdown.meetsStandard,
      requirements: result.requirements,
      gaps: result.missing.map((r) => r.name),
      feedback: result.feedback,
    }, null, 2));
  } else {
    console.log(formatReport(result, title));
  }
  return result;
}

function main(argv) {
  const args = argv.filter((a) => a !== '--json');
  const asJson = argv.includes('--json');

  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    console.log([
      'Evidence-first resume checker - no score without proof.',
      '',
      '  node evidence-checker/cli.js resume.txt jd.txt',
      '  node evidence-checker/cli.js --demo [analyst|nurse]',
      '  node evidence-checker/cli.js --benchmark',
      '  node evidence-checker/cli.js --learn',
      '  add --json for machine-readable output',
    ].join('\n'));
    return 0;
  }

  if (args[0] === '--demo') {
    const name = args[1] || 'analyst';
    if (!SAMPLES[name]) {
      console.error(`Unknown demo "${name}". Use: ${Object.keys(SAMPLES).join(', ')}`);
      return 1;
    }
    const { resume, jd, title } = readSample(name);
    printCheck(resume, jd, title, asJson);
    return 0;
  }

  if (args[0] === '--benchmark') {
    const bench = runBenchmark();
    console.log(asJson ? JSON.stringify(bench, null, 2) : formatBenchmark(bench));
    return bench.passes ? 0 : 1;
  }

  if (args[0] === '--learn') {
    const { resume, jd } = readSample('analyst');
    const journey = learnFromMistakes(resume, jd);
    console.log(formatLearning(journey));
    return journey.meetsStandard ? 0 : 1;
  }

  if (args.length === 2) {
    const [resumeFile, jdFile] = args;
    let resume;
    let jd;
    try {
      resume = fs.readFileSync(resumeFile, 'utf8');
      jd = fs.readFileSync(jdFile, 'utf8');
    } catch (err) {
      console.error(`Could not read input: ${err.message}`);
      return 1;
    }
    printCheck(resume, jd, 'Evidence-first resume check', asJson);
    return 0;
  }

  console.error('Expected: resume.txt jd.txt, or --demo / --benchmark / --learn. See --help.');
  return 1;
}

process.exitCode = main(process.argv.slice(2));
