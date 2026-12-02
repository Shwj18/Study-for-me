import type { CompiledDocument, OcrWordBox, SearchMatch } from '../types/study';

/**
 * Searches all compiled pages in real time, supporting single words, multi-word phrases,
 * English and Arabic text, and returns bounding boxes for glowing canvas highlights.
 */
export function searchCompiledDocument(doc: CompiledDocument | null, rawQuery: string): SearchMatch[] {
  if (!doc) return [];
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];

  const tokens = query.split(/\s+/).filter(Boolean);
  const matches: SearchMatch[] = [];

  for (const page of doc.pages) {
    const words = page.words;
    if (words.length === 0) continue;

    // 1. Exact/substring match per word or consecutive word sequence
    for (let i = 0; i < words.length; i++) {
      const wText = words[i].text.toLowerCase();

      if (tokens.length === 1) {
        if (wText.includes(tokens[0])) {
          const start = Math.max(0, i - 4);
          const end = Math.min(words.length, i + 6);
          const snippet = words
            .slice(start, end)
            .map((w) => w.text)
            .join(' ');

          matches.push({
            id: `m-${page.pageNumber}-${i}`,
            pageNumber: page.pageNumber,
            snippet,
            matchedText: words[i].text,
            boxes: [words[i]],
            score: wText === tokens[0] ? 2 : 1,
          });
        }
      } else if (i + tokens.length <= words.length) {
        const slice = words.slice(i, i + tokens.length);
        const joined = slice.map((w) => w.text.toLowerCase()).join(' ');
        if (joined.includes(query)) {
          const start = Math.max(0, i - 3);
          const end = Math.min(words.length, i + tokens.length + 5);
          const snippet = words
            .slice(start, end)
            .map((w) => w.text)
            .join(' ');

          matches.push({
            id: `m-${page.pageNumber}-${i}`,
            pageNumber: page.pageNumber,
            snippet,
            matchedText: slice.map((w) => w.text).join(' '),
            boxes: slice,
            score: 3,
          });
        }
      }
    }

    // 2. Fallback: if multi-word query didn't match consecutively, match pages containing all tokens
    if (tokens.length > 1 && !matches.some((m) => m.pageNumber === page.pageNumber)) {
      const lowerFull = page.fullText.toLowerCase();
      if (tokens.every((t) => lowerFull.includes(t))) {
        const tokenBoxes: OcrWordBox[] = words.filter((w) =>
          tokens.some((t) => w.text.toLowerCase().includes(t))
        );
        matches.push({
          id: `m-${page.pageNumber}-fuzzy`,
          pageNumber: page.pageNumber,
          snippet: words.slice(0, 12).map((w) => w.text).join(' '),
          matchedText: query,
          boxes: tokenBoxes.slice(0, 8),
          score: 0.5,
        });
      }
    }
  }

  return matches.sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber).slice(0, 40);
}
