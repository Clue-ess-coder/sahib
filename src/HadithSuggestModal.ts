import { App, SuggestModal } from 'obsidian';
import { Hadith } from './hadith_data';
import { truncate } from './hadith_format';
import SahibPlugin from './main';

export function renderHadithSuggestion(hadith: Hadith, el: HTMLElement, compact: boolean) {
    const container = el.createDiv({ cls: 'sahib-suggestion' });
    container.createDiv({ text: `${hadith.collection_name} (${hadith.id})`, cls: 'sahib-suggestion-ref' });

    if (hadith.grade) {
        container.createDiv({ text: truncate(hadith.grade, 80), cls: 'sahib-suggestion-grade' });
    }

    container.createDiv({
        text: truncate(hadith.text_ar, compact ? 120 : 240),
        cls: 'sahib-suggestion-arabic',
        attr: { dir: 'rtl' }
    });
    container.createDiv({
        text: truncate(hadith.text_en, compact ? 100 : 220),
        cls: 'sahib-suggestion-text'
    });
}

export class HadithSuggestModal extends SuggestModal<Hadith> {
    private plugin: SahibPlugin;
    private onSelectHadith: (hadith: Hadith) => void;

    constructor(app: App, plugin: SahibPlugin, onSelectHadith: (hadith: Hadith) => void) {
        super(app);
        this.plugin = plugin;
        this.onSelectHadith = onSelectHadith;
        this.setPlaceholder("Search hadith in English, or type a key like abudawud:2080...");
    }

    async getSuggestions(query: string): Promise<Hadith[]> {
        return this.plugin.findHadith(query, 20);
    }

    renderSuggestion(hadith: Hadith, el: HTMLElement) {
        renderHadithSuggestion(hadith, el, false);
    }

    onChooseSuggestion(hadith: Hadith, evt: MouseEvent | KeyboardEvent) {
        this.onSelectHadith(hadith);
    }
}
