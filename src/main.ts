import { Plugin, Editor, requestUrl, ItemView, WorkspaceLeaf, Setting, MarkdownView, Notice, App, Modal, TFile, MarkdownPostProcessorContext } from 'obsidian';
import { QuranData, Ayah } from './data_loader';
import { AyahSuggestModal } from './AyahSuggestModal';
import { ChapterSuggestModal, AyahBrowseModal } from './BrowseModals';
import { SahibSettings, DEFAULT_SETTINGS, SahibSettingTab, ARABIC_FONTS } from './Settings';
import { DailyAyahModal } from './DailyAyahModal';
import { DeeperLookView, VIEW_TYPE_DEEPER_LOOK } from './DeeperLookView';
import { ReferencesView, VIEW_TYPE_REFERENCES } from './ReferencesView';

// @ts-ignore
// Default fallback data is no longer bundled to keep plugin size small.
// Data is downloaded and cached on first use.

import { AyahSuggest } from './AyahSuggest';
import { createInlineCitationExtension } from './InlineCitationExtension';
import { HadithSuggest } from './HadithSuggest';
import { HadithSuggestModal } from './HadithSuggestModal';
import {
    HadithData,
    Hadith,
    HadithCacheFile,
    HADITH_CACHE_VERSION,
    HADITH_COLLECTIONS,
    parseHadithDownload
} from './hadith_data';
import {
    HadithCalloutOptions,
    buildHadithCallout,
    hadithInTextCitation,
    hadithParenthetical
} from './hadith_format';
import { createCitationRegex, parseCitation, isValidSlug } from './citations';

export default class SahibPlugin extends Plugin {
    settings!: SahibSettings;
    private quranData!: QuranData;
    private citationMap: Map<string, string[]> = new Map(); // key: "surah:ayah", value: list of file paths
    private popoverEl: HTMLElement | null = null;
    private popoverTimeout: any = null;

    hadithData!: HadithData;
    private hadithLoading: Map<string, Promise<boolean>> = new Map();
    private hadithFailed: Set<string> = new Set();
    private hadithNoCollectionsNoticeShown = false;

    async updateCitationMap() {
        this.citationMap.clear();
        const files = this.app.vault.getMarkdownFiles();

        for (const file of files) {
            try {
                const content = await this.app.vault.cachedRead(file);
                // Regex to find (Q1:1), (Q114:6), (abudawud:2080), etc.
                const regex = createCitationRegex(this.getCitationSlugs());
                let match;
                while ((match = regex.exec(content)) !== null) {
                    const key = parseCitation(match).key;

                    if (!this.citationMap.has(key)) {
                        this.citationMap.set(key, []);
                    }
                    const paths = this.citationMap.get(key)!;
                    if (!paths.includes(file.path)) {
                        paths.push(file.path);
                    }
                }
            } catch (e) {
                console.error("Failed to read file for citation scan", file.path, e);
            }
        }
    }

    addInlineCitationTooltips(element: HTMLElement, context: MarkdownPostProcessorContext) {
        // Find text nodes that look like (Q19:30) or (abudawud:2080)
        const regex = createCitationRegex(this.getCitationSlugs());

        // Skip processing if inside a code block
        if (element.querySelector('code')) return;

        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
        let node;
        const nodesToReplace: { node: Text, matches: RegExpExecArray[] }[] = [];

        while (node = walker.nextNode() as Text) {
            // Check if node is inside a quran callout title (handled by badge) or code
            if (node.parentElement?.closest('code, .callout-title-inner, .sahib-inline-citation')) continue;

            let match;
            const matches: RegExpExecArray[] = [];
            while ((match = regex.exec(node.nodeValue || "")) !== null) {
                matches.push(match);
            }
            if (matches.length > 0) {
                nodesToReplace.push({ node, matches });
            }
        }

        for (const { node, matches } of nodesToReplace) {
            const fragment = document.createDocumentFragment();
            let lastIdx = 0;
            const text = node.nodeValue || "";

            for (const match of matches) {
                // Preceding text
                fragment.appendChild(document.createTextNode(text.substring(lastIdx, match.index)));

                // The citation span
                const parsed = parseCitation(match);
                const span = document.createElement('span');
                span.classList.add('sahib-inline-citation');
                span.textContent = match[0];
                if (parsed.type === 'quran') {
                    span.setAttribute('data-surah', parsed.surah.toString());
                    span.setAttribute('data-ayah', parsed.ayah.toString());
                } else {
                    span.setAttribute('data-hadith', parsed.key);
                }

                fragment.appendChild(span);
                lastIdx = match.index + match[0].length;
            }

            // Remaining text
            fragment.appendChild(document.createTextNode(text.substring(lastIdx)));
            node.parentNode?.replaceChild(fragment, node);
        }
    }

    showPopover(target: HTMLElement, ayah: Ayah, mentions: number) {
        if (this.popoverTimeout) clearTimeout(this.popoverTimeout);

        if (this.popoverEl) {
            this.popoverEl.remove();
        }

        this.popoverEl = document.body.createDiv({ cls: 'sahib-popover' });

        const header = this.popoverEl.createDiv({ cls: 'sahib-popover-header' });
        header.createSpan({ text: `${ayah.surah_name}`, cls: 'sahib-popover-surah' });
        header.createSpan({ text: ` (Q${ayah.surah}:${ayah.ayah})`, cls: 'sahib-popover-ref' });

        const content = this.popoverEl.createDiv({ cls: 'sahib-popover-content' });
        content.createDiv({ text: ayah.text_ar, cls: 'sahib-popover-ar', attr: { dir: 'rtl' } });

        if (this.settings.includeTranslationByDefault) {
            content.createDiv({ text: ayah.text_en, cls: 'sahib-popover-en' });
        }

        const footer = this.popoverEl.createDiv({ cls: 'sahib-popover-footer' });

        // Mentions count
        footer.createSpan({ text: `Mentioned in ${mentions} notes`, cls: 'sahib-popover-mentions' });

        // Flex spacer (not needed with space-between)
        // const spacer = footer.createSpan({ cls: 'sahib-popover-spacer' });
        // spacer.style.flex = '1';

        // Reflect Button
        const reflectBtn = footer.createEl('button', { text: 'Reflect', cls: 'sahib-reflect-btn mod-cta' });
        reflectBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.createReflectionNote(ayah);
            this.hidePopover();
        });

        // Search action on footer click (except button)
        footer.addEventListener('click', (e) => {
            // Only trigger search if clicking the mentions text or the footer background (but usually the text is the clickable target in this design)
            if ((e.target as HTMLElement).hasClass('sahib-popover-mentions')) {
                e.stopPropagation();
                const query = `"(Q${ayah.surah}:${ayah.ayah})"`;
                (this.app as any).internalPlugins.getPluginById("global-search").instance.openGlobalSearch(query);
            }
        });

        // Position popover
        const rect = target.getBoundingClientRect();
        const popoverRect = this.popoverEl.getBoundingClientRect();

        let top = rect.bottom + 8;
        let left = rect.left + (rect.width / 2) - (popoverRect.width / 2);

        // Keep on screen
        if (left < 10) left = 10;
        if (left + popoverRect.width > window.innerWidth - 10) {
            left = window.innerWidth - popoverRect.width - 10;
        }
        if (top + popoverRect.height > window.innerHeight - 10) {
            top = rect.top - popoverRect.height - 8;
        }

        this.popoverEl.style.top = `${top}px`;
        this.popoverEl.style.left = `${left}px`;

        // Add listeners to popover itself so it doesn't vanish if mouse moves over it
        this.popoverEl.addEventListener('mouseenter', () => {
            if (this.popoverTimeout) clearTimeout(this.popoverTimeout);
        });
        this.popoverEl.addEventListener('mouseleave', () => {
            this.hidePopover();
        });
    }

    public async createReflectionNote(ayah: Ayah) {
        const folderPath = this.settings.reflectionsPath || 'Reflections';
        await this.ensureFolderExists(folderPath);

        // Sanitize filename
        const safeSurahName = ayah.surah_name.replace(/[/\\?%*:|"<>]/g, '-');
        const filename = `${safeSurahName} (Q${ayah.surah}-${ayah.ayah}).md`;
        // Ensure folder path doesn't end with slash, though ensureFolderExists handles creation
        const normalizedPath = folderPath.endsWith('/') ? folderPath : folderPath + '/';
        const filePath = `${normalizedPath}${filename}`;

        const file = this.app.vault.getAbstractFileByPath(filePath);

        if (!file) {
            const content = `---
aliases:
  - "(Q${ayah.surah}:${ayah.ayah})"
  - "${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})"
---

> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})
> ${ayah.text_ar}
> 
> ${ayah.text_en}

## Reflections

`;
            try {
                const newFile = await this.app.vault.create(filePath, content);
                await this.app.workspace.getLeaf(true).openFile(newFile);
                new Notice(`Created reflection note: ${filename}`);
            } catch (e) {
                new Notice("Failed to create reflection note.");
                console.error(e);
            }
        } else {
            if (file instanceof TFile) {
                await this.app.workspace.getLeaf(true).openFile(file);
                new Notice(`Opened existing reflection: ${filename}`);
            }
        }
    }

    hidePopover() {
        this.popoverTimeout = setTimeout(() => {
            if (this.popoverEl) {
                this.popoverEl.addClass('sahib-popover-fadeout');
                setTimeout(() => {
                    if (this.popoverEl) {
                        this.popoverEl.remove();
                        this.popoverEl = null;
                    }
                }, 200);
            }
        }, 150);
    }

    addCitationBadges(element: HTMLElement, context: MarkdownPostProcessorContext) {
        const quranCallouts = element.querySelectorAll('.callout[data-callout="quran"], .callout[data-callout="hadith"]');
        quranCallouts.forEach((node: Element) => {
            const callout = node as HTMLElement;
            const titleEl = callout.querySelector('.callout-title-inner');
            if (!titleEl) return;

            // Extract (QX:Y) or (collection:N) from title
            const match = createCitationRegex(this.getCitationSlugs()).exec(titleEl.textContent || '');
            if (!match) return;
            const parsed = parseCitation(match);

            const key = parsed.key;
            const citations = this.citationMap.get(key) || [];
            const count = citations.length;

            if (count > 0) {
                // Remove existing badge if any (re-processing)
                const existing = callout.querySelector('.sahib-mention-badge');
                if (existing) existing.remove();

                const badge = callout.createDiv({ cls: 'sahib-mention-badge', text: `${count}` });

                // Truncate path for tooltip
                const fileNames = citations.map(p => {
                    const parts = p.split('/');
                    return parts[parts.length - 1].replace('.md', '');
                });

                badge.setAttr('title', `Mentioned in ${count} notes:\n${fileNames.join(', ')}`);

                badge.onClickEvent((e) => {
                    e.stopPropagation();
                    // Open search with the reference
                    const query = `"${parsed.raw}"`;
                    (this.app as any).internalPlugins.getPluginById("global-search").instance.openGlobalSearch(query);
                });
            }
        });
    }

    // ---------------------------------------------------------------------
    // Hadith support (data: hadithunlocked.com, citation key: "collection:number")
    // ---------------------------------------------------------------------

    getCustomHadithSlugs(): string[] {
        return (this.settings.hadithCustomSlugs || '')
            .split(/[\s,]+/)
            .map(s => s.trim().toLowerCase())
            .filter(s => s.length > 0 && isValidSlug(s));
    }

    /** Collection keys that count as citations, e.g. "abudawud" in (abudawud:2080). */
    getCitationSlugs(): string[] {
        return Array.from(new Set([...HADITH_COLLECTIONS.map(c => c.slug), ...this.getCustomHadithSlugs()]));
    }

    /** Collections that are preloaded and searched by text. */
    getEnabledHadithSlugs(): string[] {
        return Array.from(new Set([...(this.settings.hadithCollections || []), ...this.getCustomHadithSlugs()]));
    }

    getHadithCalloutOptions(includeTranslation: boolean): HadithCalloutOptions {
        return {
            includeTranslation,
            includeGrade: this.settings.includeHadithGrade,
            includeIsnad: this.settings.includeHadithIsnad
        };
    }

    registerCustomHadithCollections() {
        for (const slug of this.getCustomHadithSlugs()) {
            this.hadithData.registerCollection({ slug, name: slug, short: slug });
        }
    }

    async loadEnabledHadithCollections() {
        this.registerCustomHadithCollections();
        // One at a time, to keep requests to the site gentle.
        for (const slug of this.getEnabledHadithSlugs()) {
            await this.ensureHadithCollection(slug);
        }
    }

    async refreshHadithCollections() {
        this.hadithFailed.clear();
        await this.loadEnabledHadithCollections();
        await this.updateCitationMap();
    }

    /** Loads a collection from the vault cache, downloading it once if needed. */
    async ensureHadithCollection(slug: string, retry = false): Promise<boolean> {
        if (this.hadithData.isLoaded(slug)) return true;
        if (!isValidSlug(slug)) return false;

        if (retry) this.hadithFailed.delete(slug);
        if (this.hadithFailed.has(slug)) return false;

        let pending = this.hadithLoading.get(slug);
        if (!pending) {
            pending = this.loadHadithCollection(slug).finally(() => this.hadithLoading.delete(slug));
            this.hadithLoading.set(slug, pending);
        }
        return pending;
    }

    private async loadHadithCollection(slug: string): Promise<boolean> {
        const dir = '.obsidian/plugins/sahib/data/hadith';
        const cachePath = `${dir}/${slug}.json`;
        const label = this.hadithData.getCollectionInfo(slug)?.name || slug;

        try {
            await this.ensureFolderExists(dir);

            if (await this.app.vault.adapter.exists(cachePath)) {
                try {
                    const cached = JSON.parse(await this.app.vault.adapter.read(cachePath)) as HadithCacheFile;
                    if (cached && cached.v === HADITH_CACHE_VERSION && Array.isArray(cached.entries)) {
                        this.hadithData.addCollection(slug, cached.name, cached.entries);
                        return true;
                    }
                } catch (e) {
                    console.warn(`Sahib: hadith cache for ${slug} is unreadable, downloading again.`, e);
                }
            }

            // The site publishes one complete JSON download per book; we use that
            // (once per collection) rather than fetching individual pages.
            new Notice(`Sahib: downloading ${label} from hadithunlocked.com (one-time download)...`);
            const response = await requestUrl({
                url: `https://hadithunlocked.com/api/v1/books/${slug}/download.json`
            });

            const parsed = parseHadithDownload(response.json);
            if (!parsed) throw new Error('Unexpected data format');

            const cacheFile: HadithCacheFile = {
                v: HADITH_CACHE_VERSION,
                slug,
                name: parsed.name,
                entries: parsed.entries
            };
            try {
                await this.app.vault.adapter.write(cachePath, JSON.stringify(cacheFile));
            } catch (e) {
                console.warn(`Sahib: couldn't cache hadith collection ${slug}`, e);
            }

            this.hadithData.addCollection(slug, parsed.name, parsed.entries);
            new Notice(`Sahib: ${label} is ready (${parsed.entries.length} hadith).`);
            return true;
        } catch (e) {
            console.error(`Sahib: failed to load hadith collection "${slug}"`, e);
            this.hadithFailed.add(slug);
            new Notice(`Sahib: couldn't load hadith collection "${slug}". Check your connection, or the collection key in settings.`);
            return false;
        }
    }

    /**
     * Finds hadith for the suggester and the command modal.
     *  - "abudawud:2080", "abudawud 2080", "abu dawud 2080" -> direct key lookup
     *    (downloads the collection on first use)
     *  - anything else -> text search over the enabled, loaded collections
     */
    async findHadith(rawQuery: string, limit: number): Promise<Hadith[]> {
        const query = rawQuery.trim();
        if (!query) return [];

        const keyMatch = query.match(/^(.*?[A-Za-z].*?)\s*[:\s]\s*(\d+(?:\.\d+)?)$/);
        if (keyMatch) {
            const results: Hadith[] = [];
            for (const slug of this.hadithData.resolveCollections(keyMatch[1]).slice(0, 3)) {
                if (!(await this.ensureHadithCollection(slug))) continue;
                const hadith = this.hadithData.get(slug, keyMatch[2]);
                if (hadith) results.push(hadith);
            }
            if (results.length > 0) return results.slice(0, limit);
        }

        const enabled = this.getEnabledHadithSlugs();
        if (!enabled.some(slug => this.hadithData.isLoaded(slug))) {
            if (!this.hadithNoCollectionsNoticeShown) {
                this.hadithNoCollectionsNoticeShown = true;
                new Notice('Sahib: no hadith collections are loaded yet. Type a key like abudawud:2080, or enable collections in Sahib settings.');
            }
            return [];
        }

        return this.hadithData.search(query, enabled, limit);
    }

    insertHadith(editor: Editor, hadith: Hadith, includeTranslation: boolean) {
        editor.replaceSelection(buildHadithCallout(hadith, this.getHadithCalloutOptions(includeTranslation)));
    }

    insertHadithInTextCitation(editor: Editor, hadith: Hadith) {
        editor.replaceSelection(hadithInTextCitation(hadith));
    }

    insertHadithParentheticalCitation(editor: Editor, hadith: Hadith) {
        editor.replaceSelection(hadithParenthetical(hadith));
    }

    handleHadithHover(citationEl: HTMLElement, key: string) {
        const sep = key.indexOf(':');
        if (sep === -1) return;
        const slug = key.substring(0, sep);
        const number = key.substring(sep + 1);

        const show = () => {
            const hadith = this.hadithData.get(slug, number);
            if (!hadith) return;
            const mentions = this.citationMap.get(hadith.id)?.length || 0;
            this.showHadithPopover(citationEl, hadith, mentions);
        };

        if (this.hadithData.isLoaded(slug)) {
            show();
            return;
        }

        // Not in memory yet: load from the cache (or download once), then show
        // the popover if the pointer is still over the citation.
        void this.ensureHadithCollection(slug).then(ok => {
            if (ok && citationEl.isConnected && citationEl.matches(':hover')) show();
        });
    }

    showHadithPopover(target: HTMLElement, hadith: Hadith, mentions: number) {
        if (this.popoverTimeout) clearTimeout(this.popoverTimeout);

        if (this.popoverEl) {
            this.popoverEl.remove();
        }

        this.popoverEl = document.body.createDiv({ cls: 'sahib-popover sahib-hadith-popover' });

        const header = this.popoverEl.createDiv({ cls: 'sahib-popover-header' });
        header.createSpan({ text: hadith.collection_name, cls: 'sahib-popover-surah' });
        header.createSpan({ text: ` (${hadith.id})`, cls: 'sahib-popover-ref' });

        const content = this.popoverEl.createDiv({ cls: 'sahib-popover-content' });
        if (hadith.text_ar) {
            content.createDiv({ text: hadith.text_ar, cls: 'sahib-popover-ar sahib-hadith-ar', attr: { dir: 'rtl' } });
        }
        if (this.settings.includeHadithTranslationByDefault && hadith.text_en) {
            content.createDiv({ text: hadith.text_en, cls: 'sahib-popover-en' });
        }
        if (this.settings.includeHadithGrade && hadith.grade) {
            content.createDiv({ text: `Grade: ${hadith.grade}`, cls: 'sahib-popover-grade' });
        }

        const footer = this.popoverEl.createDiv({ cls: 'sahib-popover-footer' });
        footer.createSpan({ text: `Mentioned in ${mentions} notes`, cls: 'sahib-popover-mentions' });

        const reflectBtn = footer.createEl('button', { text: 'Reflect', cls: 'sahib-reflect-btn mod-cta' });
        reflectBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.createHadithReflectionNote(hadith);
            this.hidePopover();
        });

        footer.addEventListener('click', (e) => {
            if ((e.target as HTMLElement).hasClass('sahib-popover-mentions')) {
                e.stopPropagation();
                const query = `"(${hadith.id})"`;
                (this.app as any).internalPlugins.getPluginById("global-search").instance.openGlobalSearch(query);
            }
        });

        // Position popover
        const rect = target.getBoundingClientRect();
        const popoverRect = this.popoverEl.getBoundingClientRect();

        let top = rect.bottom + 8;
        let left = rect.left + (rect.width / 2) - (popoverRect.width / 2);

        if (left < 10) left = 10;
        if (left + popoverRect.width > window.innerWidth - 10) {
            left = window.innerWidth - popoverRect.width - 10;
        }
        if (top + popoverRect.height > window.innerHeight - 10) {
            top = rect.top - popoverRect.height - 8;
        }

        this.popoverEl.style.top = `${top}px`;
        this.popoverEl.style.left = `${left}px`;

        this.popoverEl.addEventListener('mouseenter', () => {
            if (this.popoverTimeout) clearTimeout(this.popoverTimeout);
        });
        this.popoverEl.addEventListener('mouseleave', () => {
            this.hidePopover();
        });
    }

    public async createHadithReflectionNote(hadith: Hadith) {
        const folderPath = this.settings.reflectionsPath || 'Reflections';
        await this.ensureFolderExists(folderPath);

        // Sanitize filename
        const safeName = hadith.collection_name.replace(/[/\\?%*:|"<>]/g, '-');
        const filename = `${safeName} (${hadith.collection}-${hadith.number}).md`;
        const normalizedPath = folderPath.endsWith('/') ? folderPath : folderPath + '/';
        const filePath = `${normalizedPath}${filename}`;

        const file = this.app.vault.getAbstractFileByPath(filePath);

        if (!file) {
            const callout = buildHadithCallout(hadith, { includeTranslation: true, includeGrade: true, includeIsnad: false });
            const content = `---
aliases:
  - "(${hadith.id})"
  - "${hadith.collection_name} (${hadith.id})"
---

${callout}
Source: [Hadith Unlocked](https://hadithunlocked.com/${hadith.collection})

## Reflections

`;
            try {
                const newFile = await this.app.vault.create(filePath, content);
                await this.app.workspace.getLeaf(true).openFile(newFile);
                new Notice(`Created reflection note: ${filename}`);
            } catch (e) {
                new Notice("Failed to create reflection note.");
                console.error(e);
            }
        } else {
            if (file instanceof TFile) {
                await this.app.workspace.getLeaf(true).openFile(file);
                new Notice(`Opened existing reflection: ${filename}`);
            }
        }
    }

    async onload() {
        console.log('Loading Sahib Quran Plugin...');

        await this.loadSettings();

        this.hadithData = new HadithData();
        this.registerCustomHadithCollections();

        this.quranData = new QuranData();
        await this.reloadQuranData();
        this.applyArabicFont();

        this.registerView(
            VIEW_TYPE_DEEPER_LOOK,
            (leaf) => new DeeperLookView(leaf, this, this.quranData)
        );

        this.registerView(
            VIEW_TYPE_REFERENCES,
            (leaf) => new ReferencesView(leaf, this, this.quranData)
        );

        // Registered before the Ayah suggester so "@@@" is claimed by Hadith search
        this.registerEditorSuggest(new HadithSuggest(this.app, this));
        this.registerEditorSuggest(new AyahSuggest(this.app, this, this.quranData));

        // Registry for callout badges
        this.registerMarkdownPostProcessor((element, context) => {
            this.addCitationBadges(element, context);
            this.addInlineCitationTooltips(element, context);
        });

        // Scan vault for citations, and preload the enabled hadith collections
        this.app.workspace.onLayoutReady(() => {
            this.updateCitationMap();
            void this.loadEnabledHadithCollections();
        });

        // Update citations on file change - debounce might be better but let's start simple
        this.registerEvent(this.app.vault.on('modify', () => {
            this.updateCitationMap();
        }));

        this.addSettingTab(new SahibSettingTab(this.app, this));

        // Show Daily Ayah if enabled
        this.app.workspace.onLayoutReady(async () => {
            if (this.settings.showDailyAyah) {
                const today = new Date().toDateString();
                if (this.settings.lastDailyAyahDate !== today) {
                    this.showDailyAyah();
                    this.settings.lastDailyAyahDate = today;
                    await this.saveSettings();
                }
            }
        });

        this.addCommand({
            id: 'insert-quran-ayah',
            name: 'Insert Quran Ayah',
            editorCallback: (editor: Editor) => {
                new AyahSuggestModal(this.app, this, this.quranData, (ayah) => {
                    this.insertAyah(editor, ayah, true);
                }).open();
            }
        });

        this.addCommand({
            id: 'insert-quran-ayah-ar',
            name: 'Insert Quran Ayah (Arabic Only)',
            editorCallback: (editor: Editor) => {
                new AyahSuggestModal(this.app, this, this.quranData, (ayah) => {
                    this.insertAyah(editor, ayah, false);
                }).open();
            }
        });

        this.addCommand({
            id: 'insert-hadith',
            name: 'Insert Hadith',
            editorCallback: (editor: Editor) => {
                new HadithSuggestModal(this.app, this, (hadith) => {
                    this.insertHadith(editor, hadith, true);
                }).open();
            }
        });

        this.addCommand({
            id: 'insert-hadith-ar',
            name: 'Insert Hadith (Arabic Only)',
            editorCallback: (editor: Editor) => {
                new HadithSuggestModal(this.app, this, (hadith) => {
                    this.insertHadith(editor, hadith, false);
                }).open();
            }
        });

        this.addCommand({
            id: 'insert-hadith-citation-in-text',
            name: 'Insert Hadith Citation (In-text)',
            editorCallback: (editor: Editor) => {
                new HadithSuggestModal(this.app, this, (hadith) => {
                    this.insertHadithInTextCitation(editor, hadith);
                }).open();
            }
        });

        this.addCommand({
            id: 'insert-hadith-citation-parenthetical',
            name: 'Insert Hadith Citation (Parenthetical)',
            editorCallback: (editor: Editor) => {
                new HadithSuggestModal(this.app, this, (hadith) => {
                    this.insertHadithParentheticalCitation(editor, hadith);
                }).open();
            }
        });

        this.addCommand({
            id: 'reload-quran-data',
            name: 'Reload Quran Data',
            callback: async () => {
                await this.reloadQuranData();
                new Notice("Sahib: Quran data reload finished.");
            }
        });

        this.addCommand({
            id: 'browse-quran',
            name: 'Browse Quran',
            editorCallback: (editor: Editor) => {
                this.openChapterModal(editor);
            }
        });

        this.addCommand({
            id: 'daily-quran-ayah',
            name: 'Show Daily Ayah',
            callback: () => {
                this.showDailyAyah();
            }
        });

        this.addCommand({
            id: 'activate-deeper-look',
            name: 'Deeper Look',
            callback: () => {
                this.activateView(VIEW_TYPE_DEEPER_LOOK);
            }
        });

        this.addCommand({
            id: 'open-references-sidebar',
            name: 'Open Quran & Hadith References Sidebar',
            callback: () => {
                this.activateView(VIEW_TYPE_REFERENCES);
            }
        });

        // Register Live Preview extension
        this.registerEditorExtension(createInlineCitationExtension(() => this.getCitationSlugs()));

        // Global Event Delegation for Popovers (Handles both modes)
        this.registerDomEvent(document.body, 'mouseover', (evt: MouseEvent) => {
            const target = evt.target as HTMLElement;
            const citationEl = target.closest('.sahib-inline-citation') as HTMLElement;
            if (citationEl) {
                const hadithKey = citationEl.getAttribute('data-hadith');
                if (hadithKey) {
                    this.handleHadithHover(citationEl, hadithKey);
                    return;
                }

                const surah = parseInt(citationEl.getAttribute('data-surah') || "");
                const ayah = parseInt(citationEl.getAttribute('data-ayah') || "");
                if (surah && ayah) {
                    const ayahData = this.quranData.getAyah(surah, ayah);
                    const mentions = this.citationMap.get(`${surah}:${ayah}`)?.length || 0;
                    if (ayahData) {
                        this.showPopover(citationEl, ayahData, mentions);
                    }
                }
            }
        });

        this.registerDomEvent(document.body, 'mouseout', (evt: MouseEvent) => {
            const target = evt.target as HTMLElement;
            if (target.closest('.sahib-inline-citation')) {
                this.hidePopover();
            }
        });

        this.registerDomEvent(document.body, 'click', (evt: MouseEvent) => {
            const target = evt.target as HTMLElement;
            const citationEl = target.closest('.sahib-inline-citation') as HTMLElement;
            if (citationEl) {
                const hadithKey = citationEl.getAttribute('data-hadith');
                if (hadithKey) {
                    evt.stopPropagation();
                    (this.app as any).internalPlugins.getPluginById("global-search").instance.openGlobalSearch(`"(${hadithKey})"`);
                    return;
                }

                const surah = citationEl.getAttribute('data-surah');
                const ayah = citationEl.getAttribute('data-ayah');
                if (surah && ayah) {
                    evt.stopPropagation();
                    const query = `"(Q${surah}:${ayah})"`;
                    (this.app as any).internalPlugins.getPluginById("global-search").instance.openGlobalSearch(query);
                }
            }
        });

        this.registerEvent(this.app.workspace.on('active-leaf-change', () => {
            this.updateSidebars();
        }));

        this.registerEvent(this.app.workspace.on('editor-change', () => {
            this.updateSidebarsDebounced();
        }));
    }

    private updateSidebarsDebounced = this.debounce(() => this.updateSidebars(), 1000);

    private updateSidebars() {
        this.app.workspace.getLeavesOfType(VIEW_TYPE_DEEPER_LOOK).forEach(leaf => {
            if (leaf.view instanceof DeeperLookView) leaf.view.render();
        });
        this.app.workspace.getLeavesOfType(VIEW_TYPE_REFERENCES).forEach(leaf => {
            if (leaf.view instanceof ReferencesView) leaf.view.render();
        });
    }

    private debounce(func: Function, wait: number) {
        let timeout: any;
        return (...args: any[]) => {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), wait);
        };
    }

    async activateView(viewType: string = VIEW_TYPE_DEEPER_LOOK) {
        const { workspace } = this.app;

        let leaf = workspace.getLeavesOfType(viewType)[0];

        if (!leaf) {
            const rightLeaf = workspace.getRightLeaf(false);
            if (rightLeaf) {
                await rightLeaf.setViewState({
                    type: viewType,
                    active: true,
                });
                leaf = rightLeaf;
            }
        }

        if (leaf) {
            workspace.revealLeaf(leaf);
        }
    }

    openChapterModal(editor: Editor) {
        new ChapterSuggestModal(this.app, this, this.quranData, (chapter) => {
            new AyahBrowseModal(this.app, this, this.quranData, chapter.id, chapter.name,
                (ayah) => {
                    this.insertAyah(editor, ayah, true);
                },
                () => {
                    this.openChapterModal(editor);
                }
            ).open();
        }).open();
    }

    async reloadQuranData() {
        let enData: any = null;
        let arData: any = null;

        await this.ensureFolderExists('.obsidian/plugins/sahib/data');

        // Helper to load or fetch
        const loadOrFetch = async (id: string, type: 'editions' | 'quran') => {
            const cachePath = `.obsidian/plugins/sahib/data/${id}.json`;
            try {
                const exists = await this.app.vault.adapter.exists(cachePath);
                if (exists) {
                    console.log(`Loading ${id} from cache...`);
                    const data = await this.app.vault.adapter.read(cachePath);
                    return JSON.parse(data);
                } else {
                    // Every edition (Arabic text included) lives under /editions/<id>.
                    // There is no /quran/ folder in the API. The docs recommend a .min.json / CDN fallback.
                    const urls = [
                        `https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/${id}.json`,
                        `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${id}.json`,
                        `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${id}.min.json`
                    ];
                    for (const url of urls) {
                        try {
                            console.log(`Fetching ${id} from ${url}...`);
                            const response = await requestUrl(url);
                            if (response.status === 200 && response.json && response.json.quran) {
                                await this.app.vault.adapter.write(cachePath, JSON.stringify(response.json));
                                return response.json;
                            }
                        } catch (e) {
                            console.warn(`Sahib: ${url} failed`, e);
                        }
                    }
                }
            } catch (e) {
                console.error(`Failed to load or fetch ${id} (${type})`, e);
            }
            return null;
        };

        enData = await loadOrFetch(this.settings.translationId, 'editions');
        arData = await loadOrFetch(this.settings.arabicScript, 'quran');

        if (enData && arData) {
            try {
                await this.quranData.loadData(enData, arData);
            } catch (e) {
                console.error("Sahib: failed to parse Quran data", e);
                new Notice("Sahib: Quran data couldn't be read. Delete the files in .obsidian/plugins/sahib/data (not the hadith folder) and run 'Reload Quran Data'.");
                return;
            }
            console.log("Quran data loaded successfully.");

            // Refresh views
            this.app.workspace.getLeavesOfType(VIEW_TYPE_DEEPER_LOOK).forEach(leaf => {
                if (leaf.view instanceof DeeperLookView) {
                    leaf.view.render();
                }
            });

            this.app.workspace.getLeavesOfType(VIEW_TYPE_REFERENCES).forEach(leaf => {
                if (leaf.view instanceof ReferencesView) {
                    leaf.view.render();
                }
            });
        } else {
            console.warn("Sahib: Quran data not loaded yet or failed. This will be retried on next setting change.");
            new Notice("Sahib: Quran data could not be loaded (no cache and the download failed). Check your connection and the developer console for details, then reload the plugin.");
        }
    }

    applyArabicFont() {
        const fontId = this.settings.arabicFont;
        const styleId = 'sahib-arabic-font-style';
        let styleEl = document.getElementById(styleId) as HTMLStyleElement;

        // Clean up if default or switching
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = styleId;
            document.head.appendChild(styleEl);
        }

        if (!fontId) {
            styleEl.textContent = '';
            return;
        }

        const fontDef = ARABIC_FONTS.find(f => f.id === fontId);
        if (!fontDef) return;

        // Shared Selectors
        const selectors = `
            .sahib-popover-ar, 
            .callout[data-callout="quran"] .callout-content p:nth-of-type(1),
            .cm-embed-block:has(.callout[data-callout="quran"]) .callout-content p:nth-of-type(1),
            .sahib-quran-text,
            .sahib-suggestion-arabic,
            .sahib-sidebar-ar,
            .sahib-ayah-arabic`;

        if (fontDef.type === 'google') {
            styleEl.textContent = `
                @import url('https://fonts.googleapis.com/css2?family=${fontDef.googleId}&display=swap');
                ${selectors} {
                    font-family: '${fontDef.name}', sans-serif !important;
                }
            `;
        } else {
            // CDN approach
            // Convert underscores to dashes for filename
            const fontFile = fontId.replace(/_/g, '-') + '.woff2';
            const fontUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/fonts/${fontFile}`;

            styleEl.textContent = `
                @font-face {
                    font-family: 'SahibArabicFont';
                    src: url('${fontUrl}') format('woff2');
                    font-display: swap;
                }
                ${selectors} {
                    font-family: 'SahibArabicFont', sans-serif !important;
                }
            `;
        }
    }

    insertAyah(editor: Editor, ayah: Ayah, includeTranslation: boolean) {
        let callout = `> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})\n> ${ayah.text_ar}\n`;
        if (includeTranslation) {
            callout += `> \n> ${ayah.text_en}\n`;
        }
        editor.replaceSelection(callout);
    }

    insertInTextCitation(editor: Editor, ayah: Ayah) {
        const citation = `Surah ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})`;
        editor.replaceSelection(citation);
    }

    insertParentheticalCitation(editor: Editor, ayah: Ayah) {
        const citation = `(Q${ayah.surah}:${ayah.ayah})`;
        editor.replaceSelection(citation);
    }

    insertHybridCitation(editor: Editor, ayah: Ayah) {
        const parenthetical = `(Q${ayah.surah}:${ayah.ayah})`;
        const callout = `\n\n> [!quran] ${ayah.surah_name} (Q${ayah.surah}:${ayah.ayah})\n> ${ayah.text_ar}\n`;

        // Insert parenthetical at cursor, then callout below
        editor.replaceSelection(parenthetical + callout);
    }

    async ensureFolderExists(path: string) {
        const parts = path.split('/');
        let currentPath = '';
        for (const part of parts) {
            currentPath += (currentPath ? '/' : '') + part;
            if (!(await this.app.vault.adapter.exists(currentPath))) {
                await this.app.vault.adapter.mkdir(currentPath);
            }
        }
    }

    showDailyAyah() {
        const chapters = this.quranData.getChapters();
        const randomChapter = chapters[Math.floor(Math.random() * chapters.length)];
        const ayahsInChapter = this.quranData.getAyahsBySurah(randomChapter.id);
        const randomAyah = ayahsInChapter[Math.floor(Math.random() * ayahsInChapter.length)];

        if (randomAyah) {
            new DailyAyahModal(this.app, this, randomAyah).open();
        }
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

        // The hadith trigger briefly defaulted to "@@@" and was saved to data.json;
        // move anyone still on that value to the new default.
        if (this.settings.hadithTrigger === '@@@') {
            this.settings.hadithTrigger = DEFAULT_SETTINGS.hadithTrigger;
            await this.saveSettings();
        }
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    updateStyles() {
        // Redundant after removing Arabic font setting, but kept for compatibility
    }

    onunload() {
        console.log('Unloading Sahib Quran Plugin');
    }
}
