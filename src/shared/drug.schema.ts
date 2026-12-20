import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';
import { dosePatternSchema, medicineFormSchema, medicineItemSchema, medicineTimingSchema } from './prescription.schema';
import { submissionSummarySchema } from './submissionStatus';

/**
 * - `national`: the catalog: the DRAP import, and what a reviewer approved -
 *   a company's product, or a clinic's item published to everyone.
 * - `clinic`: one clinic's own item, seen only inside that clinic.
 * - `doctor`: one doctor's, seen only by that doctor in that clinic.
 */
export const drugScopeSchema = z.enum(['national', 'clinic', 'doctor']);
export type DrugScope = z.infer<typeof drugScopeSchema>;

/**
 * Where a row came from. `company` is a company's own product, or a DRAP row a
 * company claimed: its `company` text is that company's name. A company's rows
 * rank like any other; nothing paid or promoted ever touches suggestions.
 */
export const drugSourceSchema = z.enum(['drapImport', 'clinic', 'typed', 'company']);
export type DrugSource = z.infer<typeof drugSourceSchema>;

/**
 * Only `active` and `discontinued` are used on a row. What is still in review
 * is a submission, not a row, so nothing a doctor sees is ever pending.
 */
export const drugStatusSchema = z.enum(['pending', 'active', 'rejected', 'discontinued']);
export type DrugStatus = z.infer<typeof drugStatusSchema>;

export const drugViewSchema = z.object({
  id: objectIdSchema,
  brand: z.string(),
  /** The composition, as DRAP writes it: "Paracetamol 500mg + Caffeine 65mg". */
  generic: z.string(),
  strength: z.string(),
  form: medicineFormSchema,
  /** Such as 10x10. */
  pack: z.string(),
  company: z.string(),
  aliases: z.array(z.string()),
  drapRegNo: z.string().nullable(),
  scope: drugScopeSchema,
  source: drugSourceSchema,
  status: drugStatusSchema,
  /** False only for what a doctor typed that nothing else matched. */
  verified: z.boolean(),
});
export type DrugView = z.infer<typeof drugViewSchema>;

/**
 * How an owner usually prescribes a drug: the same shapes as a medicine line.
 * Only what they said is kept. A line's defaults would invent a dose nobody
 * chose, so a field left out stays out.
 */
export const usualSchema = z.object({
  pattern: dosePatternSchema.optional(),
  timing: medicineTimingSchema.optional(),
  durationDays: medicineItemSchema.shape.durationDays.unwrap().optional(),
  instructionEn: medicineItemSchema.shape.instructionEn.unwrap().optional(),
  instructionUr: medicineItemSchema.shape.instructionUr.unwrap().optional(),
});
export type Usual = z.infer<typeof usualSchema>;

/**
 * `GET /drugs`: the same path, `q` and `limit` as ever. The server applies the
 * caller's effective `medicines.source`. `everywhere=true` searches as `all`
 * for this one request, which is the app's "Search all medicines" when `myList`
 * finds nothing; it never changes the setting.
 */
export const searchDrugsQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  everywhere: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type SearchDrugsQuery = z.infer<typeof searchDrugsQuerySchema>;

/** One result of `GET /drugs`. */
export const drugSuggestionSchema = drugViewSchema.extend({
  inMyList: z.boolean(),
  inClinicList: z.boolean(),
  /** From the doctor's own list, otherwise from the clinic's, otherwise null. */
  usual: usualSchema.nullable(),
});
export type DrugSuggestion = z.infer<typeof drugSuggestionSchema>;

/** The longest each text field of a medicine may be, in characters. */
export const DRUG_FIELD_MAX = { brand: 200, generic: 500, strength: 60, pack: 60, company: 200 } as const;

const drugFields = {
  brand: z.string().trim().min(1).max(DRUG_FIELD_MAX.brand),
  generic: z.string().trim().max(DRUG_FIELD_MAX.generic),
  strength: z.string().trim().max(DRUG_FIELD_MAX.strength),
  form: medicineFormSchema,
  pack: z.string().trim().max(DRUG_FIELD_MAX.pack),
  company: z.string().trim().max(DRUG_FIELD_MAX.company),
};

/**
 * `POST /drugs`: a medicine nothing else has, for the clinic's list or the
 * doctor's own. An exact duplicate the caller can already see is reused and put
 * on that list instead.
 */
export const createDrugBodySchema = z.object({
  brand: drugFields.brand,
  generic: drugFields.generic.default(''),
  strength: drugFields.strength.default(''),
  form: drugFields.form.default('tab'),
  pack: drugFields.pack.default(''),
  company: drugFields.company.default(''),
  for: z.enum(['clinic', 'me']),
});
export type CreateDrugBody = z.infer<typeof createDrugBodySchema>;

/** `PATCH /drugs/:id`. Built without defaults, so only what is sent changes. */
export const updateDrugBodySchema = z
  .object(drugFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'nothing to change');
export type UpdateDrugBody = z.infer<typeof updateDrugBodySchema>;

/** Whose list: the caller's own in this clinic, or the clinic's. */
export const drugListOwnerSchema = z.enum(['me', 'clinic']);
export type DrugListOwner = z.infer<typeof drugListOwnerSchema>;

export const drugListParamsSchema = z.object({ owner: drugListOwnerSchema });

export const drugListItemParamsSchema = z.object({ owner: drugListOwnerSchema, drugId: objectIdSchema });
export type DrugListItemParams = z.infer<typeof drugListItemParamsSchema>;

export const listDrugListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
});
export type ListDrugListQuery = z.infer<typeof listDrugListQuerySchema>;

/**
 * `PUT /drug-lists/:owner/items/:drugId`. Leaving `usual` out keeps what is
 * there, and null takes it away.
 */
export const putDrugListItemBodySchema = z.object({ usual: usualSchema.nullable().optional() });
export type PutDrugListItemBody = z.infer<typeof putDrugListItemBodySchema>;

export const drugListItemViewSchema = z.object({
  drug: drugViewSchema,
  usual: usualSchema.nullable(),
  addedAt: z.coerce.date(),
  /**
   * On the clinic's list: the latest proposal to put this item in the national
   * catalog, with its status and the reviewer's note. Null when there is none,
   * and always null on a doctor's own list.
   */
  proposal: submissionSummarySchema.nullable(),
});
export type DrugListItemView = z.infer<typeof drugListItemViewSchema>;

/* ------------------------------------------------------------------ *
 * The clinic's list from a CSV (the web only)
 * ------------------------------------------------------------------ */

export const CLINIC_CSV_MAX_ROWS = 500;

/**
 * The columns a clinic's file may have, in any order and any case. Only
 * `brand` is required; any other column is ignored, so DRAP's file works too.
 */
export const CLINIC_CSV_COLUMNS = ['brand', 'composition', 'strength', 'form', 'pack', 'company'] as const;

/**
 * `POST /drug-lists/clinic/csv/check` and `POST /drug-lists/clinic/csv`: the
 * file's text. 500 rows are far under the API's JSON limit.
 */
export const clinicCsvBodySchema = z.object({ csv: z.string().min(1).max(1_000_000) });
export type ClinicCsvBody = z.infer<typeof clinicCsvBodySchema>;

/**
 * What a row comes to: `new` makes a clinic medicine, `reuse` puts a medicine
 * that already exists on the list, `onList` is already there. A row with
 * problems is skipped and has no outcome.
 */
export const clinicCsvOutcomeSchema = z.enum(['new', 'reuse', 'onList']);
export type ClinicCsvOutcome = z.infer<typeof clinicCsvOutcomeSchema>;

/** One row of the file. `line` counts the header as line 1; a quoted line break moves it. */
export const clinicCsvRowSchema = z.object({
  line: z.number().int(),
  brand: z.string(),
  outcome: clinicCsvOutcomeSchema.nullable(),
  /** Each a sentence naming what to fix. Empty for a row that loads. */
  problems: z.array(z.string()),
});
export type ClinicCsvRow = z.infer<typeof clinicCsvRowSchema>;

/** What loading the file would do. Changes nothing. */
export const clinicCsvCheckViewSchema = z.object({
  rows: z.array(clinicCsvRowSchema),
  counts: z.object({
    new: z.number().int(),
    reuse: z.number().int(),
    onList: z.number().int(),
    skipped: z.number().int(),
  }),
});
export type ClinicCsvCheckView = z.infer<typeof clinicCsvCheckViewSchema>;

/** What loading did: the rows with problems were skipped, the rest added. */
export const clinicCsvLoadViewSchema = z.object({
  added: z.number().int(),
  alreadyOnList: z.number().int(),
  skipped: z.array(clinicCsvRowSchema),
});
export type ClinicCsvLoadView = z.infer<typeof clinicCsvLoadViewSchema>;
