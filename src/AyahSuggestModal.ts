import { App, SuggestModal } from 'obsidian';
import { QuranData, Ayah } from './data_loader';
import SahibPlugin from './main';

export class AyahSuggestModal extends SuggestModal<Ayah> {
    private quranData: QuranData;
    private onSelectAyah: (ayah: Ayah) => void;
    private plugin: SahibPlugin;

    constructor(app: App, plugin: SahibPlugin, quranData: QuranData, onSelectAyah: (ayah: Ayah) => void) {
        super(app);
        this.plugin = plugin;
        this.quranData = quranData;
        this.onSelectAyah = onSelectAyah;
        this.setPlaceholder("Type parts of an Ayah in English...");
    }

    getSuggestions(query: string): Ayah[] {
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
        return results.slice(0, 20).map(res => {
            const [surah, ayah] = res.id.split(':').map(Number);
            return this.quranData.getAyah(surah, ayah)!;
        }).filter(a => a !== undefined);
    }

    renderSuggestion(ayah: Ayah, el: HTMLElement) {
        const container = el.createEl("div", { cls: "sahib-suggestion" });
        container.createEl("div", { text: `${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})`, cls: "sahib-suggestion-ref" });

        const arEl = container.createEl("div", {
            text: ayah.text_ar,
            cls: "sahib-suggestion-arabic",
            attr: { dir: "rtl" }
        });

        container.createEl("div", { text: ayah.text_en, cls: "sahib-suggestion-text" });
    }

    onChooseSuggestion(ayah: Ayah, evt: MouseEvent | KeyboardEvent) {
        this.onSelectAyah(ayah);
    }
}
