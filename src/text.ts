// Text is measured without a browser, so that a diagram has the same layout everywhere.
// These are the advance widths of Arial, in thousandths of the font size.
const NARROW = new Map<string, number>();
const widths: [string, number][] = [
  ["'ijl", 210],
  [' !,./:;I[\\]ft|', 278],
  ['()-`r{}"*', 345],
  ['Jckszxyv^', 500],
  ['ABEKPSVXY&', 670],
  ['CDHNRUw', 722],
  ['GOQ', 778],
  ['Mm', 833],
  ['W%@', 950],
];
for (const [letters, width] of widths) for (const letter of letters) NARROW.set(letter, width);

export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const letter of text) {
    units += NARROW.get(letter) ?? ((letter.codePointAt(0) ?? 0) > 0x2e7f ? 1000 : 590);
  }
  return (units / 1000) * size * (bold ? 1.06 : 1);
}

/** Breaks text into lines no wider than `limit`. A single long word keeps its own line. */
export function wrapText(text: string, limit: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && textWidth(`${last} ${word}`, size, bold) <= limit) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}
