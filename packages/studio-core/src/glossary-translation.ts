import type { Replace } from './glossary.ts';

/** Protect only terms that occur in this request. The provider never sees the whole glossary. */
export function protectTerms(texts: string[], replace: Replace) {
  // The source can reorder words. Each occurrence has its own marker, scoped to its line.
  const used = new Set(texts.flatMap((text) => text.match(/\[\[G+\d+\]\]/g) ?? []));
  let number = 0;
  const markers = new Map<string, { line: number; value: string }>();
  const input = texts.map((text, line) => replace(text, (original, value) => {
    let marker: string;
    do { marker = `[[G${number++}]]`; } while (used.has(marker));
    markers.set(marker, { line, value: value ?? original });
    return marker;
  }));
  const pattern = /\[\[G\d+\]\]/g;
  const error = () => new Error('The translation did not preserve the glossary terms. Try again or enter the translation yourself.');
  const restore = (output: string[]) => {
    if (!markers.size) return output;
    const remaining = new Map(markers);
    const restored = output.map((text, line) => text.replace(pattern, (marker) => {
      if (used.has(marker)) return marker;
      const item = remaining.get(marker);
      if (!item || item.line !== line) throw error();
      remaining.delete(marker);
      return item.value;
    }));
    if (remaining.size) throw error();
    return restored;
  };
  return { input, restore, protectedTerms: markers.size > 0 };
}
