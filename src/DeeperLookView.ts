import { ItemView, WorkspaceLeaf, Setting, MarkdownView, Notice } from 'obsidian';
import SahibPlugin from './main';
import { QuranData, Ayah } from './data_loader';

export const VIEW_TYPE_DEEPER_LOOK = "deeper-look-view";

export class DeeperLookView extends ItemView {
    plugin: SahibPlugin;
    quranData: QuranData;
    selectedChapterId: number | null = null;
    searchQuery: string = "";

    constructor(leaf: WorkspaceLeaf, plugin: SahibPlugin, quranData: QuranData) {
        super(leaf);
        this.plugin = plugin;
        this.quranData = quranData;
    }

    getViewType() {
        return VIEW_TYPE_DEEPER_LOOK;
    }

    getDisplayText() {
        return "Deeper Look";
    }

    getIcon() {
        return "book-open";
    }

    async onOpen() {
        this.render();
    }

    render() {
        const container = this.containerEl.children[1] as HTMLElement;
        container.empty();
        container.addClass('sahib-deeper-look');

        if (this.selectedChapterId === null) {
            this.renderChapterList(container);
        } else {
            this.renderAyahList(container, this.selectedChapterId);
        }
    }

    renderChapterList(container: HTMLElement) {
        container.createEl('h3', { text: 'Chapters' });

        const searchSetting = new Setting(container)
            .addSearch(search => {
                search.setPlaceholder("Search chapters...")
                    .setValue(this.searchQuery)
                    .onChange(val => {
                        this.searchQuery = val;
                        this.refreshChapters(listEl);
                    });
            });
        searchSetting.settingEl.addClass('sahib-sidebar-search');

        const listEl = container.createDiv({ cls: 'sahib-sidebar-list' });
        this.refreshChapters(listEl);
    }

    refreshChapters(listEl: HTMLElement) {
        listEl.empty();
        const chapters = this.quranData.getChapters();
        const filtered = chapters.filter(c =>
            c.name.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
            c.id.toString().includes(this.searchQuery)
        );

        filtered.forEach(chapter => {
            const item = listEl.createDiv({ cls: 'sahib-sidebar-item', text: `${chapter.id}. ${chapter.name}` });
            item.onClickEvent(() => {
                this.selectedChapterId = chapter.id;
                this.searchQuery = "";
                this.render();
            });
        });
    }

    renderAyahList(container: HTMLElement, chapterId: number) {
        const header = container.createDiv({ cls: 'sahib-sidebar-header' });

        const backBtn = header.createEl('button', { text: '← Back', cls: 'sahib-sidebar-back' });
        backBtn.onClickEvent(() => {
            this.selectedChapterId = null;
            this.render();
        });

        const chapter = this.quranData.getChapters().find(c => c.id === chapterId);
        header.createEl('h3', { text: chapter?.name || `Surah ${chapterId}` });

        const listEl = container.createDiv({ cls: 'sahib-sidebar-list' });
        const ayahs = this.quranData.getAyahsBySurah(chapterId);

        ayahs.forEach(ayah => {
            const item = listEl.createDiv({ cls: 'sahib-sidebar-ayah-item' });
            item.createDiv({ text: ayah.text_ar, cls: 'sahib-sidebar-ar' });
            item.createDiv({ text: ayah.text_en.substring(0, 100) + (ayah.text_en.length > 100 ? '...' : ''), cls: 'sahib-sidebar-en' });
            item.createDiv({ text: `(Q${chapterId}:${ayah.ayah})`, cls: 'sahib-sidebar-ref' });

            item.onClickEvent(() => {
                let markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);

                if (!markdownView) {
                    // If no active view (common when clicking sidebar), find the first available markdown leaf
                    const leaves = this.app.workspace.getLeavesOfType("markdown");
                    if (leaves.length > 0 && leaves[0].view instanceof MarkdownView) {
                        markdownView = leaves[0].view;
                        // Focus the leaf so the user sees the insertion
                        this.app.workspace.setActiveLeaf(leaves[0], { focus: true });
                    }
                }

                if (markdownView) {
                    this.plugin.insertAyah(markdownView.editor, ayah, this.plugin.settings.includeTranslationByDefault);
                    markdownView.editor.focus();
                } else {
                    new Notice("Please open a note first.");
                }
            });
        });
    }
}
