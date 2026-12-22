import { readDose, readDuration } from '../../../src/services/doseWords';

describe('readDose', () => {
  test.each([
    ['subah shaam', { m: 1, a: 0, n: 1 }],
    ['morning and night', { m: 1, a: 0, n: 1 }],
    ['din mein do baar', { m: 1, a: 0, n: 1 }],
    ['BD', { m: 1, a: 0, n: 1 }],
    ['twice a day', { m: 1, a: 0, n: 1 }],
    ['din mein teen baar', { m: 1, a: 1, n: 1 }],
    ['دن میں تین بار', { m: 1, a: 1, n: 1 }],
    ['TDS', { m: 1, a: 1, n: 1 }],
    ['three times a day', { m: 1, a: 1, n: 1 }],
    ['OD', { m: 1, a: 0, n: 0 }],
    ['roz ek', { m: 1, a: 0, n: 0 }],
    ['once a day', { m: 1, a: 0, n: 0 }],
    ['subah', { m: 1, a: 0, n: 0 }],
    ['dopahar', { m: 0, a: 1, n: 0 }],
    ['raat ko', { m: 0, a: 0, n: 1 }],
    ['at night', { m: 0, a: 0, n: 1 }],
    ['sote waqt', { m: 0, a: 0, n: 1 }],
    ['roz ek raat ko', { m: 0, a: 0, n: 1 }],
    ['do goli subah shaam', { m: 2, a: 0, n: 2 }],
    ['2 tablets twice a day', { m: 2, a: 0, n: 2 }],
    ['do chammach raat ko', { m: 0, a: 0, n: 2 }],
    ['1+0+1', { m: 1, a: 0, n: 1 }],
  ])('"%s" is %j', (said, pattern) => {
    expect(readDose(said)).toMatchObject({ pattern, isClear: true });
  });

  test.each([['zaroorat ke waqt'], ['SOS'], ['when needed']])('"%s" is as needed', (said) => {
    expect(readDose(said)).toMatchObject({ pattern: { sos: true }, isClear: true });
  });

  test('food words set the timing', () => {
    expect(readDose('subah shaam khane ke baad')).toMatchObject({ timing: 'after_meal', isClear: true });
    expect(readDose('khane se pehle roz ek')).toMatchObject({ timing: 'before_meal', pattern: { m: 1, a: 0, n: 0 } });
    expect(readDose('کھانے کے بعد')).toMatchObject({ timing: 'after_meal' });
  });

  test('"nihar munh" is the morning, on an empty stomach', () => {
    expect(readDose('nihar munh')).toEqual({ pattern: { m: 1, a: 0, n: 0 }, timing: 'empty_stomach', isClear: true });
  });

  test.each([
    ['5 ml din mein teen baar', '5 ml', { m: 1, a: 1, n: 1 }],
    ['2.5 ml subah shaam', '2.5 ml', { m: 1, a: 0, n: 1 }],
    ['aadhi goli raat ko', '½ tab', { m: 0, a: 0, n: 1 }],
    ['do puff zaroorat ke waqt', '2 puff', { sos: true }],
  ])('"%s" keeps "%s" in words and is not clear', (said, instruction, pattern) => {
    expect(readDose(said)).toMatchObject({ instruction, pattern, isClear: false });
  });

  test.each([
    ['stat', 'Stat'],
    ['abhi', 'Stat'],
    ['ek dafa', 'Once only'],
    ['din mein char baar', '4 times a day'],
    ['hafte mein ek baar', 'Once a week'],
  ])('"%s" has no dose the line can hold: "%s"', (said, instruction) => {
    const reading = readDose(said);
    expect(reading).toMatchObject({ instruction, isClear: false });
    expect(reading.pattern).toBeUndefined();
  });

  test.each([[null], [''], ['jaise bataya'], ['wohi purani tarah']])('"%s" is not clear', (said) => {
    expect(readDose(said)).toMatchObject({ isClear: false });
    expect(readDose(said).pattern).toBeUndefined();
  });
});

describe('readDuration', () => {
  test.each([
    ['paanch din', 5],
    ['teen din', 3],
    ['chaudah din', 14],
    ['ek hafta', 7],
    ['do hafte', 14],
    ['for 2 weeks', 14],
    ['5 days', 5],
    ['a month', 30],
    ['پانچ دن', 5],
  ])('"%s" is %d days', (said, days) => {
    expect(readDuration(said)).toEqual({ days, isClear: true });
  });

  test.each([[null], [''], ['continue'], ['lambe arse tak'], ['2 weeks then 1 week']])('"%s" is not clear', (said) => {
    expect(readDuration(said)).toEqual({ isClear: false });
  });
});
