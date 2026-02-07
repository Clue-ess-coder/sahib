import { ItemView, WorkspaceLeaf, MarkdownView, Notice } from 'obsidian';
import SahibPlugin from './main';
import { QuranData } from './data_loader';

export const VIEW_TYPE_REFERENCES = "sahib-references-view";

export class ReferencesView extends ItemView {
    plugin: SahibPlugin;
    quranData: QuranData;

    constructor(leaf: WorkspaceLeaf, plugin: SahibPlugin, quranData: QuranData) {
        super(leaf);
        this.plugin = plugin;
        this.quranData = quranData;
    }

    getViewType() {
        return VIEW_TYPE_REFERENCES;
    }

    getDisplayText() {
        return "Quran References";
    }

    getIcon() {
        return "list";
    }

    async onOpen() {
        this.render();
    }

    async render() {
        const container = this.containerEl.children[1] as HTMLElement;
        container.empty();
        container.addClass('sahib-deeper-look'); // Reuse layout styles

        const activeFile = this.app.workspace.getActiveFile();
        if (!activeFile) {
            container.createEl('div', { text: 'No active note.', cls: 'sahib-no-references' });
            return;
        }

        container.createEl('h3', { text: 'References in this Note' });

        const content = await this.app.vault.read(activeFile);
        const references = this.parseReferences(content);

        if (references.length === 0) {
            container.createEl('div', { text: 'No Quran references found.', cls: 'sahib-no-references' });
            return;
        }

        const listEl = container.createDiv({ cls: 'sahib-sidebar-list' });

        // Filter for unique references for the bibliography look
        const uniqueRefs = Array.from(new Set(references.map(r => `${r.surah}:${r.ayah}`)))
            .map(id => {
                const [surah, ayah] = id.split(':').map(Number);
                return { surah, ayah, raw: `(Q${surah}:${ayah})` };
            });

        uniqueRefs.forEach(ref => {
            const chapter = this.quranData.getChapters().find(c => c.id === ref.surah);
            const surahName = chapter ? chapter.name : `Surah ${ref.surah}`;
            const displayText = `${surahName} (Q${ref.surah}:${ref.ayah})`;

            const item = listEl.createDiv({ cls: 'sahib-sidebar-item', text: displayText });
            item.onClickEvent(() => {
                const leaves = this.app.workspace.getLeavesOfType("markdown");
                const leaf = leaves.find(l => (l.view as MarkdownView).file === activeFile);
                if (leaf && leaf.view instanceof MarkdownView) {
                    const editor = leaf.view.editor;
                    const line = this.findLineInContent(content, ref.raw);
                    if (line !== -1) {
                        this.app.workspace.setActiveLeaf(leaf, { focus: true });
                        editor.setCursor({ line, ch: 0 });
                        editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
                    }
                }
            });
        });

        const footer = container.createDiv({ cls: 'sahib-sidebar-footer' });
        footer.style.marginTop = '20px';
        footer.style.padding = '10px';
        footer.style.borderTop = '1px solid var(--background-modifier-border)';

        const copyBtn = footer.createEl('button', { text: 'Copy Bibliography', cls: 'mod-cta' });
        copyBtn.style.width = '100%';
        copyBtn.onClickEvent(() => {
            const biblio = uniqueRefs.map(ref => {
                const chapter = this.quranData.getChapters().find(c => c.id === ref.surah);
                const surahName = chapter ? chapter.name : `Surah ${ref.surah}`;
                return `${surahName} (Q${ref.surah}:${ref.ayah})`;
            }).join('\n');
            navigator.clipboard.writeText(biblio);
            new Notice('Copied to clipboard!');
        });
    }

    parseReferences(content: string) {
        // Regex to find (QX:Y) patterns
        const regex = /\(Q(\d+):(\d+)\)/g;
        const matches = [];
        let match;
        while ((match = regex.exec(content)) !== null) {
            matches.push({
                surah: parseInt(match[1]),
                ayah: parseInt(match[2]),
                raw: match[0]
            });
        }
        return matches;
    }

    findLineInContent(content: string, searchText: string): number {
        const lines = content.split('\n');
        return lines.findIndex(line => line.includes(searchText));
    }
}
