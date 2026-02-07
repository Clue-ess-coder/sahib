import { App, SuggestModal } from 'obsidian';
import { QuranData, Ayah } from './data_loader';
import SahibPlugin from './main';

export interface Chapter {
    id: number;
    name: string;
}

export class ChapterSuggestModal extends SuggestModal<Chapter> {
    private quranData: QuranData;
    private onSelectChapter: (chapter: Chapter) => void;
    private plugin: SahibPlugin;

    constructor(app: App, plugin: SahibPlugin, quranData: QuranData, onSelectChapter: (chapter: Chapter) => void) {
        super(app);
        this.plugin = plugin;
        this.quranData = quranData;
        this.onSelectChapter = onSelectChapter;
        this.setPlaceholder("Select a chapter...");
    }

    getSuggestions(query: string): Chapter[] {
        const chapters = this.quranData.getChapters();
        return chapters.filter(c =>
            c.name.toLowerCase().includes(query.toLowerCase()) ||
            c.id.toString().includes(query)
        );
    }

    renderSuggestion(chapter: Chapter, el: HTMLElement) {
        el.createEl("div", { text: `${chapter.id}. ${chapter.name}` });
    }

    onChooseSuggestion(chapter: Chapter, evt: MouseEvent | KeyboardEvent) {
        this.onSelectChapter(chapter);
    }
}

export class AyahBrowseModal extends SuggestModal<Ayah | 'BACK'> {
    private quranData: QuranData;
    private surahId: number;
    private surahName: string;
    private onSelectAyah: (ayah: Ayah) => void;
    private onBack: () => void;
    private plugin: SahibPlugin;

    constructor(app: App, plugin: SahibPlugin, quranData: QuranData, surahId: number, surahName: string, onSelectAyah: (ayah: Ayah) => void, onBack: () => void) {
        super(app);
        this.plugin = plugin;
        this.quranData = quranData;
        this.surahId = surahId;
        this.surahName = surahName;
        this.onSelectAyah = onSelectAyah;
        this.onBack = onBack;
        this.setPlaceholder(`Select ayah from ${surahName}... (Esc or choose 'Back' to return)`);
    }

    getSuggestions(query: string): (Ayah | 'BACK')[] {
        const ayahs = this.quranData.getAyahsBySurah(this.surahId);
        let results: (Ayah | 'BACK')[] = ayahs;

        if (query) {
            results = ayahs.filter(a =>
                a.ayah.toString().includes(query) ||
                a.text_en.toLowerCase().includes(query.toLowerCase())
            );
        }

        // Always show 'BACK' as the first option if not searching for a specific number
        return ['BACK', ...results];
    }

    renderSuggestion(item: Ayah | 'BACK', el: HTMLElement) {
        if (item === 'BACK') {
            el.createEl("div", { text: "⬅ Back to Chapters", cls: "sahib-back-button" });
            return;
        }

        const ayah = item as Ayah;
        const container = el.createEl("div", { cls: "sahib-suggestion" });
        container.createEl("div", { text: `Q${this.surahId}:${ayah.ayah}`, cls: "sahib-suggestion-ref" });

        const arEl = container.createEl("div", {
            text: ayah.text_ar,
            cls: "sahib-suggestion-arabic",
            attr: { dir: "rtl" }
        });

        container.createEl("div", { text: ayah.text_en, cls: "sahib-suggestion-text" });
    }

    onChooseSuggestion(item: Ayah | 'BACK', evt: MouseEvent | KeyboardEvent) {
        if (item === 'BACK') {
            this.onBack();
        } else {
            this.onSelectAyah(item as Ayah);
        }
    }
}
