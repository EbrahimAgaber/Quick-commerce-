/**
 * Normalizes Arabic text for lightning-fast, diacritic-tolerant fuzzy search.
 * Handles Hamza variants (أ, إ, آ -> ا), Taa Marbuta (ة -> ه), Yaa/Alef Maqsura (ى -> ي),
 * Persian/Urdu Kaf and Yeh (ک -> ك, ی/ے -> ي), Eastern Arabic numerals (٠-٩ -> 0-9),
 * strips Tashkeel (harakat/diacritics), and removes Tatweel/Kashida.
 */
export function normalizeArabicText(text: string): string {
  if (!text) return '';
  
  return text
    .toLowerCase()
    .trim()
    // Remove Tashkeel (Arabic diacritics)
    .replace(/[\u064B-\u065F\u0670]/g, '')
    // Remove Tatweel / Kashida
    .replace(/\u0640/g, '')
    // Normalize Alef forms
    .replace(/[أإآٱ]/g, 'ا')
    // Normalize Taa Marbuta to Haa
    .replace(/ة/g, 'ه')
    // Normalize Alef Maqsura to Yaa
    .replace(/ى/g, 'ي')
    // Normalize Persian/Urdu Kaf (\u06A9) and Yeh (\u06CC, \u06D2)
    .replace(/\u06A9/g, 'ك')
    .replace(/[\u06CC\u06D2]/g, 'ي')
    // Normalize Eastern Arabic numerals (٠-٩) to Western digits (0-9)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/**
 * Pre-normalizes an array of searchable fields into a single lowercase/normalized string
 * so catalog filtering doesn't re-run regexes on every product on every keystroke.
 */
export function buildSearchIndex(targetFields: (string | undefined | null)[]): string {
  return targetFields
    .filter(Boolean)
    .map(field => normalizeArabicText(field!))
    .join(' ');
}

/**
 * Normalizes a search query into non-empty tokens once per query.
 */
export function normalizeSearchTokens(query: string): string[] {
  if (!query || query.trim() === '') return [];
  return normalizeArabicText(query).split(/\s+/).filter(Boolean);
}

/**
 * Checks if pre-normalized query tokens match a pre-normalized product index string.
 */
export function matchesNormalizedSearch(queryTokens: string[], normalizedIndex: string): boolean {
  if (queryTokens.length === 0) return true;
  return queryTokens.every(token => normalizedIndex.includes(token));
}

/**
 * Checks if a search query matches a product based on name, description, category, or variants
 */
export function matchesSearch(
  query: string,
  targetFields: (string | undefined | null)[]
): boolean {
  const queryTokens = normalizeSearchTokens(query);
  if (queryTokens.length === 0) return true;

  const combinedNormalizedText = buildSearchIndex(targetFields);

  // All tokens must be present in the target fields
  return matchesNormalizedSearch(queryTokens, combinedNormalizedText);
}
