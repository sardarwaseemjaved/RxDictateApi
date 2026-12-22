import config from '../config/config';
import logger from '../config/logger';
import { AppError } from '../core/errors';
import {
  SECTIONS,
  medicineFlagSchema,
  medicineFormSchema,
  medicineRouteSchema,
  opSchema,
  type Op,
  type PrescriptionSections,
} from '../shared/prescription.schema';
import type { Span } from '../shared/voice.schema';
import { dictatedSpanIds, missedPieces, spanIdsOf, type WirePiece } from './dictationPieces';
import { SYSTEM_PROMPT, comingDays, todayInPakistan } from './dictationPrompt';
import { tidyLine } from './dictationStyle';
import { readDose, readDuration } from './doseWords';
import { callOpenAi, tokenCostUsd } from './openai.client';

/** What the extractor says about one span, once it has read the whole transcript. */
export interface SpanAnnotation {
  id: string;
  english: string;
  isDictation: boolean;
}

export interface Extraction {
  ops: Op[];
  spans: SpanAnnotation[];
  model: string;
  costUsd: number | null;
}

export interface ExtractionInput {
  transcript: string;
  spans: Span[];
  /** What is already on the draft, so an update can address an existing line. */
  sections: PrescriptionSections;
}

/* ------------------------------------------------------------------ *
 * The shape the model must answer in
 * ------------------------------------------------------------------ */

const nullable = (type: string) => ({ type: [type, 'null'] });

/**
 * One flat object for every section's fields rather than a union.
 *
 * Structured outputs will not take a union at the root and is awkward with
 * nested ones, and the server has to narrow the value per section anyway -
 * validateOps applies the section's own schema and strips anything that
 * section does not accept. So the model fills in what it heard, the fields it
 * did not hear stay null, and the server decides what any of it means.
 *
 * The dose and the duration are the words as said (doseSaid, durationSaid),
 * never numbers: doseWords.ts reads them from a fixed list, so a model can't
 * turn "subah shaam" into the wrong dose.
 */
const valueSchema = {
  type: 'object',
  properties: {
    text: nullable('string'),
    code: nullable('string'),
    name: nullable('string'),
    strength: nullable('string'),
    form: { type: ['string', 'null'], enum: [...medicineFormSchema.options, null] },
    route: { type: ['string', 'null'], enum: [...medicineRouteSchema.options, null] },
    doseSaid: nullable('string'),
    durationSaid: nullable('string'),
    instructionEn: nullable('string'),
    instructionUr: nullable('string'),
    flags: { type: 'array', items: { type: 'string', enum: medicineFlagSchema.options } },
    inDays: nullable('number'),
    date: nullable('string'),
    note: nullable('string'),
  },
  required: [
    'text',
    'code',
    'name',
    'strength',
    'form',
    'route',
    'doseSaid',
    'durationSaid',
    'instructionEn',
    'instructionUr',
    'flags',
    'inDays',
    'date',
    'note',
  ],
  additionalProperties: false,
} as const;

/**
 * Built from the shared constants, so renaming a section or adding a timing
 * changes what the model is allowed to say without anybody remembering to edit
 * a prompt.
 */
const responseSchema = {
  type: 'object',
  properties: {
    /**
     * First, so the model sorts every piece of what was said before it writes
     * a single op: a structured answer is written in this order.
     */
    pieces: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          said: { type: 'string' },
          english: { type: 'string' },
          section: { type: 'string', enum: [...SECTIONS, 'none'] },
          itemId: nullable('string'),
          spanIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'said', 'english', 'section', 'itemId', 'spanIds'],
        additionalProperties: false,
      },
    },
    ops: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['add', 'update', 'remove'] },
          section: { type: 'string', enum: [...SECTIONS] },
          itemId: nullable('string'),
          spanIds: { type: 'array', items: { type: 'string' } },
          pieceIds: { type: 'array', items: { type: 'string' } },
          value: valueSchema,
        },
        required: ['op', 'section', 'itemId', 'spanIds', 'pieceIds', 'value'],
        additionalProperties: false,
      },
    },
    spans: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          english: { type: 'string' },
          isDictation: { type: 'boolean' },
        },
        required: ['id', 'english', 'isDictation'],
        additionalProperties: false,
      },
    },
  },
  required: ['pieces', 'ops', 'spans'],
  additionalProperties: false,
} as const;

/** The draft as the model needs to see it: sections, with the ids it must address. */
const describeSections = (sections: PrescriptionSections): string => {
  const lines: string[] = [];

  (['complaints', 'history', 'examination', 'labs', 'dietEat', 'dietAvoid', 'advice'] as const).forEach((section) => {
    sections[section].forEach((item) => lines.push(`${section} [${item.id}] ${item.text}`));
  });
  sections.diagnosis.forEach((item) => lines.push(`diagnosis [${item.id}] ${item.text}`));
  sections.medicines.forEach((medicine) => {
    const dose = 'sos' in medicine.pattern ? 'SOS' : `${medicine.pattern.m}-${medicine.pattern.a}-${medicine.pattern.n}`;
    lines.push(
      `medicines [${medicine.id}] ${medicine.name} ${medicine.strength} ${medicine.form} ${dose} ${medicine.timing} ${medicine.durationDays}d`,
    );
  });

  const { followUp } = sections;
  if (followUp.date || followUp.inDays !== null || followUp.note) {
    lines.push(`followUp date=${followUp.date ?? '-'} inDays=${followUp.inDays ?? '-'} note=${followUp.note}`);
  }

  return lines.length > 0 ? lines.join('\n') : '(the draft is empty)';
};

/* ------------------------------------------------------------------ *
 * The answer, turned into ops
 * ------------------------------------------------------------------ */

interface WireValue {
  [key: string]: unknown;
  doseSaid?: string | null;
  durationSaid?: string | null;
  flags?: string[];
}

interface WireOp {
  op: string;
  section: string;
  itemId: string | null;
  spanIds: string[];
  pieceIds?: string[];
  value: WireValue;
}

/** The two flags read from the words, which the server sets and the model doesn't. */
const WORD_FLAGS = ['dose_unclear', 'duration_unclear'];

const wasSaid = (words: unknown): boolean => typeof words === 'string' && words.trim() !== '';

/**
 * A medicine's dose, timing and duration, read from the words as said.
 *
 * A new line with no dose or duration said is flagged, so it can't be
 * approved on the schema's default. A change only touches what it said: "make
 * it three times a day" settles the dose flag and leaves the duration's alone.
 * What the line can't hold yet ("5 ml", "Stat") goes in the instruction, ahead
 * of anything the model put there.
 */
const withDoseWords = (
  heard: Record<string, unknown>,
  wire: WireOp,
  sections: PrescriptionSections,
): Record<string, unknown> => {
  const value = { ...heard };
  const isNew = wire.op === 'add';
  // "5 ml" heard as the strength is how much to take, which the line can't hold yet.
  const amount = typeof value.strength === 'string' && /^\d+(\.\d+)?\s*ml$/i.test(value.strength.trim());
  if (amount) {
    value.instructionEn = [String(value.strength).trim(), value.instructionEn].filter(Boolean).join(', ');
    value.strength = '';
  }
  const dose = readDose(wire.value.doseSaid);
  const duration = readDuration(wire.value.durationSaid);
  const existing = isNew ? [] : (sections.medicines.find((line) => line.id === wire.itemId)?.flags ?? []);
  const flags = new Set<string>([...existing, ...((value.flags as string[] | undefined) ?? [])]);

  if (dose.pattern) value.pattern = dose.pattern;
  // Food words the model put with the instruction rather than the dose still count.
  const timing = dose.timing ?? readDose(typeof value.instructionEn === 'string' ? value.instructionEn : null).timing;
  if (timing) value.timing = timing;
  if (dose.instruction) {
    value.instructionEn = [dose.instruction, value.instructionEn].filter(Boolean).join(', ');
  }
  if (duration.days !== undefined) value.durationDays = duration.days;

  if (isNew || wasSaid(wire.value.doseSaid) || amount) {
    if (dose.isClear && !amount) flags.delete('dose_unclear');
    else flags.add('dose_unclear');
  }
  if (isNew || wasSaid(wire.value.durationSaid)) {
    if (duration.isClear) flags.delete('duration_unclear');
    else flags.add('duration_unclear');
  }
  if (!isNew && !value.flags && !wasSaid(wire.value.doseSaid) && !wasSaid(wire.value.durationSaid)) {
    // Nothing said about the dose or how long: the stored flags stay as they are.
    return value;
  }

  const finalFlags = [...flags];
  if (isNew && finalFlags.length === 0) delete value.flags;
  else value.flags = finalFlags;
  return value;
};

/**
 * Drop everything the model did not hear, read the dose words, and tidy a
 * text line into a note.
 *
 * Anything left that the section does not accept is stripped by validateOps,
 * and anything missing that it needs fails there. This only has to stop nulls
 * being read as "set this to nothing".
 */
const toOpValue = (wire: WireOp, sections: PrescriptionSections, todayIso: string): Record<string, unknown> => {
  const value: Record<string, unknown> = {};

  Object.entries(wire.value ?? {}).forEach(([key, item]) => {
    if (item === null || item === undefined) return;
    if (key === 'doseSaid' || key === 'durationSaid') return;
    if (key === 'flags') {
      const kept = Array.isArray(item) ? item.filter((flag) => !WORD_FLAGS.includes(flag as string)) : [];
      if (kept.length > 0) value.flags = kept;
      return;
    }
    value[key] = item;
  });

  if (wire.section === 'medicines') return withDoseWords(value, wire, sections);
  if (wire.section === 'followUp') {
    // A date already gone can only be a misreading of the day said.
    if (typeof value.date === 'string' && value.date < todayIso) delete value.date;
    return value;
  }
  if (typeof value.text === 'string') value.text = tidyLine(wire.section, value.text);
  return value;
};

/** The sections whose line is only words. */
const TEXT_SECTIONS: readonly string[] = SECTIONS.filter((section) => section !== 'medicines' && section !== 'followUp');

/** An add or update of a text line that carries no words. */
const isTextless = (wire: WireOp): boolean =>
  TEXT_SECTIONS.includes(wire.section) && wire.op !== 'remove' && !wasSaid(wire.value?.text);

/**
 * A change or removal that names no line. There is nothing it could address,
 * and it would fail the whole part; what the doctor said is in the add beside it.
 */
const isAimless = (wire: WireOp): boolean => wire.section !== 'followUp' && wire.op !== 'add' && !wire.itemId;

/** "Weight 21 kg\nTemp 102°F" (or "Wt 21 kg | Temp 102") in one text is two lines: one op each. */
const splitLines = (wire: WireOp): WireOp[] => {
  const { text } = wire.value ?? {};
  if (wire.op !== 'add' || typeof text !== 'string' || !/\n|\s\|\s/.test(text)) return [wire];
  return text
    .split(/\n+|\s\|\s/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ ...wire, value: { ...wire.value, text: line } }));
};

/** Reasoning models refuse a temperature; the older ones are given 0, since nothing here is taste. */
const takesTemperature = (model: string): boolean => /^gpt-4/.test(model);

interface ChatCompletion {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * Turn a transcript into operations.
 *
 * This is the half of the voice feature the server does not trust. Whatever
 * comes back is a proposal: it is shape-checked here and then checked again,
 * properly, by prescriptionOps.validateOps before a single section is touched.
 * An extractor that invents a field, a section or an item id gets an
 * OP_INVALID and the segment is marked failed. That is rule 6, and it is why
 * this file can be replaced without anybody auditing the prescription code.
 */
export const extractOps = async (input: ExtractionInput): Promise<Extraction> => {
  if (config.voice.llmProvider === 'none') {
    throw new AppError('TRANSCRIPTION_FAILED', 'No ops extractor is configured on this server.');
  }

  if (config.voice.llmProvider === 'openai') {
    const answer = await callOpenAi<ChatCompletion>({
      path: '/chat/completions',
      json: true,
      // The rest of the segment's budget; the transcription has had its share.
      timeoutMs: Math.round(config.voice.segmentTimeoutMs * 0.35),
      body: JSON.stringify({
        model: config.openai.model,
        ...(takesTemperature(config.openai.model) ? { temperature: 0 } : {}),
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'prescription_ops', strict: true, schema: responseSchema },
        },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              `Today is ${todayInPakistan()}. The coming days: ${comingDays()}.`,
              '',
              'Draft so far:',
              describeSections(input.sections),
              '',
              'Spans of what was just said:',
              ...input.spans.map((span) => `[${span.id}] (${span.lang}) ${span.original}`),
            ].join('\n'),
          },
        ],
      }),
    });

    const content = answer.choices?.[0]?.message?.content;
    if (!content) {
      throw new AppError('TRANSCRIPTION_FAILED', 'The dictation service returned an empty answer. Please retry.');
    }

    let parsed: { pieces?: WirePiece[]; ops?: WireOp[]; spans?: SpanAnnotation[] };
    try {
      parsed = JSON.parse(content) as { pieces?: WirePiece[]; ops?: WireOp[]; spans?: SpanAnnotation[] };
    } catch {
      throw new AppError('TRANSCRIPTION_FAILED', 'The dictation service returned something that is not valid JSON.');
    }

    const pieces = parsed.pieces ?? [];
    // A text line with no words changes nothing and would fail the whole part.
    // Its pieces are left untaken instead, so the net below writes each one.
    const wireOps = (parsed.ops ?? []).filter((wire) => !isTextless(wire) && !isAimless(wire)).flatMap(splitLines);
    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    const candidates = wireOps.map((wire) => ({
      // The follow-up is one object, so "add" can only mean filling it in.
      op: wire.section === 'followUp' && wire.op === 'add' ? 'update' : wire.op,
      section: wire.section,
      itemId: wire.section === 'followUp' ? null : wire.itemId,
      value: toOpValue({ ...wire, value: wire.value ?? {} }, input.sections, todayIso),
      spanIds: spanIdsOf(wire.spanIds ?? [], wire.pieceIds ?? [], pieces),
    }));

    // A follow-up the model heard nothing usable for would fail the whole
    // part; dropping it loses nothing that was said clearly.
    const usable = candidates.filter((op) => op.section !== 'followUp' || Object.keys(op.value).length > 0);
    candidates.splice(0, candidates.length, ...usable);

    // What the model sorted into a section but then wrote no op for still
    // reaches the draft, so a line is never lost between its two steps.
    const missed = missedPieces(
      pieces,
      wireOps.flatMap((wire) => wire.pieceIds ?? []),
    );
    if (missed.lines.length > 0 || missed.unplaced > 0) {
      logger.warn(`[voice] extractor left pieces without an op: added=${missed.lines.length} unplaced=${missed.unplaced}`);
    }
    candidates.push(...missed.lines.map((line) => ({ ...line, value: { text: tidyLine(line.section, line.value.text) } })));

    // A span with anything sorted into a section is dictation, whatever the
    // model said of the span as a whole.
    const dictated = dictatedSpanIds(pieces);
    const spans = (parsed.spans ?? []).map((span) => ({
      ...span,
      isDictation: span.isDictation || dictated.has(span.id),
    }));

    // Shape only. Whether the section accepts this value, and whether the item
    // id exists, is the server's call and not the extractor's.
    const result = opSchema.array().safeParse(candidates);
    if (!result.success) {
      throw new AppError('OP_INVALID', 'The extractor returned ops that are not the right shape.', result.error.issues);
    }

    return {
      ops: result.data,
      spans,
      model: config.openai.model,
      costUsd: tokenCostUsd(config.openai.model, answer.usage?.prompt_tokens ?? 0, answer.usage?.completion_tokens ?? 0),
    };
  }

  /**
   * The deterministic driver. A JSON array of ops in the transcript is handed
   * straight through, which is how the validation path is tested - including
   * with ops that are deliberately wrong - and anything else becomes one
   * complaint per dictated span.
   */
  const trimmed = input.transcript.trim();

  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError('TRANSCRIPTION_FAILED', 'The extractor returned something that is not valid JSON.');
    }
    const result = opSchema.array().safeParse(parsed);
    if (!result.success) {
      throw new AppError('OP_INVALID', 'The extractor returned ops that are not the right shape.', result.error.issues);
    }
    return { ops: result.data, spans: [], model: 'mock-llm', costUsd: 0 };
  }

  return {
    ops: input.spans
      .filter((span) => span.isDictation)
      .map((span) => ({
        op: 'add' as const,
        section: 'complaints' as const,
        itemId: null,
        value: { text: span.english },
        spanIds: [span.id],
      })),
    spans: [],
    model: 'mock-llm',
    costUsd: 0,
  };
};

export default { extractOps };
