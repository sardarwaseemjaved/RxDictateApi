/**
 * The last tidy-up of a dictated text line, so it reads like a doctor's note
 * and not a sentence: "the patient has a headache in the morning." becomes
 * "Headache in the morning". The prompt asks for this already; this catches
 * what slips through. It only trims words that carry nothing, never meaning.
 * See docs/dictation-rules.md, section 2.
 */

/** Openings that say nothing a heading doesn't: "the patient has", "c/o", "complains of". */
const FILLER =
  /^(?:(?:the\s+)?patient\s+(?:has|have|is|having|complains\s+of|c\/o)\s+|c\/o\s*:?\s*|complains?\s+of\s+|complaining\s+of\s+|(?:he|she|they)\s+(?:has|have|is)\s+)/i;

/** The section's own name at the start of its line: "Diagnosis: viral fever", "Dx viral fever". */
const SECTION_WORDS: Record<string, RegExp> = {
  complaints: /^(?:complaints?|c\/o)\s*[:-]?\s+/i,
  history: /^(?:history|hx)\s*(?:of)?\s*[:-]?\s+/i,
  examination: /^(?:examination|o\/e|on\s+examination)\s*[:-]?\s+/i,
  diagnosis: /^(?:diagnosis|dx|Δ)\s*(?:is|of)?\s*[:-]?\s+/i,
  labs: /^(?:tests?|labs?|investigations?)\s*[:-]?\s+/i,
  advice: /^(?:advice|adv)\s*[:-]?\s+/i,
};

/** A dictated text line, trimmed to a note. An empty result keeps the line as it came. */
export const tidyLine = (section: string, text: string): string => {
  let line = text.trim();
  const sectionWord = SECTION_WORDS[section];
  if (sectionWord) line = line.replace(sectionWord, '');
  line = line.replace(FILLER, '');
  line = line.replace(/^(?:a|an)\s+(?=\w)/i, '');
  line = line.replace(/[.。۔]+$/, '').trim();
  if (line === '') return text.trim();
  return line.charAt(0).toUpperCase() + line.slice(1);
};

export default { tidyLine };
