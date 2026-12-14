import {
    App,
    Editor,
    EditorPosition,
    EditorSuggest,
    EditorSuggestContext,
    EditorSuggestTriggerInfo,
    MarkdownView,
    TFile
} from 'obsidian';
import { Ayah, QuranData } from './data_loader';
import SahibPlugin from './main';

export class AyahSuggest extends EditorSuggest<Ayah> {
    plugin: SahibPlugin;
    quranData: QuranData;

    constructor(app: App, plugin: SahibPlugin, quranData: QuranData) {
        super(app);
        this.plugin = plugin;
        this.quranData = quranData;
    }

    onTrigger(cursor: EditorPosition, editor: Editor, file: TFile): EditorSuggestTriggerInfo | null {
        const trigger = this.plugin.settings.citationTrigger;
        const line = editor.getLine(cursor.line);
        const sub = line.substring(0, cursor.ch);
        const lastTrigger = sub.lastIndexOf(trigger);

        if (lastTrigger === -1) return null;

        // Don't claim text that belongs to the Hadith trigger (e.g. "@@@" contains "@@")
        const hadithTrigger = this.plugin.settings.hadithTrigger;
        if (hadithTrigger) {
            const lastHadith = sub.lastIndexOf(hadithTrigger);
            if (lastHadith !== -1 && lastTrigger >= lastHadith && lastTrigger < lastHadith + hadithTrigger.length) {
                return null;
            }
        }

        const query = sub.substring(lastTrigger + trigger.length);

        return {
            start: { line: cursor.line, ch: lastTrigger },
            end: cursor,
            query: query
        };
    }

    getSuggestions(context: EditorSuggestContext): Ayah[] {
        let query = context.query;
        if (!query) return [];

        // Strip decorator for search logic
        if (query.length > 0 && ['+', '-', '~', '='].includes(query[0])) {
            query = query.substring(1);
        }

        if (!query) return [];

        // Check for "Name Number" or "ID Number" pattern (e.g., "maryam 55", "19 55")
        const chapterAyahMatch = query.match(/^(.+?)\s+(\d+)$/);
        if (chapterAyahMatch) {
            const searchTerm = chapterAyahMatch[1].toLowerCase();
            const targetAyah = parseInt(chapterAyahMatch[2]);

            // Filter chapters by name or id
            const chapters = this.quranData.getChapters().filter(c =>
                c.name.toLowerCase().includes(searchTerm) ||
                c.id.toString() === searchTerm
            );

            if (chapters.length > 0) {
                const results: Ayah[] = [];
                for (const chapter of chapters) {
                    const ayah = this.quranData.getAyah(chapter.id, targetAyah);
                    if (ayah) results.push(ayah);
                }
                if (results.length > 0) return results.slice(0, 5);
            }
        }

        const results = this.quranData.search(query);
        // Map results back to Ayahs, limit to 5
        return results.slice(0, 5).map(res => {
            const [surah, ayah] = res.id.split(':').map(Number);
            return this.quranData.getAyah(surah, ayah)!;
        }).filter(a => a !== undefined);
    }

    renderSuggestion(ayah: Ayah, el: HTMLElement): void {
        el.addClass('sahib-suggestion');
        const container = el.createDiv();
        container.createDiv({ text: `${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})`, cls: 'sahib-suggestion-ref' });
        container.createDiv({ text: ayah.text_ar, cls: 'sahib-suggestion-arabic' });
        container.createDiv({ text: ayah.text_en.substring(0, 100) + (ayah.text_en.length > 100 ? '...' : ''), cls: 'sahib-suggestion-text' });
    }

    selectSuggestion(ayah: Ayah, evt: MouseEvent | KeyboardEvent): void {
        const context = this.context;
        if (!context) return;
        const { editor, start, end, query } = context;

        let mode = 'default';
        if (query.startsWith('+')) mode = 'in-text';
        else if (query.startsWith('-')) mode = 'parenthetical';
        else if (query.startsWith('~')) mode = 'hybrid';
        else if (query.startsWith('=')) mode = 'full';

        let replacement = "";

        if (mode === 'hybrid') {
            // (4) Hybrid Citation: (QX:Y) + Callout below
            replacement = `(Q${ayah.surah}:${ayah.ayah})\n\n> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})\n> ${ayah.text_ar}\n`;
        } else if (mode === 'in-text') {
            // (2) In-text Citation: Surah Name (QX:Y)
            replacement = `Surah ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})`;
        } else if (mode === 'parenthetical') {
            // (3) Parenthetical Citation: (QX:Y)
            replacement = `(Q${ayah.surah}:${ayah.ayah})`;
        } else if (mode === 'full') {
            // (5) Full: Arabic + English
            replacement = `> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})\n> ${ayah.text_ar}\n> \n> ${ayah.text_en}\n`;
        } else {
            // (1) Default: Arabic Callout (or with translation if globally enabled)
            replacement = `> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})\n> ${ayah.text_ar}\n`;
            if (this.plugin.settings.includeTranslationByDefault) {
                replacement += `> \n> ${ayah.text_en}\n`;
            }
        }

        // Perform the replacement atomically at the trigger range
        editor.replaceRange(replacement, start, end);

        // Adjust cursor for Hybrid to be at the end of the parenthetical citation
        if (mode === 'hybrid') {
            const firstPartLength = `(Q${ayah.surah}:${ayah.ayah})`.length;
            editor.setCursor({
                line: start.line,
                ch: start.ch + firstPartLength
            });
        }

        // Explicitly close the suggester
        this.close();
    }
}
