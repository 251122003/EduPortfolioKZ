/** The SMALLINT column of the server: a place is 1 to 32767. */
export const MAX_PLACE = 32767;

/** Place from the text of an input: null when empty, a number when valid, undefined when invalid. */
export function parsePlace(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const place = Number(trimmed);
  return place >= 1 && place <= MAX_PLACE ? place : undefined;
}
