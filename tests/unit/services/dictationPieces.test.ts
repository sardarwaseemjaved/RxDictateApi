import { dictatedSpanIds, missedPieces, spanIdsOf, type WirePiece } from '../../../src/services/dictationPieces';

const piece = (overrides: Partial<WirePiece>): WirePiece => ({
  id: 'p1',
  said: '',
  english: '',
  section: 'none',
  itemId: null,
  spanIds: [],
  ...overrides,
});

const greeting = piece({ id: 'p1', english: 'Hello, this is Doctor Khan', spanIds: ['s1'] });
const complaint = piece({ id: 'p2', section: 'complaints', english: 'Headache in the morning', spanIds: ['s1'] });
const medicine = piece({ id: 'p3', section: 'medicines', english: 'Panadol', spanIds: ['s1'] });

describe('missedPieces', () => {
  test('a text piece no op took becomes a line, in its English', () => {
    expect(missedPieces([greeting, complaint, medicine], ['p3']).lines).toEqual([
      { op: 'add', section: 'complaints', itemId: null, value: { text: 'Headache in the morning' }, spanIds: ['s1'] },
    ]);
  });

  test('a piece an op took adds nothing more', () => {
    expect(missedPieces([complaint], ['p2'])).toEqual({ lines: [], unplaced: 0 });
  });

  test('a greeting or speech to the patient never becomes a line', () => {
    expect(missedPieces([greeting], [])).toEqual({ lines: [], unplaced: 0 });
  });

  test('a piece about a line already on the draft adds nothing', () => {
    expect(missedPieces([{ ...complaint, itemId: 'c1' }], [])).toEqual({ lines: [], unplaced: 0 });
  });

  test('a forgotten medicine is counted, not guessed', () => {
    expect(missedPieces([medicine], [])).toEqual({ lines: [], unplaced: 1 });
  });

  test('every text section can take a missed piece; an empty one is dropped', () => {
    const sections = ['history', 'examination', 'diagnosis', 'labs', 'dietEat', 'dietAvoid', 'advice'];
    const pieces = sections.map((section, index) => piece({ id: `p${index}`, section, english: `${section} line` }));
    expect(missedPieces(pieces, []).lines.map((line) => line.section)).toEqual(sections);
    expect(missedPieces([{ ...complaint, english: '  ' }], []).lines).toEqual([]);
  });
});

describe('dictatedSpanIds', () => {
  test('a span holding a greeting and a complaint is dictation', () => {
    expect([...dictatedSpanIds([greeting, complaint])]).toEqual(['s1']);
  });

  test('a span holding only a greeting is not', () => {
    expect(dictatedSpanIds([greeting]).size).toBe(0);
  });
});

describe('spanIdsOf', () => {
  test("an op's spans are its own and its pieces', once each", () => {
    expect(spanIdsOf(['s1'], ['p2', 'p9'], [complaint, piece({ id: 'p9', spanIds: ['s2'] })])).toEqual(['s1', 's2']);
  });
});
