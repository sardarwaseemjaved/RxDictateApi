import { LIST_SECTIONS } from '../shared/prescription.schema';

/**
 * One piece of what the doctor said, as the extractor sorted it before writing
 * any op: "headache in the morning" in complaints, "Panadol subah shaam" in
 * medicines, "hello, this is Doctor Khan" in none.
 */
export interface WirePiece {
  id: string;
  said: string;
  english: string;
  /** A section, or "none" for a greeting, an introduction or speech to the patient. */
  section: string;
  /** The draft line this piece is about, when it is already there. */
  itemId: string | null;
  spanIds: string[];
}

/** What a piece becomes when no op took it: an op not yet shape-checked. */
export interface MissedLine {
  op: 'add';
  section: string;
  itemId: null;
  value: { text: string };
  spanIds: string[];
}

/** The sections whose line is only text, so a piece can become one as it is. */
const TEXT_SECTIONS: readonly string[] = LIST_SECTIONS.filter((section) => section !== 'medicines');

const isDictated = (piece: WirePiece): boolean => piece.section !== 'none';

/** Spans holding anything the extractor put in a section: dictation, whatever else it said of them. */
export const dictatedSpanIds = (pieces: WirePiece[]): Set<string> =>
  new Set(pieces.filter(isDictated).flatMap((piece) => piece.spanIds));

/** The spans an op came from: its own, and those of the pieces it says it took. */
export const spanIdsOf = (spanIds: string[], pieceIds: string[], pieces: WirePiece[]): string[] => {
  const byId = new Map(pieces.map((piece) => [piece.id, piece.spanIds]));
  return [...new Set([...spanIds, ...pieceIds.flatMap((id) => byId.get(id) ?? [])])];
};

/**
 * The safety net under the extractor: a piece it put in a section reaches the
 * draft even when it then wrote no op for it.
 *
 * A text piece no op took becomes a line, in the English the extractor gave
 * it. A forgotten medicine or follow-up needs fields the piece does not carry,
 * so it is left out and counted. A piece about a line already on the draft
 * (an itemId) adds nothing.
 */
export const missedPieces = (pieces: WirePiece[], takenPieceIds: string[]): { lines: MissedLine[]; unplaced: number } => {
  const taken = new Set(takenPieceIds);
  const missed = pieces.filter(
    (piece) => isDictated(piece) && piece.itemId === null && !taken.has(piece.id) && piece.english.trim() !== '',
  );
  const lines = missed
    .filter((piece) => TEXT_SECTIONS.includes(piece.section))
    .map((piece) => ({
      op: 'add' as const,
      section: piece.section,
      itemId: null,
      value: { text: piece.english.trim() },
      spanIds: piece.spanIds,
    }));
  return { lines, unplaced: missed.length - lines.length };
};
