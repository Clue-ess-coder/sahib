import { Hadith } from './hadith_data';

/**
 * Formatting for the three insertion styles, mirroring the Qur'an ones:
 *   - in-text      : Sunan Abu Dawud (abudawud:2080)
 *   - parenthetical: (abudawud:2080)
 *   - full         : a [!hadith] callout (blockquote) titled with the citation key
 */

export interface HadithCalloutOptions {
    includeTranslation: boolean;
    includeGrade: boolean;
    includeIsnad: boolean;
}

function oneLine(text: string): string {
    return text.replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

export function truncate(text: string, max: number): string {
    const flat = oneLine(text);
    return flat.length > max ? flat.substring(0, max).trimEnd() + '...' : flat;
}

export function hadithParenthetical(hadith: Hadith): string {
    return `(${hadith.id})`;
}

export function hadithInTextCitation(hadith: Hadith): string {
    return `${hadith.collection_name} (${hadith.id})`;
}

/**
 * Callout layout (paragraph order matters for the styles in styles.css):
 *   1. Arabic text (with the Arabic isnad in front when enabled)
 *   2. English translation
 *   3. Meta line: chain (English) and grade
 */
export function buildHadithCallout(hadith: Hadith, options: HadithCalloutOptions): string {
    const paragraphs: string[] = [];

    const arabic = options.includeIsnad && hadith.chain_ar
        ? `${hadith.chain_ar} ${hadith.text_ar}`
        : hadith.text_ar;
    if (arabic) paragraphs.push(oneLine(arabic));

    if (options.includeTranslation && hadith.text_en) {
        paragraphs.push(oneLine(hadith.text_en));
    }

    const meta: string[] = [];
    if (options.includeIsnad && options.includeTranslation && hadith.chain_en) {
        meta.push(`Chain: ${oneLine(hadith.chain_en)}`);
    }
    if (options.includeGrade && hadith.grade) {
        meta.push(`Grade: ${oneLine(hadith.grade)}`);
    }
    if (meta.length > 0) paragraphs.push(meta.join(' | '));

    return `> [!hadith] ${hadithInTextCitation(hadith)}\n` +
        paragraphs.map(p => `> ${p}`).join('\n> \n') + '\n';
}
