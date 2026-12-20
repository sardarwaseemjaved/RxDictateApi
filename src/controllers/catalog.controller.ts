import { auditScope } from '../core/audit';
import * as catalogService from '../services/catalog.service';
import catchAsync from '../utils/catchAsync';
import { parsedBody, parsedQuery } from '../utils/request';
import { sendData } from '../utils/response';
import type { CatalogImportBody, ListCatalogQuery } from '../shared/catalog.schema';

/* The national medicine list, in RxDictate's console. */

export const listCatalog = catchAsync(async (req, res) => {
  const { drugs, meta } = await catalogService.listCatalog(parsedQuery<ListCatalogQuery>(req));
  sendData(res, drugs, meta);
});

export const checkImport = catchAsync(async (req, res) => {
  sendData(res, await catalogService.checkImport(parsedBody<CatalogImportBody>(req)));
});

export const runImport = catchAsync(async (req, res) => {
  sendData(res, await catalogService.runImport(auditScope(req), parsedBody<CatalogImportBody>(req)));
});
