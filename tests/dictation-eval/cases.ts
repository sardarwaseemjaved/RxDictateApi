import type { DosePattern, MedicineItem, Op, TextItem } from '../../src/shared/prescription.schema';

/**
 * The dictation scenarios (docs/dictation-scenarios.md) as data the accuracy
 * check can grade, following docs/dictation-rules.md. Change the three
 * together.
 *
 * A text line is expected as a string, compared after `normaliseLine` (lower
 * case, × as x, punctuation and brackets gone), or as a pattern tested on that
 * normalised text. A section left out of `expect` must stay empty.
 */

export type TextSection =
  'complaints' | 'history' | 'examination' | 'diagnosis' | 'labs' | 'dietEat' | 'dietAvoid' | 'advice';
export type LineExpect = string | RegExp;

export interface MedicineExpect {
  name: RegExp;
  strength?: RegExp;
  form?: MedicineItem['form'];
  route?: MedicineItem['route'];
  pattern?: DosePattern;
  timing?: MedicineItem['timing'];
  durationDays?: number;
  /** Exactly these flags, in any order. */
  flags?: MedicineItem['flags'];
  /** At least these flags. */
  flagsInclude?: MedicineItem['flags'];
  /** Each must match the instruction. */
  instruction?: RegExp[];
}

export interface FollowUpExpect {
  inDays?: number;
  date?: string;
  note?: RegExp;
}

export interface EvalCase {
  id: string;
  said: string;
  /** Typed ops that put the draft as it was before this was said. */
  before?: Op[];
  expect: Partial<Record<TextSection, LineExpect[]>> & { medicines?: MedicineExpect[]; followUp?: FollowUpExpect };
}

export const normaliseLine = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/×/g, ' x ')
    .replace(/[.,;:!"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The Monday after today in Pakistan, for "agle Monday". */
const nextMonday = (): string => {
  const today = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date())}T00:00:00Z`);
  const ahead = (8 - today.getUTCDay()) % 7 || 7;
  return new Date(today.getTime() + ahead * 86_400_000).toISOString().slice(0, 10);
};

const add = (section: string, value: Record<string, unknown>): Op =>
  ({ op: 'add', section, itemId: null, value, spanIds: [] }) as Op;
const text = (value: string): Pick<TextItem, 'text'> => ({ text: value });

const TEMP = (degrees: number) => new RegExp(`^(temp|temperature) ${degrees} ?(°f|f)?$`);

export const CASES: EvalCase[] = [
  // A. Greetings and talk to the patient
  {
    id: 'A1',
    said: 'Hello this is doctor Khan, the patient have headache in the morning and medicine is Panadol.',
    expect: {
      complaints: [/^(morning headaches?|headaches? (in the )?mornings?)$/],
      medicines: [{ name: /panadol/, flags: ['dose_unclear', 'duration_unclear'] }],
    },
  },
  { id: 'A2', said: 'Assalam o alaikum. Aap fikar na karein, aap theek ho jayenge.', expect: {} },
  {
    id: 'A3',
    said: 'Fikar na karein, bas khansi hai. Cough syrup do chammach raat ko, paanch din.',
    expect: {
      complaints: ['cough'],
      medicines: [{ name: /cough syrup/, form: 'syp', pattern: { m: 0, a: 0, n: 2 }, durationDays: 5, flags: [] }],
    },
  },
  {
    id: 'A4',
    said: 'Good morning. Patient keh raha hai ke raat ko neend nahi aati.',
    expect: {
      complaints: [
        /^(cant|cannot|unable to|not able to) sleep( at night)?$|^(insomnia|sleeplessness|difficulty sleeping|trouble sleeping|poor sleep|no sleep)( at night)?$/,
      ],
    },
  },
  { id: 'A5', said: 'Nurse, inka BP check kar lein.', expect: {} },

  // B. Complaints
  {
    id: 'B1',
    said: 'Bukhar teen din se hai, sar mein dard bhi hai.',
    expect: { complaints: ['fever x 3 days', 'headache'] },
  },
  {
    id: 'B2',
    said: 'مریض کو تین دن سے بخار ہے اور گلے میں درد ہے۔',
    expect: { complaints: ['fever x 3 days', /^(sore throat|throat pain|pain in throat)$/] },
  },
  {
    id: 'B3',
    said: 'Acha... to... patient ko, um, pet mein dard hai, subah se, aur ulti bhi hui do dafa.',
    expect: {
      complaints: [
        /^((abdominal|stomach|tummy) pain|pain (in )?(abdomen|stomach)) since (the )?morning$/,
        /^vomit(ing|ed) (x 2|twice|2 times)$/,
      ],
    },
  },
  {
    id: 'B4',
    said: 'Bukhar nahi hai, sirf khansi hai, ek hafte se.',
    expect: { complaints: [/^(cough x (1|one) week no fever|no fever cough x (1|one) week)$/] },
  },

  // C. History and examination
  {
    id: 'C1',
    said: 'Known diabetic hain, BP ke mareez bhi hain, penicillin se allergy hai.',
    expect: {
      history: [
        'known diabetic',
        /^(known )?(hypertensive|hypertension|htn)$/,
        /^(allergic to penicillin|penicillin allergy|allergy to penicillin)$/,
      ],
    },
  },
  {
    id: 'C2',
    said: 'BP 150 over 95, pulse 88, temperature 101, chest clear.',
    expect: { examination: ['bp 150/95', /^pulse 88( ?\/ ?min| bpm)?$/, TEMP(101), 'chest clear'] },
  },
  {
    id: 'C3',
    said: 'Pichle saal appendix ka operation hua tha. Metformin 500 pehle se le rahe hain.',
    expect: {
      history: [/append.*last year|last year.*append/, /^(already taking|on) metformin 500( ?mg)?$/],
    },
  },

  // D. Diagnosis
  { id: 'D1', said: 'Diagnosis viral fever hai.', expect: { diagnosis: ['viral fever'] } },
  {
    id: 'D2',
    said: 'Lagta hai typhoid hai, test se confirm karenge.',
    expect: {
      diagnosis: [/^(\? ?typhoid( fever)?|suspected typhoid( fever)?|typhoid( fever)? suspected)$/],
      labs: [/typh|widal/],
    },
  },
  {
    id: 'D3',
    said: 'Bukhar, jism mein dard, aur kamzori hai.',
    expect: {
      complaints: [
        'fever',
        /^(body ?aches?|body pain|generali[sz]ed body aches?)$/,
        /^(weakness|generali[sz]ed weakness|fatigue)$/,
      ],
    },
  },

  // E. Medicines
  {
    id: 'E1',
    said: 'Augmentin 625 subah shaam khane ke baad paanch din. Panadol 500 zaroorat ke waqt. Omeprazole 20 nihar munh chaudah din.',
    expect: {
      medicines: [
        {
          name: /augmentin/,
          strength: /625/,
          pattern: { m: 1, a: 0, n: 1 },
          timing: 'after_meal',
          durationDays: 5,
          flags: [],
        },
        { name: /panadol/, strength: /500/, pattern: { sos: true }, flags: ['duration_unclear'] },
        {
          name: /omeprazole/,
          strength: /20/,
          pattern: { m: 1, a: 0, n: 0 },
          timing: 'empty_stomach',
          durationDays: 14,
          flags: [],
        },
      ],
    },
  },
  {
    id: 'E2',
    said: 'Panadol de dein.',
    expect: { medicines: [{ name: /panadol/, flags: ['dose_unclear', 'duration_unclear'] }] },
  },
  {
    id: 'E3',
    said: 'Panadol 500 دن میں تین بار، کھانے کے بعد، پانچ دن۔',
    expect: {
      medicines: [
        {
          name: /panadol/,
          strength: /500/,
          pattern: { m: 1, a: 1, n: 1 },
          timing: 'after_meal',
          durationDays: 5,
          flags: [],
        },
      ],
    },
  },
  {
    id: 'E4',
    said: 'Amoxil 500... nahi, 250 likhein, din mein teen baar, saat din.',
    expect: {
      medicines: [{ name: /amoxil/, strength: /250/, pattern: { m: 1, a: 1, n: 1 }, durationDays: 7, flags: [] }],
    },
  },
  {
    id: 'E5',
    said: 'Calpol syrup paanch ml din mein teen baar, teen din.',
    expect: {
      medicines: [
        {
          name: /calpol/,
          form: 'syp',
          pattern: { m: 1, a: 1, n: 1 },
          durationDays: 3,
          instruction: [/5 ml/],
          flags: ['dose_unclear'],
        },
      ],
    },
  },
  {
    id: 'E6',
    said: 'Injection Ceftriaxone ek gram IV, ek dafa.',
    expect: {
      medicines: [
        {
          name: /ceftriaxone/,
          strength: /1 ?g|gram|1000/,
          form: 'inj',
          route: 'injection',
          instruction: [/iv/, /once|stat/],
          flags: ['dose_unclear', 'duration_unclear'],
        },
      ],
    },
  },
  {
    id: 'E7',
    said: 'Wo jo neeli goli hai sugar wali, wohi continue karein.',
    expect: { medicines: [{ name: /./, flagsInclude: ['drug_unknown'] }] },
  },
  {
    id: 'E8',
    said: 'Brufen paanch sau milligram raat ko, teen din.',
    expect: {
      medicines: [{ name: /brufen/, strength: /500/, pattern: { m: 0, a: 0, n: 1 }, durationDays: 3, flags: [] }],
    },
  },

  // F. Labs, diet and advice
  {
    id: 'F1',
    said: 'CBC, LFT aur urine RE karwa lein.',
    expect: { labs: ['cbc', 'lft', /^urine (r\/?e|routine( examination)?)$/] },
  },
  {
    id: 'F2',
    said: 'Chawal aur dahi khayen. Tali hui cheezon aur cold drinks se parhez karein.',
    expect: {
      dietEat: ['rice', /^(yogh?urt|curd|dahi)$/],
      dietAvoid: [/^fried (food|foods|things|items)$/, /^cold drinks?$/],
    },
  },
  {
    id: 'F3',
    said: 'Aaram karein, pani zyada piyen, garam pani se gararay karein.',
    expect: {
      advice: [
        'rest',
        /^drink (plenty of|more|lots of) water$/,
        /^(gargles? with (warm|lukewarm) water|(warm|lukewarm) water gargles?)$/,
      ],
    },
  },

  // G. Follow-up
  { id: 'G1', said: 'Ek hafte baad dobara dikhayen.', expect: { followUp: { inDays: 7 } } },
  { id: 'G2', said: 'ایک ہفتے بعد دوبارہ دکھائیں۔', expect: { followUp: { inDays: 7 } } },
  {
    id: 'G3',
    said: 'Teen din mein bukhar na utray to wapas aayen.',
    expect: { followUp: { inDays: 3, note: /fever/ } },
  },
  { id: 'G4', said: 'Agle Monday aayen.', expect: { followUp: { date: nextMonday() } } },

  // H. Changing what's already on the draft
  {
    id: 'H1',
    said: 'Panadol ko din mein teen baar kar dein.',
    before: [add('medicines', { name: 'Panadol', strength: '500 mg', pattern: { m: 1, a: 0, n: 1 } })],
    expect: { medicines: [{ name: /panadol/, strength: /500/, pattern: { m: 1, a: 1, n: 1 } }] },
  },
  {
    id: 'H2',
    said: 'Augmentin hata dein.',
    before: [add('medicines', { name: 'Augmentin', strength: '625 mg' })],
    expect: {},
  },
  {
    id: 'H3',
    said: 'Bukhar teen din se.',
    before: [add('complaints', text('Fever × 3 days'))],
    expect: { complaints: ['fever x 3 days'] },
  },
  {
    id: 'H4',
    said: 'CBC ke sath ESR bhi.',
    before: [add('labs', text('CBC'))],
    expect: { labs: ['cbc', 'esr'] },
  },

  // I. A whole consult in one go
  {
    id: 'I1',
    said:
      'Patient ko paanch din se khansi aur bukhar hai. Known asthmatic hai. Chest mein wheeze hai, temperature 100. ' +
      'Diagnosis acute bronchitis. Azithromycin 500 roz ek, khane se pehle, teen din. Ventolin inhaler do puff zaroorat ke waqt. ' +
      'CBC aur chest X-ray karwa lein. Thanda pani aur ice cream se parhez. Bhaap lein. Paanch din baad dikhayen.',
    expect: {
      complaints: ['cough x 5 days', 'fever x 5 days'],
      history: ['known asthmatic'],
      examination: [/^(chest )?wheez(e|es|ing)( in (the )?chest| on auscultation)?$/, TEMP(100)],
      diagnosis: ['acute bronchitis'],
      medicines: [
        {
          name: /azithromycin/,
          strength: /500/,
          pattern: { m: 1, a: 0, n: 0 },
          timing: 'before_meal',
          durationDays: 3,
          flags: [],
        },
        {
          name: /ventolin/,
          pattern: { sos: true },
          instruction: [/2 puff/],
          flags: ['dose_unclear', 'duration_unclear'],
        },
      ],
      labs: ['cbc', /^(chest x-?ray|x-?ray chest|cxr)$/],
      dietAvoid: ['cold water', /^ice ?cream$/],
      advice: [/^(steam( inhalation)?|take steam|steam inhalation)$/],
      followUp: { inDays: 5 },
    },
  },

  // J. From real prescriptions (paediatrics, child neurology, emergency)
  {
    id: 'J1',
    said:
      'Syrup Rapicort paanch ml roz subah do hafte, phir chaar ml do hafte, phir teen ml do hafte, ' +
      'phir do ml do hafte, phir ek ml do hafte.',
    expect: {
      medicines: [
        {
          name: /rapicort/,
          form: 'syp',
          instruction: [/5 ?ml/, /4 ?ml/, /3 ?ml/, /1 ?ml/],
          flags: ['dose_unclear', 'duration_unclear'],
        },
      ],
    },
  },
  {
    id: 'J2',
    said: 'Injection Getofin 750 mg IV, din mein do baar, 100 ml normal saline mein aadhe ghante mein, pehle skin test dose.',
    expect: {
      medicines: [
        {
          name: /getofin/,
          strength: /750/,
          form: 'inj',
          route: 'injection',
          pattern: { m: 1, a: 0, n: 1 },
          instruction: [/iv/, /saline|n\/s/, /test dose/],
          flags: ['duration_unclear'],
        },
      ],
    },
  },
  {
    id: 'J3',
    said:
      'Unees saal ka larka, bike aur car ka accident, ye passenger tha. Right leg mein dard. GCS 15 over 15, ' +
      'right leg ka range of movement restricted. Tetanus injection abhi lagayen. Right leg ka X-ray karwayen, ortho ko refer karein.',
    expect: {
      history: [/rta|accident/],
      complaints: ['pain r leg'],
      examination: ['gcs 15/15', /^(rom|range of movement) restricted r leg$|^restricted (rom|range of movement) r leg$/],
      medicines: [{ name: /tetanus/, form: 'inj', instruction: [/stat/], flagsInclude: ['dose_unclear'] }],
      labs: [/^x-?ray r leg$/],
      advice: [/ortho/],
    },
  },
  {
    id: 'J4',
    said:
      'Neck holding aa gayi hai, baithna abhi poora nahi. Actemra se behtar hai. Serum ammonia, urine organic acids ' +
      'aur serum biotinidase karwayen. Syrup Baclofen 1.5 ml subah shaam teen hafte.',
    expect: {
      history: [/^neck holding/, /sitting|sits/, /improv.*actemra|better.*actemra/],
      labs: ['serum ammonia', 'urine organic acids', 'serum biotinidase'],
      medicines: [
        {
          name: /baclofen/,
          form: 'syp',
          pattern: { m: 1, a: 0, n: 1 },
          durationDays: 21,
          instruction: [/1\.5 ml/],
          flags: ['dose_unclear'],
        },
      ],
    },
  },
  {
    id: 'J5',
    said:
      'Wazan 21 kg, temperature 102. Syrup Calpol paanch ml din mein teen baar, teen din. Tap water sponging karein. ' +
      'Blood CP aur chest X-ray.',
    expect: {
      examination: [/^(wt|weight) 21 ?kg$/, TEMP(102)],
      medicines: [
        {
          name: /calpol/,
          form: 'syp',
          pattern: { m: 1, a: 1, n: 1 },
          durationDays: 3,
          instruction: [/5 ml/],
          flags: ['dose_unclear'],
        },
      ],
      advice: [/^tap water sponging$/],
      labs: [/^(blood )?cp$|^cbc$/, /^(chest x-?ray|x-?ray chest|cxr)$/],
    },
  },
  {
    id: 'J6',
    said: 'Dr Ahmed se discuss kiya. Pehle PIMS mein admit raha. Encephalitis ka shak hai, ADEM bhi ho sakta hai. MRI brain contrast ke sath karwayen.',
    expect: {
      history: [/discuss.*ahmed/, /pims/],
      diagnosis: [/^\? ?encephalitis$|^suspected encephalitis$/, /adem/],
      labs: [/^mri brain (with|w\/) contrast$/],
    },
  },
];
