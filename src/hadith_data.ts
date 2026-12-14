import MiniSearch from 'minisearch';
import { normalizeHadithNumber } from './citations';

/**
 * Hadith data layer. Source: Hadith Unlocked (hadithunlocked.com), using the
 * complete per-book JSON download the site publishes for each collection:
 *   https://hadithunlocked.com/api/v1/books/<collection>/download.json
 *
 * Every hadith is identified by "<collection>:<number>", e.g. "abudawud:2080".
 */

export interface HadithCollectionInfo {
    slug: string;   // Hadith Unlocked book key, used in citations: (abudawud:2080)
    name: string;   // Display name used in callout titles
    short: string;  // Short name used for lookups like "bukhari 1"
}

// Keys taken from hadithunlocked.com book URLs. Other books can be added
// from the plugin settings ("Additional collection keys").
export const HADITH_COLLECTIONS: HadithCollectionInfo[] = [
    { slug: 'bukhari', name: 'Sahih al-Bukhari', short: 'Bukhari' },
    { slug: 'muslim', name: 'Sahih Muslim', short: 'Muslim' },
    { slug: 'abudawud', name: 'Sunan Abu Dawud', short: 'Abu Dawud' },
    { slug: 'tirmidhi', name: 'Jami al-Tirmidhi', short: 'Tirmidhi' },
    { slug: 'nasai', name: 'Sunan al-Nasai', short: 'al-Nasai' },
    { slug: 'ibnmajah', name: 'Sunan Ibn Majah', short: 'Ibn Majah' },
    { slug: 'ahmad', name: 'Musnad Ahmad', short: 'Ahmad' },
    { slug: 'riyad', name: 'Riyad al-Salihin', short: 'Riyad' },
    { slug: 'nawawi40', name: 'Forty Hadith of al-Nawawi', short: 'Nawawi 40' },
    { slug: 'ibnrajab50', name: 'Jami al-Ulum wa-al-Hikam', short: 'Ibn Rajab 50' },
    { slug: 'adab', name: 'al-Adab al-Mufrad', short: 'Adab al-Mufrad' },
    { slug: 'shamail', name: 'Shamail al-Tirmidhi', short: 'Shamail' },
    { slug: 'lulu-marjan', name: 'al-Lulu wa-al-Marjan', short: 'Lulu wal-Marjan' },
    { slug: 'mishkat', name: 'Mishkat al-Masabih', short: 'Mishkat' }
];

export interface Hadith {
    id: string;               // "abudawud:2080" (the citation key)
    collection: string;       // "abudawud"
    collection_name: string;  // "Sunan Abu Dawud"
    number: string;           // "2080"
    text_ar: string;          // matn (Arabic)
    text_en: string;          // English translation
    chain_ar: string;         // isnad (Arabic)
    chain_en: string;         // isnad (transliterated narrators)
    grade: string;            // grading text, when the book provides one
    heading: string;          // English heading for the hadith, when present
}

/** Compact form stored in the vault cache. */
export interface SlimHadith {
    n: string;   // number
    a: string;   // Arabic text
    e: string;   // English text
    ca: string;  // Arabic chain
    ce: string;  // English chain
    g: string;   // grade
    h: string;   // heading
}

export interface HadithCacheFile {
    v: number;
    slug: string;
    name: string;
    entries: SlimHadith[];
}

export const HADITH_CACHE_VERSION = 1;

function str(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/** Converts the site's book JSON (`{ book, entries[] }`) into the compact cache format. */
export function parseHadithDownload(json: any): { name: string; entries: SlimHadith[] } | null {
    if (!json || !Array.isArray(json.entries)) return null;

    const seen = new Set<string>();
    const entries: SlimHadith[] = [];

    for (const entry of json.entries) {
        const n = normalizeHadithNumber(String(entry?.num ?? ''));
        if (!n || seen.has(n)) continue;

        const a = str(entry.body);
        const e = str(entry.body_en);
        if (!a && !e) continue;

        seen.add(n);
        entries.push({
            n,
            a,
            e,
            ca: str(entry.chain),
            ce: str(entry.chain_en),
            g: str(entry.gradeText),
            h: str(entry.title_en)
        });
    }

    if (entries.length === 0) return null;
    return { name: str(json.book?.name_en), entries };
}

function normalizeTerm(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export class HadithData {
    private index: MiniSearch;
    private byCollection: Map<string, Hadith[]> = new Map();
    private byKey: Map<string, Hadith> = new Map();
    private infos: Map<string, HadithCollectionInfo> = new Map();

    constructor() {
        this.index = this.createIndex();
        HADITH_COLLECTIONS.forEach(c => this.infos.set(c.slug, c));
    }

    private createIndex(): MiniSearch {
        return new MiniSearch({
            fields: ['text_en', 'heading'],
            storeFields: ['collection'],
            searchOptions: {
                fuzzy: 0.2,
                prefix: true
            }
        });
    }

    registerCollection(info: HadithCollectionInfo) {
        if (!this.infos.has(info.slug)) this.infos.set(info.slug, info);
    }

    getCollectionInfo(slug: string): HadithCollectionInfo | undefined {
        return this.infos.get(slug);
    }

    getKnownCollections(): HadithCollectionInfo[] {
        return Array.from(this.infos.values());
    }

    isLoaded(slug: string): boolean {
        return this.byCollection.has(slug);
    }

    loadedSlugs(): string[] {
        return Array.from(this.byCollection.keys());
    }

    count(slug: string): number {
        return this.byCollection.get(slug)?.length ?? 0;
    }

    addCollection(slug: string, downloadedName: string, entries: SlimHadith[]) {
        const known = this.infos.get(slug);
        // Registry names win; custom collections use the name the site reports.
        const info: HadithCollectionInfo = (known && known.name !== slug)
            ? known
            : { slug, name: downloadedName || slug, short: downloadedName || slug };
        this.infos.set(slug, info);

        const replacing = this.byCollection.has(slug);
        if (replacing) {
            for (const old of this.byCollection.get(slug)!) this.byKey.delete(old.id);
            this.byCollection.delete(slug);
        }

        const list: Hadith[] = entries.map(entry => ({
            id: `${slug}:${entry.n}`,
            collection: slug,
            collection_name: info.name,
            number: entry.n,
            text_ar: entry.a,
            text_en: entry.e,
            chain_ar: entry.ca,
            chain_en: entry.ce,
            grade: entry.g,
            heading: entry.h
        }));

        this.byCollection.set(slug, list);
        for (const hadith of list) this.byKey.set(hadith.id, hadith);

        if (replacing) {
            this.rebuildIndex();
        } else {
            this.index.addAll(list);
        }
    }

    private rebuildIndex() {
        this.index = this.createIndex();
        for (const list of this.byCollection.values()) {
            this.index.addAll(list);
        }
    }

    get(slug: string, number: string): Hadith | undefined {
        return this.byKey.get(`${slug}:${normalizeHadithNumber(number)}`);
    }

    /** Full-text search over English text and headings, limited to the given collections. */
    search(query: string, collections: string[], limit: number): Hadith[] {
        const allowed = new Set(collections);
        return this.index
            .search(query, { filter: (result: any) => allowed.has(result.collection) })
            .slice(0, limit)
            .map(result => this.byKey.get(result.id))
            .filter((h): h is Hadith => h !== undefined);
    }

    /**
     * Maps what the user typed ("abudawud", "abu dawud", "Bukhari") to collection keys.
     * Exact matches win; otherwise partial matches of 3+ characters are returned.
     */
    resolveCollections(term: string): string[] {
        const norm = normalizeTerm(term);
        if (!norm) return [];

        const infos = this.getKnownCollections();
        const names = (c: HadithCollectionInfo) => [c.slug, c.short, c.name].map(normalizeTerm);

        const exact = infos.filter(c => names(c).some(n => n === norm));
        if (exact.length > 0) return exact.map(c => c.slug);

        if (norm.length < 3) return [];
        return infos.filter(c => names(c).some(n => n.includes(norm))).map(c => c.slug);
    }
}
