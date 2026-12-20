import type { Types } from 'mongoose';
import { drugKeys } from '../models';
import { AppError } from '../core/errors';
import { writeAudit } from '../core/audit';
import type { Scope } from '../core/db';
import {
  CLINIC_CSV_COLUMNS,
  CLINIC_CSV_MAX_ROWS,
  DRUG_FIELD_MAX,
  type ClinicCsvCheckView,
  type ClinicCsvLoadView,
  type ClinicCsvRow,
} from '../shared/drug.schema';
import { parseCsv } from '../utils/csv';
import { FORM_NAMES } from './companyProduct.service';
import { addMedicine, matchMedicines, type MedicineFields } from './drug.service';
import { knownFormFromFile } from './drugImport.service';
import { announceMedicines } from './drugList.service';

/**
 * The clinic's list from a CSV, on the web. Unlike a company's file, a row
 * with a problem never holds up the rest: it is skipped, and says why, so the
 * clinic can fix those lines and send them again. Each row that loads goes
 * through the same path as Add, so a medicine that already exists is reused.
 */

type Audited = Scope & { requestId?: string | null };
type Column = (typeof CLINIC_CSV_COLUMNS)[number];
type TextField = keyof typeof DRUG_FIELD_MAX;

interface CheckedRow extends ClinicCsvRow {
  fields: MedicineFields | null;
}

/** Which column fills which field, and what a problem calls it. */
const TEXT_FIELDS: { column: Column; field: TextField; name: string }[] = [
  { column: 'brand', field: 'brand', name: 'Brand name' },
  { column: 'composition', field: 'generic', name: 'Composition' },
  { column: 'strength', field: 'strength', name: 'Strength' },
  { column: 'pack', field: 'pack', name: 'Pack' },
  { column: 'company', field: 'company', name: 'Company' },
];

/** A whole file refused, in a sentence a doctor can read: the web shows the message as it is. */
const refuse = (message: string): AppError => new AppError('VALIDATION_ERROR', message, [{ field: 'body.csv', message }]);

/** Every row, with what it comes to or why it is skipped. Changes nothing. */
const checkRows = async (scope: Scope, csv: string): Promise<CheckedRow[]> => {
  const [header, ...rows] = parseCsv(csv);
  const columns = (header ?? []).map((name) => name.trim().toLowerCase());
  if (!columns.includes('brand')) {
    throw refuse('The file needs a brand column.');
  }
  if (rows.length === 0) {
    throw refuse('The file has no rows.');
  }
  if (rows.length > CLINIC_CSV_MAX_ROWS) {
    throw refuse(`A file may have at most ${CLINIC_CSV_MAX_ROWS} rows; this one has ${rows.length}.`);
  }
  const read = (row: string[], column: Column): string => {
    const at = columns.indexOf(column);
    return at === -1 ? '' : (row[at] ?? '').trim();
  };

  const parsed = rows.map((row, index) => {
    const line = index + 2;
    const brand = read(row, 'brand');
    const problems: string[] = [];
    if (!brand) {
      problems.push('No brand name');
    }
    TEXT_FIELDS.forEach(({ column, field, name }) => {
      if (read(row, column).length > DRUG_FIELD_MAX[field]) {
        problems.push(`${name} is longer than ${DRUG_FIELD_MAX[field]} characters`);
      }
    });
    const formText = read(row, 'form');
    const form = formText ? knownFormFromFile(formText) : 'other';
    if (!form) {
      problems.push(`Form '${formText}' isn't one we know. Use ${Object.values(FORM_NAMES).join(', ')}`);
    }
    const fields: MedicineFields | null =
      problems.length === 0 && form
        ? {
            brand,
            generic: read(row, 'composition'),
            strength: read(row, 'strength'),
            form,
            pack: read(row, 'pack'),
            company: read(row, 'company'),
          }
        : null;
    return { line, brand, problems, fields };
  });

  const firstLine = new Map<string, number>();
  const identities = parsed.map(({ line, fields, problems }) => {
    if (!fields) return null;
    const { identityKey } = drugKeys(fields);
    const earlier = firstLine.get(identityKey);
    if (earlier !== undefined) {
      problems.push(`The same medicine is already on line ${earlier} of this file`);
      return null;
    }
    firstLine.set(identityKey, line);
    return identityKey;
  });

  const matches = await matchMedicines(
    scope,
    'clinic',
    identities.filter((key): key is string => key !== null),
  );
  return parsed.map((row, index) => {
    const identityKey = identities[index];
    const match = identityKey ? matches.get(identityKey) : undefined;
    if (!identityKey || !match) {
      return { ...row, fields: null, outcome: null };
    }
    if (match.isOnList) {
      return { ...row, outcome: 'onList' };
    }
    return { ...row, outcome: match.drug ? 'reuse' : 'new' };
  });
};

const toRow = ({ line, brand, outcome, problems }: CheckedRow): ClinicCsvRow => ({ line, brand, outcome, problems });

/** `POST /drug-lists/clinic/csv/check`: what loading the file would do. */
export const checkClinicCsv = async (scope: Scope, csv: string): Promise<ClinicCsvCheckView> => {
  const rows = await checkRows(scope, csv);
  const count = (outcome: ClinicCsvRow['outcome']) => rows.filter((row) => row.outcome === outcome).length;
  return {
    rows: rows.map(toRow),
    counts: { new: count('new'), reuse: count('reuse'), onList: count('onList'), skipped: count(null) },
  };
};

/**
 * `POST /drug-lists/clinic/csv`: every row without a problem goes on the
 * clinic's list, one at a time and in order, and the rest are skipped. The
 * clinic hears once, at the end.
 */
export const loadClinicCsv = async (scope: Audited, csv: string): Promise<ClinicCsvLoadView> => {
  const rows = await checkRows(scope, csv);
  const toAdd = rows.filter((row) => row.fields && row.outcome !== 'onList');

  const results = await toAdd.reduce<Promise<{ added: number; created: number; last: Types.ObjectId | null }>>(
    async (previous, row) => {
      const totals = await previous;
      const { drug, created, added } = await addMedicine(scope, 'clinic', row.fields!, { announce: false });
      return {
        added: totals.added + (added ? 1 : 0),
        created: totals.created + (created ? 1 : 0),
        last: added ? drug._id : totals.last,
      };
    },
    Promise.resolve({ added: 0, created: 0, last: null }),
  );

  const skipped = rows.filter((row) => row.outcome === null).map(toRow);
  const alreadyOnList = rows.length - skipped.length - results.added;
  if (results.last) {
    announceMedicines(scope, 'clinic', results.last);
  }
  await writeAudit(scope, {
    action: 'drugList.import',
    entity: 'drug',
    after: { owner: 'clinic', added: results.added, created: results.created, alreadyOnList, skipped: skipped.length },
    requestId: scope.requestId ?? null,
  });
  return { added: results.added, alreadyOnList, skipped };
};

export default { checkClinicCsv, loadClinicCsv };
