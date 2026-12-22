import { tidyLine } from '../../../src/services/dictationStyle';

describe('tidyLine', () => {
  test.each([
    ['complaints', 'The patient has a headache in the morning.', 'Headache in the morning'],
    ['complaints', 'patient have fever × 3 days', 'Fever × 3 days'],
    ['complaints', 'C/O cough × 1 week', 'Cough × 1 week'],
    ['complaints', 'complains of sore throat', 'Sore throat'],
    ['diagnosis', 'Diagnosis viral fever', 'Viral fever'],
    ['diagnosis', 'Diagnosis: ? Typhoid', '? Typhoid'],
    ['examination', 'O/E GCS 15/15', 'GCS 15/15'],
    ['advice', 'rest', 'Rest'],
    ['labs', 'CBC', 'CBC'],
  ])('%s: "%s" becomes "%s"', (section, text, expected) => {
    expect(tidyLine(section, text)).toBe(expected);
  });

  test('a line that would be left empty is kept as it came', () => {
    expect(tidyLine('diagnosis', 'Diagnosis')).toBe('Diagnosis');
  });
});
