import type { DosePattern, MedicineItem } from '../shared/prescription.schema';

/**
 * Dose and duration words, turned into numbers by a fixed list.
 *
 * The extractor copies what the doctor said about how often and how long
 * ("do goli subah shaam khane ke baad", "teen din") and this file decides what
 * it means. A model that guesses "subah shaam" is 1 + 1 + 0 has written a
 * wrong prescription; a list either knows the words or says it does not, and
 * the line is flagged for the doctor. See docs/dictation-rules.md, section 4.
 */

type Timing = MedicineItem['timing'];
type Slot = 'm' | 'a' | 'n';

export interface DoseReading {
  pattern?: DosePattern;
  timing?: Timing;
  /** What was said that the line cannot hold yet ("5 ml", "Stat"), printed as the instruction. */
  instruction?: string;
  /** False when the doctor has to look: words not on the list, or a dose the line cannot hold. */
  isClear: boolean;
}

export interface DurationReading {
  days?: number;
  isClear: boolean;
}

/** Urdu script and Roman Urdu spellings, brought to one spelling before matching. */
const SPELLINGS: Record<string, string> = {
  صبح: 'subah',
  subha: 'subah',
  subh: 'subah',
  suba: 'subah',
  شام: 'shaam',
  sham: 'shaam',
  رات: 'raat',
  rat: 'raat',
  دوپہر: 'dopahar',
  dopehar: 'dopahar',
  dupehar: 'dopahar',
  dophar: 'dopahar',
  دن: 'din',
  dino: 'din',
  دنوں: 'din',
  میں: 'mein',
  main: 'mein',
  me: 'mein',
  mai: 'mein',
  بار: 'baar',
  bar: 'baar',
  دفعہ: 'baar',
  dafa: 'baar',
  dafah: 'baar',
  martaba: 'baar',
  مرتبہ: 'baar',
  وقت: 'waqt',
  wakt: 'waqt',
  کھانے: 'khane',
  khana: 'khane',
  khaane: 'khane',
  کے: 'ke',
  کی: 'ke',
  بعد: 'baad',
  bad: 'baad',
  سے: 'se',
  پہلے: 'pehle',
  pahle: 'pehle',
  pehlay: 'pehle',
  pahlay: 'pehle',
  ساتھ: 'sath',
  saath: 'sath',
  نہار: 'nihar',
  nehar: 'nihar',
  nahar: 'nihar',
  منہ: 'munh',
  mun: 'munh',
  muh: 'munh',
  moonh: 'munh',
  ضرورت: 'zaroorat',
  zarurat: 'zaroorat',
  zarorat: 'zaroorat',
  روز: 'roz',
  روزانہ: 'rozana',
  گولی: 'goli',
  گولیاں: 'goli',
  golian: 'goli',
  goliyan: 'goli',
  tablets: 'tablet',
  tabs: 'tablet',
  tab: 'tablet',
  capsules: 'capsule',
  caps: 'capsule',
  cap: 'capsule',
  کیپسول: 'capsule',
  چمچ: 'chamach',
  چمچہ: 'chamach',
  chammach: 'chamach',
  chamcha: 'chamach',
  chamche: 'chamach',
  spoons: 'spoon',
  teaspoon: 'spoon',
  teaspoons: 'spoon',
  tsp: 'spoon',
  قطرے: 'drop',
  قطرہ: 'drop',
  qatre: 'drop',
  qatray: 'drop',
  qatra: 'drop',
  drops: 'drop',
  mls: 'ml',
  millilitre: 'ml',
  milliliter: 'ml',
  milligram: 'mg',
  milligrams: 'mg',
  puffs: 'puff',
  آدھی: 'aadhi',
  aadha: 'aadhi',
  adhi: 'aadhi',
  half: 'aadhi',
  ہفتہ: 'hafta',
  ہفتے: 'hafta',
  hafte: 'hafta',
  haftay: 'hafta',
  haftey: 'hafta',
  weeks: 'week',
  مہینہ: 'mahina',
  مہینے: 'mahina',
  mahine: 'mahina',
  mahiney: 'mahina',
  months: 'month',
  days: 'day',
  ghantay: 'ghante',
  ghantey: 'ghante',
  گھنٹے: 'ghante',
  hours: 'hour',
  ایک: 'ek',
  دو: 'do',
  تین: 'teen',
  چار: 'char',
  chaar: 'char',
  پانچ: 'paanch',
  panch: 'paanch',
  چھ: 'chhe',
  chay: 'chhe',
  chhay: 'chhe',
  che: 'chhe',
  سات: 'saat',
  آٹھ: 'aath',
  نو: 'nau',
  دس: 'das',
  چودہ: 'chaudah',
  chauda: 'chaudah',
  پندرہ: 'pandrah',
  pandra: 'pandrah',
};

/** Numbers as said, up to a month: Roman Urdu, English and digits. */
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  four: 4,
  paanch: 5,
  five: 5,
  chhe: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
  gyarah: 11,
  eleven: 11,
  barah: 12,
  twelve: 12,
  terah: 13,
  chaudah: 14,
  fourteen: 14,
  pandrah: 15,
  fifteen: 15,
  bees: 20,
  twenty: 20,
  ikkees: 21,
  tees: 30,
  thirty: 30,
};

const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Lower case, Urdu digits as 0-9, punctuation gone, one spelling per word, padded for whole-phrase matching. */
const normalise = (said: string): string => {
  const plain = said
    .toLowerCase()
    .replace(/[۰-۹]/g, (digit) => String(URDU_DIGITS.indexOf(digit)))
    .replace(/½/g, ' aadhi ')
    .replace(/(\d)\s*(ml|mg|cc)\b/g, '$1 $2')
    // A full stop goes, but not the point in "2.5 ml".
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/[,;:!?()،۔؟"'×]/g, ' ');
  const words = plain.split(/\s+/).filter(Boolean);
  return ` ${words.map((word) => SPELLINGS[word] ?? word).join(' ')} `;
};

const numberOf = (word: string): number | undefined => (/^\d+(\.\d+)?$/.test(word) ? Number(word) : NUMBERS[word]);

/** Phrases, longest first, so "subah shaam" is read before "subah". */
const byLength = <T>(table: [string, T][]): [string, T][] => [...table].sort((a, b) => b[0].length - a[0].length);

const AS_NEEDED = byLength<true>(
  [
    'zaroorat ke waqt',
    'zaroorat par',
    'zaroorat pe',
    'jab zaroorat ho',
    'zaroorat',
    'sos',
    'prn',
    'when needed',
    'as needed',
    'if needed',
    'when required',
    'as required',
  ].map((phrase) => [phrase, true]),
);

/** What the line can't hold yet: kept as words for the doctor, never rounded into a dose. */
const CANT_HOLD = byLength<string>([
  ['din mein char baar', '4 times a day'],
  ['char baar', '4 times a day'],
  ['four times a day', '4 times a day'],
  ['qid', '4 times a day'],
  ['every 6 hour', '4 times a day'],
  ['har 6 ghante', '4 times a day'],
  ['har chhe ghante', '4 times a day'],
  ['hafta mein ek baar', 'Once a week'],
  ['once a week', 'Once a week'],
  ['weekly', 'Once a week'],
  ['ek din chhor ke', 'Alternate days'],
  ['alternate day', 'Alternate days'],
  ['every other day', 'Alternate days'],
  ['stat', 'Stat'],
  ['abhi', 'Stat'],
  ['foran', 'Stat'],
  ['immediately', 'Stat'],
  ['once only', 'Once only'],
  ['single dose', 'Once only'],
  ['ek hi baar', 'Once only'],
]);

const EVERY_DAY = byLength<Slot[]>([
  ['din mein ek baar', ['m']],
  ['once a day', ['m']],
  ['once daily', ['m']],
  ['roz ek', ['m']],
  ['rozana ek', ['m']],
  ['ek waqt', ['m']],
  ['od', ['m']],
  ['daily', ['m']],
  ['rozana', ['m']],
  ['roz', ['m']],
  ['din mein do baar', ['m', 'n']],
  ['do baar', ['m', 'n']],
  ['do waqt', ['m', 'n']],
  ['twice a day', ['m', 'n']],
  ['twice daily', ['m', 'n']],
  ['two times a day', ['m', 'n']],
  ['every 12 hour', ['m', 'n']],
  ['har 12 ghante', ['m', 'n']],
  ['har barah ghante', ['m', 'n']],
  ['bd', ['m', 'n']],
  ['bid', ['m', 'n']],
  ['din mein teen baar', ['m', 'a', 'n']],
  ['teen baar', ['m', 'a', 'n']],
  ['teen waqt', ['m', 'a', 'n']],
  ['three times a day', ['m', 'a', 'n']],
  ['three times daily', ['m', 'a', 'n']],
  ['thrice a day', ['m', 'a', 'n']],
  ['every 8 hour', ['m', 'a', 'n']],
  ['har 8 ghante', ['m', 'a', 'n']],
  ['har aath ghante', ['m', 'a', 'n']],
  ['tds', ['m', 'a', 'n']],
  ['tid', ['m', 'a', 'n']],
]);

const TIMES_OF_DAY = byLength<Slot>([
  ['subah', 'm'],
  ['morning', 'm'],
  ['nashte', 'm'],
  ['breakfast', 'm'],
  ['dopahar', 'a'],
  ['afternoon', 'a'],
  ['noon', 'a'],
  ['lunch', 'a'],
  ['shaam', 'n'],
  ['evening', 'n'],
  ['raat', 'n'],
  ['night', 'n'],
  ['sote waqt', 'n'],
  ['bedtime', 'n'],
  ['hs', 'n'],
]);

const WITH_FOOD = byLength<Timing>([
  ['khane ke baad', 'after_meal'],
  ['khane baad', 'after_meal'],
  ['after meal', 'after_meal'],
  ['after food', 'after_meal'],
  ['after eating', 'after_meal'],
  ['khane se pehle', 'before_meal'],
  ['khane pehle', 'before_meal'],
  ['before meal', 'before_meal'],
  ['before food', 'before_meal'],
  ['before eating', 'before_meal'],
  ['khane ke sath', 'with_meal'],
  ['with meal', 'with_meal'],
  ['with food', 'with_meal'],
  ['nihar munh', 'empty_stomach'],
  ['empty stomach', 'empty_stomach'],
]);

const UNIT_WORDS = new Set(['goli', 'tablet', 'capsule', 'chamach', 'spoon', 'drop', 'sachet']);

/**
 * Reads phrases out of the words, each once: a phrase found is blanked out, so
 * a shorter one ("subah") can't read it again after a longer one ("subah
 * shaam") has.
 */
const reader = (said: string) => {
  let remaining = normalise(said);
  return {
    take: <T>(table: [string, T][]): T[] => {
      const found: T[] = [];
      table.forEach(([phrase, value]) => {
        const padded = ` ${phrase} `;
        while (remaining.includes(padded)) {
          found.push(value);
          remaining = remaining.replace(padded, ' | ');
        }
      });
      return found;
    },
    left: (): string => remaining,
  };
};

/** "5 ml", "64 mg", "2 puff", "aadhi goli": an amount per dose the line has no field for. */
const amountsOf = (words: string): string[] => {
  const amounts: string[] = [];
  const list = words.trim().split(' ');
  list.forEach((word, index) => {
    const next = list[index + 1];
    if (next && ['ml', 'mg', 'cc', 'puff', 'unit', 'units'].includes(next)) {
      const value = word === 'aadhi' ? 0.5 : numberOf(word);
      if (value !== undefined) amounts.push(`${value === 0.5 ? '½' : value} ${next === 'cc' ? 'ml' : next}`);
    }
    if (word === 'aadhi' && next && UNIT_WORDS.has(next)) amounts.push('½ tab');
  });
  return amounts;
};

/** "do goli", "2 tablets": how many in each dose, when said before a unit. */
const countOf = (words: string): number | undefined => {
  const list = words.trim().split(' ');
  for (let index = 0; index < list.length - 1; index += 1) {
    const value = numberOf(list[index]);
    if (value !== undefined && Number.isInteger(value) && value >= 1 && value <= 12 && UNIT_WORDS.has(list[index + 1])) {
      return value;
    }
  }
  return undefined;
};

/**
 * Read a dose as said.
 *
 * Times of day win over "how often" when both were said ("roz ek raat ko" is
 * night, not morning and night). A dose the line can't hold (5 ml, ½ tab,
 * stat, four times a day) keeps what it can, puts the rest in words, and is
 * never clear.
 */
export const readDose = (said: string | null | undefined): DoseReading => {
  if (!said || said.trim() === '') return { isClear: false };

  const words = reader(said);
  const all = normalise(said);
  const explicit = /\b(\d{1,2})\s*[+-]\s*(\d{1,2})\s*[+-]\s*(\d{1,2})\b/.exec(said);
  const amounts = amountsOf(all);
  const count = countOf(all) ?? 1;

  const timings = words.take(WITH_FOOD);
  const timing = timings[0];
  const asNeeded = words.take(AS_NEEDED).length > 0;
  const cantHold = [...new Set([...amounts, ...words.take(CANT_HOLD)])];
  const everyDay = words.take(EVERY_DAY);
  const slots = new Set<Slot>(words.take(TIMES_OF_DAY));
  if (slots.size === 0) everyDay.flat().forEach((slot) => slots.add(slot));
  if (slots.size === 0 && timing === 'empty_stomach') slots.add('m');

  // A bare "ek baar" or "once", left after "din mein ek baar" and the like were read, is a single dose.
  if (slots.size === 0 && !asNeeded && /\s(ek baar|once)\s/.test(words.left())) cantHold.push('Once only');

  const instruction = cantHold.length > 0 ? cantHold.join(', ') : undefined;
  const reading: DoseReading = { isClear: false, ...(timing ? { timing } : {}), ...(instruction ? { instruction } : {}) };

  if (explicit) {
    const [m, a, n] = explicit.slice(1).map(Number);
    if (m + a + n > 0 && m <= 12 && a <= 12 && n <= 12) {
      return { ...reading, pattern: { m, a, n }, isClear: !instruction };
    }
  }
  if (asNeeded) return { ...reading, pattern: { sos: true }, isClear: !instruction };
  if (slots.size === 0) return reading;

  const dose = (slot: Slot): number => (slots.has(slot) ? count : 0);
  return { ...reading, pattern: { m: dose('m'), a: dose('a'), n: dose('n') }, isClear: !instruction && timings.length <= 1 };
};

const DAYS_IN: Record<string, number> = { din: 1, day: 1, hafta: 7, week: 7, mahina: 30, month: 30 };

/**
 * Read a duration as said: a number and a unit, once. Anything else ("lambe
 * arse tak", "continue", two durations in one) is for the doctor to settle.
 */
export const readDuration = (said: string | null | undefined): DurationReading => {
  if (!said || said.trim() === '') return { isClear: false };

  const list = normalise(said).trim().split(' ');
  const found: number[] = [];
  list.forEach((word, index) => {
    const perUnit = DAYS_IN[word];
    if (perUnit === undefined) return;
    const value = index > 0 ? numberOf(list[index - 1]) : undefined;
    found.push((value ?? 1) * perUnit);
  });

  if (found.length !== 1 || found[0] < 1 || found[0] > 3650) return { isClear: false };
  return { days: found[0], isClear: true };
};

export default { readDose, readDuration };
