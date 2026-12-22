/**
 * How accurately dictation becomes a prescription, case by case.
 *
 *   yarn dictation:eval                      every case, on OPENAI_MODEL
 *   MODEL=gpt-4.1 yarn dictation:eval        another model
 *   ONLY=E1,E4 yarn dictation:eval           a few cases
 *   OUT=/path/results.json yarn dictation:eval
 *
 * Each case's words go through the same steps a recording does after speech
 * to text (spans, the extractor, then applyOps on an in-memory draft) and what
 * lands is graded against tests/dictation-eval/cases.ts. No database, no
 * server. It calls OpenAI with this computer's key and costs money, so it is
 * not part of jest or CI.
 */
import { writeFileSync } from 'fs';
import { Types } from 'mongoose';
import config from '../../src/config/config';
import { extractOps } from '../../src/services/llm.service';
import { applyOps } from '../../src/services/prescriptionOps.service';
import { transcribe } from '../../src/services/stt.service';
import {
  prescriptionSectionsSchema,
  type MedicineItem,
  type PrescriptionSections,
} from '../../src/shared/prescription.schema';
import { CASES, normaliseLine, type EvalCase, type LineExpect, type MedicineExpect, type TextSection } from './cases';

const TEXT_SECTIONS: TextSection[] = [
  'complaints',
  'history',
  'examination',
  'diagnosis',
  'labs',
  'dietEat',
  'dietAvoid',
  'advice',
];

/** Approximate list prices, USD per million tokens, for the estimate only. */
const PRICES: Record<string, { input: number; output: number }> = {
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
};

type Verdict = 'right' | 'partly' | 'wrong';

interface Graded {
  id: string;
  verdict: Verdict;
  problems: string[];
  ms: number;
  landed?: PrescriptionSections;
}

const out = (line = ''): void => {
  process.stdout.write(`${line}\n`);
};

/** Every chat call's token counts, read off the responses as they pass. */
const tokens = { input: 0, output: 0 };
const realFetch = global.fetch;
global.fetch = async (...args: Parameters<typeof fetch>) => {
  const response = await realFetch(...args);
  if (String(args[0]).includes('/chat/completions')) {
    const { usage } = (await response.clone().json()) as {
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    tokens.input += usage?.prompt_tokens ?? 0;
    tokens.output += usage?.completion_tokens ?? 0;
  }
  return response;
};

const matches = (expected: LineExpect, line: string): boolean =>
  typeof expected === 'string' ? normaliseLine(expected) === normaliseLine(line) : expected.test(normaliseLine(line));

const describeDose = (pattern: MedicineItem['pattern']): string =>
  'sos' in pattern ? 'SOS' : `${pattern.m}+${pattern.a}+${pattern.n}`;

/** What's wrong with one medicine line, field by field. */
const medicineProblems = (want: MedicineExpect, got: MedicineItem): string[] => {
  const problems: string[] = [];
  const label = got.name;
  if (want.strength && !want.strength.test(got.strength.toLowerCase()))
    problems.push(`${label}: strength "${got.strength}"`);
  if (want.form && want.form !== got.form) problems.push(`${label}: form ${got.form}, wanted ${want.form}`);
  if (want.route && want.route !== got.route) problems.push(`${label}: route ${got.route}, wanted ${want.route}`);
  if (want.pattern && describeDose(want.pattern) !== describeDose(got.pattern)) {
    problems.push(`${label}: dose ${describeDose(got.pattern)}, wanted ${describeDose(want.pattern)}`);
  }
  if (want.timing && want.timing !== got.timing) problems.push(`${label}: timing ${got.timing}, wanted ${want.timing}`);
  if (want.durationDays !== undefined && want.durationDays !== got.durationDays) {
    problems.push(`${label}: ${got.durationDays} days, wanted ${want.durationDays}`);
  }
  if (want.flags && [...want.flags].sort().join(',') !== [...got.flags].sort().join(',')) {
    problems.push(`${label}: flags [${got.flags.join(', ')}], wanted [${want.flags.join(', ')}]`);
  }
  (want.flagsInclude ?? []).forEach((flag) => {
    if (!got.flags.includes(flag)) problems.push(`${label}: no ${flag} flag`);
  });
  (want.instruction ?? []).forEach((pattern) => {
    if (!pattern.test(got.instructionEn.toLowerCase()))
      problems.push(`${label}: instruction "${got.instructionEn}" lacks ${pattern}`);
  });
  return problems;
};

/** Grade what landed: each expected line found once, nothing extra anywhere. */
const grade = (testCase: EvalCase, sections: PrescriptionSections): { score: number; total: number; problems: string[] } => {
  const problems: string[] = [];
  let score = 0;
  let total = 0;

  TEXT_SECTIONS.forEach((section) => {
    const wanted = testCase.expect[section] ?? [];
    const left = sections[section].map((item) => item.text);
    wanted.forEach((want) => {
      total += 1;
      const at = left.findIndex((line) => matches(want, line));
      if (at >= 0) {
        score += 1;
        left.splice(at, 1);
      } else {
        problems.push(`${section}: missing ${want}`);
      }
    });
    left.forEach((line) => {
      total += 1;
      problems.push(`${section}: extra "${line}"`);
    });
  });

  const medicines = [...sections.medicines];
  (testCase.expect.medicines ?? []).forEach((want) => {
    total += 1;
    const at = medicines.findIndex((line) => want.name.test(line.name.toLowerCase()));
    if (at < 0) {
      problems.push(`medicines: missing ${want.name}`);
      return;
    }
    const wrong = medicineProblems(want, medicines[at]);
    score += wrong.length === 0 ? 1 : 0.5;
    problems.push(...wrong.map((problem) => `medicines: ${problem}`));
    medicines.splice(at, 1);
  });
  medicines.forEach((line) => {
    total += 1;
    problems.push(`medicines: extra "${line.name} ${line.strength}"`);
  });

  const { followUp } = sections;
  const want = testCase.expect.followUp;
  const hasFollowUp = followUp.inDays !== null || followUp.date !== null || followUp.note !== '';
  if (want) {
    total += 1;
    const wrong: string[] = [];
    if (want.inDays !== undefined && followUp.inDays !== want.inDays)
      wrong.push(`in ${followUp.inDays} days, wanted ${want.inDays}`);
    if (want.date !== undefined && followUp.date !== want.date) wrong.push(`date ${followUp.date}, wanted ${want.date}`);
    if (want.note && !want.note.test(followUp.note.toLowerCase())) wrong.push(`note "${followUp.note}" lacks ${want.note}`);
    score += wrong.length === 0 ? 1 : 0;
    problems.push(...wrong.map((problem) => `followUp: ${problem}`));
  } else if (hasFollowUp) {
    total += 1;
    problems.push(`followUp: extra ${JSON.stringify(followUp)}`);
  }

  return { score, total, problems };
};

const runCase = async (testCase: EvalCase): Promise<Graded> => {
  const started = Date.now();
  const actorId = new Types.ObjectId();
  try {
    let sections = prescriptionSectionsSchema.parse({}) as PrescriptionSections;
    if (testCase.before) sections = applyOps(sections, testCase.before, { actorId, origin: 'typed' }).sections;

    const heard = await transcribe(Buffer.from(testCase.said, 'utf8'), 'audio/m4a');
    const extraction = await extractOps({ transcript: heard.transcript, spans: heard.spans, sections });
    const landed = applyOps(sections, extraction.ops, { actorId, origin: 'voice' }).sections;

    const { score, total, problems } = grade(testCase, landed);
    let verdict: Verdict = 'wrong';
    if (problems.length === 0) verdict = 'right';
    else if (total > 0 && score / total >= 0.5) verdict = 'partly';
    return { id: testCase.id, verdict, problems, ms: Date.now() - started, landed };
  } catch (failure) {
    return {
      id: testCase.id,
      verdict: 'wrong',
      problems: [`failed: ${(failure as Error).message}`],
      ms: Date.now() - started,
    };
  }
};

/** A few at a time, so a run takes minutes, not a quarter of an hour. */
const inBatches = async <T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    // eslint-disable-next-line no-await-in-loop
    results.push(...(await Promise.all(items.slice(start, start + size).map(work))));
  }
  return results;
};

const main = async (): Promise<void> => {
  if (config.voice.llmProvider !== 'openai' || !config.openai.apiKey) {
    throw new Error('Set LLM_PROVIDER=openai and an OpenAI key in .env to run the accuracy check.');
  }
  // The case's words stand in for what was heard.
  config.voice.sttProvider = 'mock';
  if (process.env.MODEL) config.openai.model = process.env.MODEL;
  if (process.env.TIMEOUT_MS) config.voice.segmentTimeoutMs = Number(process.env.TIMEOUT_MS);

  const only = (process.env.ONLY ?? '').split(',').filter(Boolean);
  const cases = CASES.filter((testCase) => only.length === 0 || only.includes(testCase.id));
  out(`Dictation accuracy: ${cases.length} cases on ${config.openai.model}`);

  const results = await inBatches(cases, 5, runCase);
  results.forEach((result) => {
    out(`${result.id.padEnd(4)} ${result.verdict.padEnd(7)} ${(result.ms / 1000).toFixed(1)}s`);
    result.problems.forEach((problem) => out(`       ${problem}`));
  });

  const count = (verdict: Verdict) => results.filter((result) => result.verdict === verdict).length;
  const price = PRICES[config.openai.model];
  const cost = price ? (tokens.input * price.input + tokens.output * price.output) / 1_000_000 : null;
  const slowest = Math.max(...results.map((result) => result.ms));
  out();
  out(`Right ${count('right')} · partly ${count('partly')} · wrong ${count('wrong')} (of ${results.length})`);
  out(
    `Tokens ${tokens.input} in, ${tokens.output} out · cost ${cost === null ? 'unknown for this model' : `about $${cost.toFixed(4)}`}` +
      ` · slowest case ${(slowest / 1000).toFixed(1)}s`,
  );

  if (process.env.OUT) {
    writeFileSync(process.env.OUT, JSON.stringify({ model: config.openai.model, tokens, cost, results }, null, 2));
    out(`Results in ${process.env.OUT}`);
  }
};

main().catch((failure) => {
  process.stderr.write(`${(failure as Error).message}\n`);
  process.exit(1);
});
