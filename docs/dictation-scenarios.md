# Dictation scenarios

Test dictations for the step that turns what was said into prescription lines
(`src/services/llm.service.ts`). Each one is the text the speech-to-text step
hands over, then what should land on the draft.

- **Said** is written the way the transcriber returns it: English, Roman Urdu,
  Urdu script, or a mix.
- **Draft before** is only given when the draft already has lines.
- **Your call** marks a case where the right answer is a choice, not a fact.
- A medicine with no dose said keeps `dose_unclear`; with no duration,
  `duration_unclear`. These flags are listed only where they matter.
- The machine-checkable copy is `tests/dictation-eval/cases.ts`, written to the rules in
  `dictation-rules.md` (so "Fever × 3 days", not "Fever for 3 days"). Run it with
  `yarn dictation:eval`.

## A. Greetings and talk to the patient

| #   | Said                                                                                         | Should land                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Hello this is doctor Khan, the patient have headache in the morning and medicine is Panadol. | Complaints: Headache in the morning. Medicines: Panadol (dose and duration unclear). Nothing from "Hello, this is doctor Khan". |
| A2  | Assalam o alaikum. Aap fikar na karein, aap theek ho jayenge.                                | Nothing.                                                                                                                        |
| A3  | Fikar na karein, bas khansi hai. Cough syrup do chammach raat ko, paanch din.                | Complaints: Cough. Medicines: Cough syrup, 2 spoons at night (0 + 0 + 1), 5 days. Nothing from "Fikar na karein".               |
| A4  | Good morning. Patient keh raha hai ke raat ko neend nahi aati.                               | Complaints: Can't sleep at night.                                                                                               |
| A5  | Nurse, inka BP check kar lein.                                                               | **Your call:** nothing (an instruction to staff), or Advice? Suggested: nothing.                                                |

## B. Complaints

| #   | Said                                                                                 | Should land                                                                                                                           |
| --- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Bukhar teen din se hai, sar mein dard bhi hai.                                       | Complaints: Fever for 3 days; Headache.                                                                                               |
| B2  | مریض کو تین دن سے بخار ہے اور گلے میں درد ہے۔                                        | Complaints: Fever for 3 days; Sore throat.                                                                                            |
| B3  | Acha... to... patient ko, um, pet mein dard hai, subah se, aur ulti bhi hui do dafa. | Complaints: Abdominal pain since morning; Vomiting twice.                                                                             |
| B4  | Bukhar nahi hai, sirf khansi hai, ek hafte se.                                       | Complaints: Cough for 1 week. **Your call:** also "No fever"? Suggested: yes, as part of the same line: "Cough for 1 week, no fever". |

## C. History and examination

| #   | Said                                                                            | Should land                                                                                                       |
| --- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| C1  | Known diabetic hain, BP ke mareez bhi hain, penicillin se allergy hai.          | History: Known diabetic; Hypertension; Allergic to penicillin.                                                    |
| C2  | BP 150 over 95, pulse 88, temperature 101, chest clear.                         | Examination: BP 150/95; Pulse 88; Temperature 101°F; Chest clear.                                                 |
| C3  | Pichle saal appendix ka operation hua tha. Metformin 500 pehle se le rahe hain. | History: Appendix operation last year; Already taking Metformin 500. **Not** a new medicine on this prescription. |

## D. Diagnosis

| #   | Said                                            | Should land                                                                                                                                           |
| --- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Diagnosis viral fever hai.                      | Diagnosis: Viral fever.                                                                                                                               |
| D2  | Lagta hai typhoid hai, test se confirm karenge. | **Your call:** Diagnosis "Typhoid (suspected)", or nothing until confirmed? Suggested: "Typhoid (suspected)". Labs: Typhoid test (Typhidot or Widal). |
| D3  | Bukhar, jism mein dard, aur kamzori hai.        | Complaints: Fever; Body aches; Weakness. **No** diagnosis: the doctor didn't name one.                                                                |

## E. Medicines

| #   | Said                                                                                                                    | Should land                                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| E1  | Augmentin 625 subah shaam khane ke baad paanch din. Panadol 500 zaroorat ke waqt. Omeprazole 20 nihar munh chaudah din. | Augmentin 625 mg, 1 + 0 + 1, after meal, 5 days. Panadol 500 mg, SOS. Omeprazole 20 mg, 1 + 0 + 0, empty stomach, 14 days. |
| E2  | Panadol de dein.                                                                                                        | Panadol, dose and duration unclear.                                                                                        |
| E3  | Panadol 500 دن میں تین بار، کھانے کے بعد، پانچ دن۔                                                                      | Panadol 500 mg, 1 + 1 + 1, after meal, 5 days.                                                                             |
| E4  | Amoxil 500... nahi, 250 likhein, din mein teen baar, saat din.                                                          | Amoxil 250 mg (not 500), 1 + 1 + 1, 7 days.                                                                                |
| E5  | Calpol syrup paanch ml din mein teen baar, teen din.                                                                    | Calpol syrup, 5 ml, 1 + 1 + 1, 3 days.                                                                                     |
| E6  | Injection Ceftriaxone ek gram IV, ek dafa.                                                                              | Ceftriaxone 1 g injection, IV, once.                                                                                       |
| E7  | Wo jo neeli goli hai sugar wali, wohi continue karein.                                                                  | A medicine line flagged `drug_unknown`, so the doctor fixes it. Nothing guessed.                                           |
| E8  | Brufen paanch sau milligram raat ko, teen din.                                                                          | Brufen 500 mg, 0 + 0 + 1, 3 days.                                                                                          |

## F. Labs, diet and advice

| #   | Said                                                                       | Should land                                                    |
| --- | -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| F1  | CBC, LFT aur urine RE karwa lein.                                          | Labs: CBC; LFT; Urine RE.                                      |
| F2  | Chawal aur dahi khayen. Tali hui cheezon aur cold drinks se parhez karein. | Diet, eat: Rice; Yogurt. Diet, avoid: Fried food; Cold drinks. |
| F3  | Aaram karein, pani zyada piyen, garam pani se gararay karein.              | Advice: Rest; Drink plenty of water; Gargle with warm water.   |

## G. Follow-up

| #   | Said                                          | Should land                                                                                                        |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| G1  | Ek hafte baad dobara dikhayen.                | Follow-up in 7 days.                                                                                               |
| G2  | ایک ہفتے بعد دوبارہ دکھائیں۔                  | Follow-up in 7 days.                                                                                               |
| G3  | Teen din mein bukhar na utray to wapas aayen. | Follow-up in 3 days, note: if the fever doesn't come down.                                                         |
| G4  | Agle Monday aayen.                            | **Known gap:** the AI isn't told today's date, so it can't work out a date. Suggested for now: note "Next Monday". |

## H. Changing what's already on the draft

| #   | Draft before                         | Said                                    | Should land                                      |
| --- | ------------------------------------ | --------------------------------------- | ------------------------------------------------ |
| H1  | Medicines: Panadol 500 mg, 1 + 0 + 1 | Panadol ko din mein teen baar kar dein. | Panadol changed to 1 + 1 + 1. No second Panadol. |
| H2  | Medicines: Augmentin 625 mg          | Augmentin hata dein.                    | Augmentin removed.                               |
| H3  | Complaints: Fever for 3 days         | Bukhar teen din se.                     | Nothing new: already there.                      |
| H4  | Labs: CBC                            | CBC ke sath ESR bhi.                    | Labs: ESR added. CBC stays once.                 |

## I. A whole consult in one go

| #   | Said                                                                                                                                                                                                                                                                                                                                              | Should land                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I1  | Patient ko paanch din se khansi aur bukhar hai. Known asthmatic hai. Chest mein wheeze hai, temperature 100. Diagnosis acute bronchitis. Azithromycin 500 roz ek, khane se pehle, teen din. Ventolin inhaler do puff zaroorat ke waqt. CBC aur chest X-ray karwa lein. Thanda pani aur ice cream se parhez. Bhaap lein. Paanch din baad dikhayen. | Complaints: Cough for 5 days; Fever for 5 days. History: Known asthmatic. Examination: Wheeze in chest; Temperature 100°F. Diagnosis: Acute bronchitis. Medicines: Azithromycin 500 mg, 1 + 0 + 0, before meal, 3 days; Ventolin inhaler, 2 puffs, SOS. Labs: CBC; Chest X-ray. Diet, avoid: Cold water; Ice cream. Advice: Steam inhalation. Follow-up in 5 days. |

## J. From real prescriptions

From six real Pakistani prescriptions (paediatrics, child neurology, an emergency
department), said the way a doctor would dictate them. The medicine line can't hold
amounts in ml, stat or a tapering dose yet, so those lines keep the words and are flagged.

| #   | Said                                                                                                                                                                                                                                 | Should land                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | Syrup Rapicort paanch ml roz subah do hafte, phir chaar ml do hafte, phir teen ml do hafte, phir do ml do hafte, phir ek ml do hafte.                                                                                                | One Rapicort syrup line, the whole schedule in the instruction, dose and duration flagged.                                                                                                  |
| J2  | Injection Getofin 750 mg IV, din mein do baar, 100 ml normal saline mein aadhe ghante mein, pehle skin test dose.                                                                                                                    | Getofin 750 mg injection, 1 + 0 + 1, instruction with IV, the saline and the test dose; duration flagged.                                                                                   |
| J3  | Unees saal ka larka, bike aur car ka accident, ye passenger tha. Right leg mein dard. GCS 15 over 15, right leg ka range of movement restricted. Tetanus injection abhi lagayen. Right leg ka X-ray karwayen, ortho ko refer karein. | History: RTA. Complaints: Pain (R) leg. Examination: GCS 15/15; ROM restricted (R) leg. Medicines: Tetanus toxoid injection, "Stat", flagged. Tests: X-ray (R) leg. Advice: Ortho referral. |
| J4  | Neck holding aa gayi hai, baithna abhi poora nahi. Actemra se behtar hai. Serum ammonia, urine organic acids aur serum biotinidase karwayen. Syrup Baclofen 1.5 ml subah shaam teen hafte.                                           | History: Neck holding +; Sitting not yet complete; Improved on Actemra. Tests: the three, one per line. Medicines: Baclofen syrup, 1 + 0 + 1, 21 days, "1.5 ml", flagged.                   |
| J5  | Wazan 21 kg, temperature 102. Syrup Calpol paanch ml din mein teen baar, teen din. Tap water sponging karein. Blood CP aur chest X-ray.                                                                                              | Examination: Wt 21 kg; Temp 102°F. Medicines: Calpol syrup, 1 + 1 + 1, 3 days, "5 ml", flagged. Advice: Tap water sponging. Tests: Blood CP; Chest X-ray.                                   |
| J6  | Dr Ahmed se discuss kiya. Pehle PIMS mein admit raha. Encephalitis ka shak hai, ADEM bhi ho sakta hai. MRI brain contrast ke sath karwayen.                                                                                          | History: Discussed with Dr Ahmed; Admitted at PIMS before. Diagnosis: ? Encephalitis; ? ADEM. Tests: MRI brain with contrast.                                                               |
