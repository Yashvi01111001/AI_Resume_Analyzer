# Evidence-first resume checker — no score without proof

The app's AI score is useful, but it is a black box: a user cannot see
*why* they scored 62, the score needs an API call, and nothing stops it
from crediting a skill the resume never mentions.

This folder is the benchmark/test harness for the proof layer now wired
into the app itself: `app/lib/evidence.ts` is the single source of the
checker logic, `app/lib/pdfText.ts` extracts resume text from the
uploaded PDF, and `app/components/Evidence.tsx` renders the breakdown
on the results screen right under the AI score. The CLI here runs that
exact app logic on plain text:

1. extracts the JD's requirements/skills,
2. finds the **exact resume line** proving each one (quoted, not paraphrased),
3. lists gaps with no evidence,
4. flags vague/unsupported claims ("results-driven team player…") and
   bullets with no quantified impact,
5. gives a transparent score whose every point traces to a quoted line.

It is deterministic, offline, and needs no API key: same input, same
score, every time. It works for any role — the samples prove it with a
data analyst and a nurse, and the benchmark also covers sales, teaching,
warehouse work, and data engineering.

## Real-world use

- **Job seeker, before applying:** "Power BI, Statistics and A/B Testing
  have no evidence line. If true, add a bullet naming each with scale or
  result." Fix the resume, re-run, watch the score climb (see `--learn`).
- **Recruiter screening:** instead of trusting a number, read the quoted
  line behind each matched requirement and the explicit gap list.
- **In the app, next to the AI score:** the AI can explain and suggest,
  but matched/missing is decided by quoted evidence it cannot override.
  If the AI says "strong SQL" and no line mentions SQL, that disagreement
  is visible instead of hidden.

## Input / output

Input is plain text: resume text (bullets starting with `- `) and JD text
(a `Requirements: …` list works best, but skills mentioned in sentences
are also picked up, including skills the checker has never seen, e.g.
"forklift operation" from an explicit list).

Output (sample analyst, abridged — full run in
[`examples/sample_output.md`](examples/sample_output.md)):

```text
Score: 54/100 (0.54) - chosen pass standard 0.80: NOT YET MET

| Requirement evidence | 40/70 | 4 of 7 JD requirements have a quoted resume line |
| Quantified impact    |  8/20 | 2 of 5 bullets contain a number |
| Specificity          |  6/10 | starts at 10, -2 per vague-claim line (2 found) |

| SQL      | MATCHED | "Built SQL queries to analyse weekly sales for 12 stores" |
| Power BI | MISSING | - no line proves this - |
```

Score formula: `70 × matched/requirements + 20 × quantified bullets/bullets
+ max(0, 10 − 2 × vague-claim lines)`. Check it by hand for the sample:
40 + 8 + 6 = **54**. The nurse sample scores 35 + 16 + 8 = **59**, with
Triage, Infection Control, Care Planning and BLS as named gaps.

## How to run

Zero dependencies; only Node.js is needed (the harness imports the
app's TypeScript checker directly, which needs Node 24+, or Node
22.6+ with `--experimental-strip-types`). From the repo root:

```bash
node evidence-checker/cli.js --demo            # sample data analyst
node evidence-checker/cli.js --demo nurse      # same engine, unlike role
node evidence-checker/cli.js resume.txt jd.txt # your own files
node evidence-checker/cli.js resume.txt jd.txt --json
node evidence-checker/cli.js --benchmark       # labelled Benchmark v1
node evidence-checker/cli.js --learn           # feedback -> revise -> rescore
node --test "evidence-checker/tests/*.test.js" # 24 tests, built-in runner
```

## Benchmark v1 (chosen standard, not perfection)

A number can never be perfect, so we choose a benchmark and measure
against it. `lib/benchmark.js` holds labelled resume/JD cases across six
unlike roles with known matched/missing requirements. Pass standard is
**0.80 label accuracy**. Current result: **24/25 = 0.96**.

Credibility, stated plainly: this benchmark is **small and
self-labelled** — 25 requirement labels across six roles, written by
the same person who wrote the checker. It is a regression proof that
the logic does what it claims on known cases, **not external
validation** and not evidence of accuracy on real resumes. Growing it
with labelled cases from real (anonymised) resumes is how credibility
would actually be earned.

One miss is kept on purpose: "spreadsheet models" is labelled as Excel
evidence but is not recognised yet. The benchmark shows that honestly
instead of hiding it. When a real mistake is found, add it as a labelled
case, fix it, re-run, and bump the version — improvement is proved by
the benchmark moving, not claimed in prose.

## Learn from mistakes

`--learn` runs the improvement loop on the sample analyst:

```text
Journey: 0.54 -> 0.66 -> 0.87 (standard met)
```

Each round: specific feedback (which requirement has no evidence, which
bullet has no number) → the person adds a revised bullet → the same
deterministic checker re-scores. This is **behaviour-level improvement,
not model training**: nothing is trained, and the tool never invents
experience — every suggestion says "only if true". The score climbs only
when real evidence lines appear.

## How it is integrated into the app

1. `app/lib/evidence.ts` — the checker (single source of truth; this
   folder's benchmark/tests import it, so they prove the shipped logic).
2. `app/lib/pdfText.ts` — extracts resume text from the uploaded PDF
   with the pdfjs-dist already in the app. If a PDF has no extractable
   text, evidence is skipped and the AI feedback still shows.
3. `app/routes/upload.tsx` — runs the checker against the pasted JD at
   upload and stores the result with the resume record.
4. `app/routes/resume.tsx` + `app/components/Evidence.tsx` — the
   results screen shows the AI score labelled as an AI estimate, then
   the evidence breakdown: matched requirements with quoted lines,
   missing ones as "no evidence found in your resume" (not "you lack
   this skill"), the score formula, and specific next fixes. Older
   resumes without stored evidence are checked on the fly from their
   PDF, so no result is a plain number without proof.
5. Boundary kept: Puter/AI may narrate and suggest, but matched/missing
   and the evidence score are deterministic and cannot be overridden
   by the model. If the AI says "strong SQL" and no line mentions SQL,
   that disagreement is visible instead of hidden.

## Layout

```text
app/lib/evidence.ts             the checker used by the app (single source)
app/lib/pdfText.ts              PDF -> resume text for the checker
app/components/Evidence.tsx     results-screen evidence breakdown
evidence-checker/
  cli.js                        demo / benchmark / learn / your files
  lib/benchmark.js              Benchmark v1 labelled cases + accuracy
  lib/learning.js               feedback -> revise -> rescore loop
  data/                         sample resume + JD: data analyst, nurse
  tests/evidence.test.js        24 tests against app/lib/evidence.ts
  examples/sample_output.md     generated by actually running the CLI
```

## Limits, stated plainly

- Evidence means a line names the skill (or a known synonym). It cannot
  judge whether the claim is true — that is what interviews are for.
- Synonyms are a curated list plus explicit JD lists; unseen wording
  ("spreadsheet models" for Excel) can be missed. The benchmark is where
  those misses get recorded and fixed.
- Quantified impact means "contains a number". A number can still be
  meaningless; the quoted line lets a human see that at a glance.
- "Missing" means no evidence line was found in the resume text. It
  does not mean the person lacks the skill — the skill may be real but
  unwritten, worded unusually, or lost in PDF text extraction.
- The negation guard ("no experience with SQL" is not evidence) and
  synonym list are simple rules, not language understanding. Unusual
  phrasings can still fool them; quoted lines keep that auditable.
- The benchmark is small and self-labelled (see above). Treat the
  evidence score as a transparent audit, not a validated prediction.
