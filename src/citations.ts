/**
 * Shared citation parsing for Qur'an and Hadith references.
 *
 *   Qur'an : (Q2:255)          -> key "2:255"
 *   Hadith : (abudawud:2080)   -> key "abudawud:2080"   (Hadith Unlocked "collection:number")
 *
 * The two formats cannot collide: Qur'an citations start with an uppercase "Q"
 * followed by digits, hadith citations start with a lowercase collection key.
 */

export type ParsedCitation =
    | { type: 'quran'; key: string; surah: number; ayah: number; raw: string }
    | { type: 'hadith'; key: string; collection: string; number: string; raw: string };

const SLUG_PATTERN = /^[a-z][a-z0-9-]*$/;

export function isValidSlug(slug: string): boolean {
    return SLUG_PATTERN.test(slug);
}

/** "02080" -> "2080". Hadith numbers are kept as strings (some books use decimals). */
export function normalizeHadithNumber(value: string): string {
    return value.trim().replace(/^0+(?=\d)/, '');
}

/**
 * Builds a fresh global regex matching Qur'an citations and hadith citations
 * for the given collection keys. Only whitelisted collection keys match, so
 * ordinary text such as "(note:1)" is never treated as a citation.
 *
 * Capture groups: 1-2 = Qur'an (surah, ayah), 3-4 = hadith (collection, number).
 */
export function createCitationRegex(slugs: string[]): RegExp {
    const parts: string[] = [String.raw`\(Q(\d{1,3}):(\d{1,3})\)`];

    const clean = Array.from(new Set(slugs.filter(isValidSlug))).sort((a, b) => b.length - a.length);
    if (clean.length > 0) {
        parts.push(String.raw`\((${clean.join('|')}):(\d+(?:\.\d+)?)\)`);
    }

    return new RegExp(parts.join('|'), 'g');
}

export function parseCitation(match: RegExpExecArray): ParsedCitation {
    if (match[1] !== undefined) {
        const surah = parseInt(match[1], 10);
        const ayah = parseInt(match[2], 10);
        return { type: 'quran', key: `${surah}:${ayah}`, surah, ayah, raw: match[0] };
    }

    const collection = match[3];
    const number = normalizeHadithNumber(match[4]);
    return { type: 'hadith', key: `${collection}:${number}`, collection, number, raw: match[0] };
}
