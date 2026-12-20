import { Drug } from '../models';
import type { Scope } from '../core/db';
import type { PageMeta } from '../shared/response';
import type { DrugView } from '../shared/drug.schema';
import type { CatalogImportBody, CatalogImportSummary, ListCatalogQuery } from '../shared/catalog.schema';
import { nationalRows, prefixOf, toDrugView } from './drugAccess.service';
import { importDrugs } from './drugImport.service';

/**
 * The national medicine list in RxDictate's console. Loading DRAP's file goes
 * through the same importer as `yarn drugs:import`, with the same rules: keyed
 * by registration number, a company's product left alone, and nothing removed
 * unless `discontinueMissing` says so.
 */

/** `GET /catalog`: by name, a page at a time, the way the type-ahead spells a name. */
export const listCatalog = async (query: ListCatalogQuery): Promise<{ drugs: DrugView[]; meta: PageMeta }> => {
  const prefix = query.q ? prefixOf(query.q) : null;
  const result = await Drug.paginate(
    {
      ...nationalRows,
      ...(query.status ? { status: query.status } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(prefix ? { $or: [{ nameKeys: prefix }, { wordKeys: prefix }, { drapRegNo: query.q }] } : {}),
    },
    { page: query.page, limit: query.limit, sortBy: 'brandKey:asc,strength:asc,_id:asc' },
  );
  return {
    drugs: result.results.map(toDrugView),
    meta: { page: result.page, limit: result.limit, total: result.totalResults, totalPages: result.totalPages },
  };
};

/** `POST /catalog/import/check`: what loading the file would do. Changes nothing. */
export const checkImport = async (body: CatalogImportBody): Promise<CatalogImportSummary> =>
  importDrugs(body.csv, { dryRun: true, discontinueMissing: body.discontinueMissing });

/** `POST /catalog/import`: loads the file, and the audit entry names who did. */
export const runImport = async (scope: Scope, body: CatalogImportBody): Promise<CatalogImportSummary> =>
  importDrugs(body.csv, { discontinueMissing: body.discontinueMissing, by: scope });

export default { listCatalog, checkImport, runImport };
