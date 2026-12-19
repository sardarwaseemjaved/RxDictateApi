import type { Timing } from '../shared/common';
import { medicineInstruction } from '../shared/dose';
import type { LetterheadSnapshot, MedicineItem, PrescriptionSections } from '../shared/prescription.schema';
import { VITAL_RANGES } from '../shared/vitals.schema';
import type { IPatient, IVital } from '../models';
import { addDays, karachiDay } from '../utils/time';

/**
 * A prescription worded as its printed page: the web app's `buildPrintout`
 * (clinic-web/src/features/prescription/printout.ts), line for line, so the
 * page this server prints says exactly what the web app's page says. Change
 * one and change the other.
 */

/** Words on the printed page, as the web app's `printCopy` has them. */
export const PRINT_COPY = {
  pmdc: (no: string) => `PMDC Reg. No. ${no}`,
  appointments: (phone: string) => `Appointments: ${phone}`,
  patient: 'Patient',
  ageSex: 'Age / Sex',
  mrNo: 'MR No.',
  date: 'Date',
  ageSexValue: (age: number | null, sex: string) => (age === null ? sex : `${age} Y / ${sex}`),
  sex: { male: 'Male', female: 'Female', other: 'Other' } satisfies Record<IPatient['sex'], string>,
  allergy: (list: string) => `Allergy: ${list}`,
  sections: {
    vitals: 'Vitals',
    diagnosis: 'Diagnosis',
    complaints: 'Complaints',
    investigations: 'Tests advised',
    followUp: 'Follow-up',
    avoid: 'Avoid',
    eatMore: 'Eat more',
    advice: 'Advice',
  },
  rx: 'Rx',
  formAbbrev: {
    tab: 'Tab.',
    cap: 'Cap.',
    syp: 'Syp.',
    inj: 'Inj.',
    drops: 'Drops',
    cream: 'Cream',
    ointment: 'Oint.',
    sachet: 'Sachet',
    spray: 'Spray',
    other: '',
  } satisfies Record<MedicineItem['form'], string>,
  sos: 'SOS',
  days: (days: number) => (days === 1 ? '1 day' : `${days} days`),
  rxId: (number: string) => `Rx ID: ${number}`,
  qrLabel: 'QR code to check this prescription',
  approvedElectronically: 'Approved electronically by the doctor',
  notYetValid: 'Not valid until the doctor approves it',
  pageOf: (status: string, page: number, count: number) => `${status} · Page ${page} of ${count}`,
  draftMark: 'Draft',
  vital: { bp: 'BP', pulse: 'Pulse', temp: 'Temp', weight: 'Weight', spo2: 'SpO₂' },
} as const;

export interface Printout {
  isDraft: boolean;
  /** The Urdu line under each medicine. */
  showUrdu: boolean;
  doctor: { name: string; qualifications: string; speciality: string; pmdc: string };
  clinic: { name: string; address: string; schedule: string; phone: string };
  patient: { name: string; ageSex: string; mrNo: string; date: string };
  /** "BP 150/95 mmHg", one a line. */
  vitals: string[];
  allergy: string | null;
  diagnosis: string[];
  complaints: string[];
  investigations: string[];
  followUp: { date: string; note: string } | null;
  medicines: { title: string; en: string; ur: string; dose: string; duration: string }[];
  avoid: string[];
  eatMore: string[];
  advice: string[];
  rxNumber: string | null;
  /** What the QR holds. Null on a draft, which must not look checkable. */
  verifyUrl: string | null;
  signature: string;
  signedBy: string;
}

/** What the page shows of the patient. */
export type PrintPatient = Pick<IPatient, 'name' | 'sex' | 'mrNo' | 'allergies'> & { age: number | null };

export type PrintVitals = Pick<IVital, 'bp' | 'pulse' | 'tempF' | 'weightKg' | 'spo2'>;

export interface PrintSource {
  isDraft: boolean;
  letterhead: LetterheadSnapshot;
  issuedOn: Date;
  number: string | null;
  verifyUrl: string | null;
  showUrdu: boolean;
  patient: PrintPatient;
  vitals: PrintVitals | null;
  sections: PrescriptionSections;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const DAY_LABELS: Record<Timing['day'], string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

/** "26 Sep 2026" from `YYYY-MM-DD`. */
const printDate = (day: string): string => {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
};

/** "Sat, 10 Oct 2026" from `YYYY-MM-DD`. */
const weekdayDate = (day: string): string => {
  const [year, month, date] = day.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]}, ${printDate(day)}`;
};

/** "17:00" -> "5:00 pm". */
const timeLabel = (time: string): string => {
  const [hour, minutes] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minutes).padStart(2, '0')} ${hour >= 12 ? 'pm' : 'am'}`;
};

/** Three or more days in a row become "Mon–Sat"; anything else is listed. */
const dayList = (days: readonly Timing['day'][]): string => {
  const picked = DAYS.filter((day) => days.includes(day));
  if (picked.length === 0) return '';
  const inARow = picked.every((day, index) => index === 0 || DAYS.indexOf(day) === DAYS.indexOf(picked[index - 1]) + 1);
  if (inARow && picked.length > 2) return `${DAY_LABELS[picked[0]]}–${DAY_LABELS[picked[picked.length - 1]]}`;
  return picked.map((day) => DAY_LABELS[day]).join(', ');
};

/** "Mon–Sat · 5:00 pm – 9:00 pm" from the location's opening hours. */
const schedule = (timings: Timing[]): string => {
  const open = timings.filter((timing) => !timing.closed);
  if (open.length === 0) return '';
  return `${dayList(open.map((timing) => timing.day))} · ${timeLabel(open[0].from)} – ${timeLabel(open[0].to)}`;
};

/** "+923001234567" -> "+92 300 1234567". */
const displayPhone = (phone: string): string => {
  const match = /^\+92(\d{3})(\d{7})$/.exec(phone);
  return match ? `+92 ${match[1]} ${match[2]}` : phone;
};

/** Adds "Dr." unless the name already has it. */
const doctorTitle = (fullName: string): string => {
  const name = fullName.trim();
  return !name || /^Dr\.?\s/i.test(name) ? name : `Dr. ${name}`;
};

/** "Dr. Ayesha Siddiqui" -> "A. Siddiqui", the typed signature. */
const signatureName = (fullName: string): string => {
  const parts = fullName
    .replace(/^Dr\.?\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0][0]}. ${parts[parts.length - 1]}`;
};

const vitalsLines = (vitals: PrintVitals | null): string[] => {
  if (!vitals) return [];
  const label = PRINT_COPY.vital;
  return [
    vitals.bp ? `${label.bp} ${vitals.bp} ${VITAL_RANGES.systolic.unit}` : null,
    vitals.pulse !== null ? `${label.pulse} ${vitals.pulse}${VITAL_RANGES.pulse.unit}` : null,
    vitals.tempF !== null ? `${label.temp} ${vitals.tempF}${VITAL_RANGES.tempF.unit}` : null,
    vitals.weightKg !== null ? `${label.weight} ${vitals.weightKg} kg` : null,
    vitals.spo2 !== null ? `${label.spo2} ${vitals.spo2}${VITAL_RANGES.spo2.unit}` : null,
  ].filter((line): line is string => line !== null);
};

/** "1+0+1", or "SOS". */
const compactDose = (pattern: MedicineItem['pattern']): string =>
  'sos' in pattern ? PRINT_COPY.sos : `${pattern.m}+${pattern.a}+${pattern.n}`;

export const buildPrintout = (source: PrintSource): Printout => {
  const { letterhead, sections, patient } = source;
  const { followUp } = sections;
  const dueInDays = followUp.inDays !== null ? karachiDay(addDays(source.issuedOn, followUp.inDays)) : null;
  const due = followUp.date ?? dueInDays;
  const doctorName = doctorTitle(letterhead.doctorName);
  const phone = displayPhone(letterhead.phone);

  return {
    isDraft: source.isDraft,
    showUrdu: source.showUrdu,
    doctor: {
      name: doctorName,
      qualifications: letterhead.qualifications.join(', '),
      speciality: letterhead.speciality,
      pmdc: letterhead.pmdcNo ? PRINT_COPY.pmdc(letterhead.pmdcNo) : '',
    },
    clinic: {
      name: letterhead.locationName,
      address: letterhead.address,
      schedule: schedule(letterhead.timings),
      phone: phone ? PRINT_COPY.appointments(phone) : '',
    },
    patient: {
      name: patient.name,
      ageSex: PRINT_COPY.ageSexValue(patient.age, PRINT_COPY.sex[patient.sex]),
      mrNo: patient.mrNo,
      date: printDate(karachiDay(source.issuedOn)),
    },
    vitals: vitalsLines(source.vitals),
    allergy: patient.allergies.length > 0 ? PRINT_COPY.allergy(patient.allergies.join(', ')) : null,
    diagnosis: sections.diagnosis.map((item) => item.text),
    complaints: sections.complaints.map((item) => item.text),
    investigations: sections.labs.map((item) => item.text),
    followUp: due ? { date: weekdayDate(due), note: followUp.note } : null,
    medicines: sections.medicines.map((medicine) => ({
      title: [PRINT_COPY.formAbbrev[medicine.form], medicine.name, medicine.strength].filter(Boolean).join(' '),
      en: medicineInstruction(medicine, 'en'),
      ur: medicineInstruction(medicine, 'ur'),
      dose: compactDose(medicine.pattern),
      duration: medicine.durationDays > 0 ? PRINT_COPY.days(medicine.durationDays) : '',
    })),
    avoid: sections.dietAvoid.map((item) => item.text),
    eatMore: sections.dietEat.map((item) => item.text),
    advice: sections.advice.map((item) => item.text),
    rxNumber: source.isDraft ? null : source.number,
    verifyUrl: source.isDraft ? null : source.verifyUrl,
    signature: signatureName(letterhead.doctorName),
    signedBy: doctorName,
  };
};
