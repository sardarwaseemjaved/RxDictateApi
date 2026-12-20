import { catalogImportBodySchema, listCatalogQuerySchema } from '../shared/catalog.schema';

export const listCatalog = { query: listCatalogQuerySchema };
export const importFile = { body: catalogImportBodySchema };
