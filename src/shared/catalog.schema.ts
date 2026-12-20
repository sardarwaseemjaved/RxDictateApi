import { z } from 'zod';
import { paginationQuerySchema } from './common';
import { drugSourceSchema } from './drug.schema';

/**
 * The national medicine list, as RxDictate's console sees it: browsing it
 * (`drug.catalog.read`) and loading DRAP's file into it
 * (`drug.catalog.import`). Each row is a `DrugView`.
 */

/**
 * `GET /catalog`: by brand, composition or exact registration number. A row
 * is only ever active or discontinued; leaving `status` out lists both.
 */
export const listCatalogQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['active', 'discontinued']).optional(),
  source: drugSourceSchema.optional(),
});
export type ListCatalogQuery = z.infer<typeof listCatalogQuerySchema>;

/** The columns DRAP's file has, in any order: what `drap-data/to_csv.py` writes. */
export const CATALOG_IMPORT_COLUMNS = [
  'registrationNo',
  'brand',
  'composition',
  'strength',
  'form',
  'pack',
  'company',
] as const;

/**
 * The biggest file the console sends, as text in the JSON body. DRAP's whole
 * register is a few MB, and this stays under the API's JSON limit.
 */
export const CATALOG_IMPORT_MAX_CHARS = 20_000_000;

/**
 * `POST /catalog/import/check` and `POST /catalog/import`: the file's text.
 * `discontinueMissing` retires every national row the file leaves out, except
 * a company's; without it nothing is ever removed.
 */
export const catalogImportBodySchema = z.object({
  csv: z.string().min(1).max(CATALOG_IMPORT_MAX_CHARS),
  discontinueMissing: z.boolean().default(false),
});
export type CatalogImportBody = z.infer<typeof catalogImportBodySchema>;

/** A line of the file that was left out, and why. The line is a hint: a quoted line break moves it. */
export const catalogSkippedRowSchema = z.object({
  line: z.number().int(),
  registrationNo: z.string(),
  reason: z.string(),
});
export type CatalogSkippedRow = z.infer<typeof catalogSkippedRowSchema>;

/** What a check would do, or what a load did. A check (`dryRun`) changes nothing. */
export const catalogImportSummarySchema = z.object({
  dryRun: z.boolean(),
  inserted: z.number().int(),
  updated: z.number().int(),
  discontinued: z.number().int(),
  skipped: z.array(catalogSkippedRowSchema),
});
export type CatalogImportSummary = z.infer<typeof catalogImportSummarySchema>;
