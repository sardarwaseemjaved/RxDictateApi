# Dictation rules

How what a doctor says becomes lines on the prescription. Based on six real
Pakistani prescriptions (paediatrics, paediatric neurology, an emergency
department; names and numbers left out), one de-identified sample from the
BHCP-DOC dataset, and the 35 test dictations in `dictation-scenarios.md`.

Agreed 2026-12-21. Step 1 (sections 1–7 except what's marked "step 2") is built:
the prompt is `src/services/dictationPrompt.ts`, dose words are `src/services/doseWords.ts`,
the line tidy-up is `src/services/dictationStyle.ts`, and `yarn dictation:eval` checks it.
Change this file and those together.

## 1. Ground rules

1. **Only what was said.** Never invent a drug, dose, duration, test or
   diagnosis.
2. **Nothing said is lost.** Every piece of the dictation goes in exactly one
   section, or in _none_ (section 6). The server checks this.
3. **Unsure means flagged, never guessed.** A flagged line is checked by the
   doctor; a guessed one is not.
4. **A prescription without a diagnosis is normal.** Most real ones have none
   (one Peshawar study: 79% of GP prescriptions).

## 2. How a line is written

Doctors write short notes, never sentences.

| Rule                                              | Written                                         | Not                                        |
| ------------------------------------------------- | ----------------------------------------------- | ------------------------------------------ |
| A short note, no sentence, no full stop           | Headache, mornings                              | the patient has a headache in the morning. |
| One finding per line                              | Fever × 3 days / Sore throat                    | Fever for three days and sore throat       |
| How long, with ×                                  | Cough × 1 week                                  | Cough for one week                         |
| Since when                                        | Abdominal pain since morning                    |                                            |
| Numbers as figures                                | BP 150/95 · Temp 101°F · Pulse 88/min           | BP one fifty over ninety five              |
| Unsure diagnosis, only when the doctor says so    | ? Typhoid · D/D ADEM                            | It seems to be typhoid                     |
| Right and left as (R) and (L)                     | Pain (R) leg · X-ray (R) knee                   | Pain in the right leg                      |
| No section word in the line                       | Viral fever (in Diagnosis)                      | Diagnosis viral fever                      |
| Clinical lines in English, even when said in Urdu | Can't sleep at night                            | Raat ko neend nahi aati                    |
| Common medical short forms are kept               | CBC · LFT · MRI brain with contrast · GCS 15/15 |                                            |

Short forms for section names (C/O, O/E, Dx, Adv) never go in a line: the printout's
headings already say it.

## 3. What goes where

| Section     | What                                                                                                                          | Real examples                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Complaints  | What the patient has or feels, with how long                                                                                  | Pain (R) leg · Fever × 3 days                                                                                                        |
| History     | Known conditions, past operations, allergies, medicines already taken, how it started, milestones, and the doctor's own notes | Known diabetic · RTA: bike vs car · Fever and breathing difficulty since 20 May · Neck holding + · Sitting +/- · Discussed with Dr X |
| Examination | What the doctor found or measured                                                                                             | GCS 15/15 · ROM restricted (R) leg · Temp 102°F · Wt 21 kg                                                                           |
| Diagnosis   | Only a diagnosis the doctor names, sure or not                                                                                | URI · ADEM / ANEC · ? Autoimmune encephalitis                                                                                        |
| Medicines   | Section 4                                                                                                                     |                                                                                                                                      |
| Tests       | Each test to do, one per line                                                                                                 | Blood CP · X-ray chest AP · MRI brain with contrast · Serum ammonia · Urine organic acids · CSF autoimmune profile · HSV PCR         |
| Diet        | Food to eat, food to avoid                                                                                                    | Rice · Yogurt / Fried food · Cold drinks                                                                                             |
| Advice      | Anything else for the patient: care at home, referrals                                                                        | Tap water sponging · Rest · Ortho referral                                                                                           |
| Follow-up   | When to come back                                                                                                             | In 7 days · Next Monday (a date, from the list of coming days the AI is given) · In 3 days, if the fever doesn't come down           |

The doctor's own notes ("Discussed with Dr X", "Admitted at PIMS") go in History for
now, so they print. A private "Doctor's notes" section that never prints is step 2.

## 4. Medicines

A real medicine line has: **form · name · strength · amount per dose · how often ·
route · with food · how long · how to give**.

> Inj Getofin 750 mg I/V BD, after test dose, in 100 ml N/S over 30 min
> Syp Rapicort 3 ml × OD | 2 weeks, then 2 ml | 2 weeks, then 1 ml | 2 weeks
> Syp Baclost 1.5 ml — 1.5 ml | 3 weeks

1. **Name as said**. Matching it to the medicine catalog is step 2. A name that can't be made out is still a medicine line, flagged "drug unknown",
   never moved to History.
2. **Dose words become numbers from a fixed word list, not from the AI's judgement.**
   The AI copies the dose words as said; the server turns them into the dose. Words
   not on the list make the line "dose unclear".

   | Said                                           | Dose                                              |
   | ---------------------------------------------- | ------------------------------------------------- |
   | subah, morning                                 | 1 + 0 + 0                                         |
   | dopahar, afternoon                             | 0 + 1 + 0                                         |
   | raat ko, at night, sote waqt, HS               | 0 + 0 + 1                                         |
   | subah shaam, din mein do baar, twice a day, BD | 1 + 0 + 1                                         |
   | din mein teen baar, three times a day, TDS     | 1 + 1 + 1                                         |
   | roz ek, once a day, OD                         | 1 + 0 + 0                                         |
   | zaroorat ke waqt, SOS, PRN                     | when needed                                       |
   | ek dafa, abhi, stat                            | flagged, "Once only" or "Stat" in the instruction |
   | nihar munh                                     | 1 + 0 + 0, empty stomach                          |
   | khane ke baad / pehle / sath                   | after / before / with food                        |

3. **A correction wins:** "Amoxil 500… nahi, 250 likhein" is one line, 250 mg.
4. **Already taking it** ("pehle se le rahe hain") goes to History, not Medicines.
5. **No dose said:** the line is flagged "dose unclear" and can't be approved until the
   doctor sets it. (It still stores 1 + 0 + 0 underneath; an empty dose is step 2.)
6. **What the line can't hold yet** ("5 ml", "½ tab", "2 puff", "stat", four times a day, a
   tapering dose) goes into the instruction as said, and the line is flagged. Never rounded.

**Step 2:** the medicine line can't hold these, and real prescriptions need them:

- an amount per dose: "3 ml", "2.5 ml", "64 mg", "½ tab", "2 puffs". Today it stores whole
  numbers of units, and a syrup prints as spoons;
- "stat" (once only), and four times a day;
- a dose that steps down (Rapicort 5, 4, 3, 2, 1 ml, two weeks each);
- IV, IM and SC as separate routes. Today all are just "injection".

These change the data shared by the server, the web app and the phone app.

## 5. Changing what's already on the draft

| Said                                   | Does                              |
| -------------------------------------- | --------------------------------- |
| Panadol ko din mein teen baar kar dein | Changes that Panadol to 1 + 1 + 1 |
| Augmentin hata dein                    | Removes Augmentin                 |
| CBC ke sath ESR bhi                    | Adds ESR; CBC stays               |
| Bukhar teen din se (already there)     | Nothing                           |

## 6. Not part of the prescription

Greetings, the doctor saying who they are, comfort words to the patient ("fikar na
karein"), questions to the patient, and instructions to staff ("Nurse, BP check kar
lein"). These are kept in "What you said" but add no line.

## 7. How we'll know it works

`yarn dictation:eval` runs the 41 cases in `tests/dictation-eval/cases.ts` (the scenarios,
plus group J from the real prescriptions) through the AI and grades every line and field.
`MODEL=gpt-4.1 yarn dictation:eval` tries another model. It uses OpenAI and costs money,
so it's run by hand after a change, not in CI.

First results (2026-12-22):

| Model                                  | Right | Partly | Wrong | Cost for 41 cases | Slowest |
| -------------------------------------- | ----- | ------ | ----- | ----------------- | ------- |
| gpt-4o-mini (the server's model today) | 28    | 4      | 9     | about $0.03       | 18 s    |
| gpt-5.4-mini                           | 36    | 3      | 2     | not known         | 7 s     |
| gpt-4.1                                | 40    | 0      | 1     | about $0.39       | 9 s     |

Before these rules, gpt-4o-mini got 19 right, 10 partly and 6 wrong of the first 35.
gpt-4o-mini still joins lines ("CBC, chest X-ray") and varies from run to run.
