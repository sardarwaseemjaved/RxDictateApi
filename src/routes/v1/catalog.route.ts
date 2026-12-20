import express from 'express';
import { catalogController } from '../../controllers';
import { catalogValidation } from '../../validations';
import requireAuth from '../../middlewares/requireAuth';
import validate from '../../middlewares/validate';
import { PLATFORM_ONLY, resolveOrganisation } from '../../core/tenancy';
import { requireCan } from '../../core/permissions';

const router = express.Router();

/**
 * The national medicine list, for RxDictate's own console only. A reviewer
 * browses it; only the admin loads DRAP's file, checked first and then loaded.
 * A clinic searches it through GET /drugs.
 */
const platform = [requireAuth, resolveOrganisation(PLATFORM_ONLY)];

router.get(
  '/',
  ...platform,
  requireCan('drug.catalog.read'),
  validate(catalogValidation.listCatalog),
  catalogController.listCatalog,
);

// The file's text in the JSON body. A check changes nothing.
router.post(
  '/import/check',
  ...platform,
  requireCan('drug.catalog.import'),
  validate(catalogValidation.importFile),
  catalogController.checkImport,
);

router.post(
  '/import',
  ...platform,
  requireCan('drug.catalog.import'),
  validate(catalogValidation.importFile),
  catalogController.runImport,
);

export default router;
