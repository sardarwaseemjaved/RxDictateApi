import config from '../config/config';
import logger from '../config/logger';
import { prescriptionPdfKey, prescriptionPreviewKey, put } from '../core/storage';
import { Vital, type PatientDoc, type PrescriptionDoc } from '../models';
import type { LetterheadSnapshot } from '../shared/prescription.schema';
import { ageFromDob } from '../utils/time';
import { printPageHtml } from './printPage';
import { buildPrintout, type PrintPatient, type PrintVitals } from './printout.service';
import { wireSections } from './prescriptionOps.service';
import { verificationUrl } from './verify.service';

const EMPTY_LETTERHEAD: LetterheadSnapshot = {
  locationName: '',
  address: '',
  phone: '',
  timings: [],
  letterhead: { en: '', ur: '' },
  doctorName: '',
  qualifications: [],
  speciality: '',
  pmdcNo: '',
};

/** The patient as the page shows them: the age it was printed with. */
export const printPatientOf = (patient: PatientDoc | null): PrintPatient => ({
  name: patient?.name ?? '',
  age: patient?.dob ? ageFromDob(patient.dob) : (patient?.age ?? null),
  sex: patient?.sex ?? 'other',
  mrNo: patient?.mrNo ?? '',
  allergies: [...(patient?.allergies ?? [])],
});

/** The vitals taken at the prescription's visit, as the web app's page shows them. */
const vitalsOf = async (prescription: PrescriptionDoc): Promise<PrintVitals | null> =>
  prescription.visitId
    ? Vital.findOne({ visitId: prescription.visitId, practiceId: prescription.practiceId, deletedAt: null })
    : null;

/**
 * The print document: the web app's A4 page (see printPage.ts), so a
 * prescription printed from the phone is the one printed from the web.
 *
 * Built from the prescription's own letterheadSnapshot and never from the live
 * location, so a clinic that changes its address tomorrow does not change a
 * page that was printed today.
 */
export interface RenderOptions {
  /**
   * A preview of something not yet signed: the draft watermark, "Not valid
   * until the doctor approves it", and no number or QR, because a draft has
   * neither and must not look checkable.
   */
  draft?: boolean;
  /**
   * The letterhead to print. A draft has no frozen snapshot yet, so a preview
   * passes the live one; an approved prescription passes nothing and gets the
   * snapshot it was signed with.
   */
  letterhead?: LetterheadSnapshot;
}

export const prescriptionHtml = (
  prescription: PrescriptionDoc,
  patient: PrintPatient,
  vitals: PrintVitals | null,
  options: RenderOptions = {},
): string => {
  const isDraft = options.draft === true;
  const printout = buildPrintout({
    isDraft,
    letterhead: options.letterhead ?? prescription.letterheadSnapshot ?? EMPTY_LETTERHEAD,
    issuedOn: prescription.approvedAt ?? new Date(),
    number: prescription.number,
    verifyUrl: prescription.verificationCode ? verificationUrl(prescription.verificationCode) : null,
    showUrdu: prescription.printLanguage === 'en_ur',
    patient,
    vitals,
    sections: wireSections(prescription.sections),
  });
  return printPageHtml(printout, (!isDraft && prescription.number) || 'Prescription');
};

/**
 * Render and store the print file, returning its object key.
 *
 * With PDF_RENDERER_URL set, the HTML is posted to that service and the PDF it
 * returns is stored. Without one, the HTML itself is stored: a print file that
 * a browser can open is worth more than no print file, and the key's extension
 * tells the app which it got. Runs in process, after approval, and the app
 * polls for the key.
 */
export const renderPrescription = async (prescription: PrescriptionDoc, patient: PrintPatient): Promise<string> => {
  const html = prescriptionHtml(prescription, patient, await vitalsOf(prescription));

  if (config.pdf.rendererUrl) {
    try {
      const response = await fetch(config.pdf.rendererUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/html' },
        body: html,
      });
      if (!response.ok) {
        throw new Error(`renderer answered ${response.status}`);
      }
      const pdf = Buffer.from(await response.arrayBuffer());
      const key = prescriptionPdfKey(prescription.practiceId, prescription._id, prescription.version, 'pdf');
      await put(key, pdf, 'application/pdf');
      return key;
    } catch (error) {
      logger.error(`pdf renderer failed for prescription ${String(prescription._id)}: ${(error as Error).message}`);
    }
  }

  const key = prescriptionPdfKey(prescription.practiceId, prescription._id, prescription.version, 'html');
  await put(key, Buffer.from(html, 'utf8'), 'text/html; charset=utf-8');
  return key;
};

/**
 * Render a draft so the doctor can see what will print before signing it.
 *
 * Never written to the prescription's pdfKey: that file is the approved
 * document, and a preview of an unsigned draft must not be able to become it.
 * The key carries the version and the moment the draft last changed, so asking
 * twice for an unchanged draft reuses one object and an edited draft gets a
 * fresh URL rather than a stale page.
 */
export const renderPreview = async (
  prescription: PrescriptionDoc,
  patient: PrintPatient,
  letterhead: LetterheadSnapshot,
): Promise<string> => {
  const draft = prescription.status === 'draft';
  const html = prescriptionHtml(prescription, patient, await vitalsOf(prescription), {
    draft,
    // An approved prescription previews exactly as it was signed.
    ...(draft ? { letterhead } : {}),
  });
  const stamp = prescription.updatedAt.getTime();

  if (config.pdf.rendererUrl) {
    try {
      const response = await fetch(config.pdf.rendererUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/html' },
        body: html,
      });
      if (!response.ok) {
        throw new Error(`renderer answered ${response.status}`);
      }
      const pdf = Buffer.from(await response.arrayBuffer());
      const key = prescriptionPreviewKey(prescription.practiceId, prescription._id, prescription.version, stamp, 'pdf');
      await put(key, pdf, 'application/pdf');
      return key;
    } catch (error) {
      logger.error(`pdf renderer failed previewing prescription ${String(prescription._id)}: ${(error as Error).message}`);
    }
  }

  const key = prescriptionPreviewKey(prescription.practiceId, prescription._id, prescription.version, stamp, 'html');
  await put(key, Buffer.from(html, 'utf8'), 'text/html; charset=utf-8');
  return key;
};

export default { renderPrescription, renderPreview, prescriptionHtml };
