import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import SahibPlugin from './main';
import { HADITH_COLLECTIONS } from './hadith_data';

export interface SahibSettings {
    translationId: string;
    includeTranslationByDefault: boolean;
    showDailyAyah: boolean;
    lastDailyAyahDate: string;
    citationTrigger: string;
    arabicScript: string;
    arabicFont: string;
    reflectionsPath: string;
    hadithTrigger: string;
    hadithCollections: string[];
    hadithCustomSlugs: string;
    includeHadithTranslationByDefault: boolean;
    includeHadithGrade: boolean;
    includeHadithIsnad: boolean;
}

export const DEFAULT_SETTINGS: SahibSettings = {
    translationId: 'eng-mustafakhattaba',
    includeTranslationByDefault: true,
    showDailyAyah: true,
    lastDailyAyahDate: '',
    citationTrigger: '@@',
    arabicScript: 'ara-quranuthmanienc',
    arabicFont: 'hafs_uthmanic_v14_full',
    reflectionsPath: 'Reflections',
    hadithTrigger: '/;',
    hadithCollections: ['abudawud', 'nawawi40', 'riyad'],
    hadithCustomSlugs: '',
    includeHadithTranslationByDefault: true,
    includeHadithGrade: true,
    includeHadithIsnad: false
};

export const TRANSLATIONS = [
    { id: 'eng-mustafakhattaba', name: 'The Clear Quran (Dr. Mustafa Khattab)' },
    { id: 'eng-ummmuhammad', name: 'Sahih International (Umm Muhammad)' }
];

export const ARABIC_SCRIPTS = [
    { id: 'ara-quranuthmanienc', name: 'Uthmani (Standard)' },
    { id: 'ara-quranindopak', name: 'IndoPak' },
    { id: 'ara-quranwarsh', name: 'Warsh' },
    { id: 'ara-quransimple', name: 'Simple (No Tashkeel)' }
];

export const ARABIC_FONTS = [
    { id: '', name: 'Default (Obsidian)' },
    { id: 'hafs_uthmanic_v14_full', name: 'KFGQPC Uthmanic Script HAFS', type: 'cdn' },
    { id: 'amiri_quran', name: 'Amiri Quran', type: 'google', googleId: 'Amiri+Quran' },
    { id: 'reem_kufi', name: 'Reem Kufi', type: 'google', googleId: 'Reem+Kufi' },
    { id: 'kitab', name: 'Kitab', type: 'cdn' },
    { id: 'scheherazade_regular', name: 'Scheheraz ade New', type: 'google', googleId: 'Scheherazade+New' }
];

export class SahibSettingTab extends PluginSettingTab {
    plugin: SahibPlugin;

    constructor(app: App, plugin: SahibPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        containerEl.createEl('h2', { text: 'Sahib Quran Plugin Settings' });

        new Setting(containerEl)
            .setName('Translation')
            .setDesc('Select the English translation to use for search and display.')
            .addDropdown(dropdown => {
                TRANSLATIONS.forEach(t => dropdown.addOption(t.id, t.name));
                dropdown.setValue(this.plugin.settings.translationId);
                dropdown.onChange(async (value) => {
                    this.plugin.settings.translationId = value;
                    await this.plugin.saveSettings();
                    new Notice("Loading translation...");
                    await this.plugin.reloadQuranData();
                    new Notice("Translation updated!");
                });
            });

        new Setting(containerEl)
            .setName('Arabic Script (Qiraat)')
            .setDesc('Select the Arabic text style (changes spelling/stops).')
            .addDropdown(dropdown => {
                ARABIC_SCRIPTS.forEach(s => dropdown.addOption(s.id, s.name));
                dropdown.setValue(this.plugin.settings.arabicScript);
                dropdown.onChange(async (value) => {
                    this.plugin.settings.arabicScript = value;
                    await this.plugin.saveSettings();
                    new Notice("Loading script...");
                    await this.plugin.reloadQuranData();
                    new Notice("Script updated!");
                });
            });

        new Setting(containerEl)
            .setName('Arabic Font')
            .setDesc('Select the font for Arabic text (downloads on first use).')
            .addDropdown(dropdown => {
                ARABIC_FONTS.forEach(f => dropdown.addOption(f.id, f.name));
                dropdown.setValue(this.plugin.settings.arabicFont);
                dropdown.onChange(async (value) => {
                    this.plugin.settings.arabicFont = value;
                    await this.plugin.saveSettings();
                    (this.plugin as any).applyArabicFont();
                    new Notice("Font updated!");
                });
            });

        new Setting(containerEl)
            .setName('Include Translation by Default')
            .setDesc('When inserting an Ayah, include the English translation?')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.includeTranslationByDefault)
                .onChange(async (value) => {
                    this.plugin.settings.includeTranslationByDefault = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Reflections Folder')
            .setDesc('Folder where reflection notes will be created (e.g., "Reflections").')
            .addText(text => text
                .setPlaceholder('Reflections')
                .setValue(this.plugin.settings.reflectionsPath)
                .onChange(async (value) => {
                    this.plugin.settings.reflectionsPath = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Show Daily Ayah')
            .setDesc('Show a random Ayah on startup every day.')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.showDailyAyah)
                .onChange(async (value) => {
                    this.plugin.settings.showDailyAyah = value;
                    await this.plugin.saveSettings();
                }));
        new Setting(containerEl)
            .setName('Citation Trigger')
            .setDesc('Trigger for Ayah citation search (e.g., @@)')
            .addText(text => text
                .setPlaceholder('@@')
                .setValue(this.plugin.settings.citationTrigger)
                .onChange(async (value) => {
                    this.plugin.settings.citationTrigger = value;
                    await this.plugin.saveSettings();
                }));

        // ---------------------------------------------------------------
        // Hadith
        // ---------------------------------------------------------------
        containerEl.createEl('h2', { text: 'Sahib Hadith Settings' });
        containerEl.createEl('p', {
            text: 'Hadith text, translations and grades come from Hadith Unlocked (hadithunlocked.com). ' +
                'Each collection is downloaded once, using the site\'s own JSON download for that book, and cached in this plugin\'s data folder. ' +
                'Cite a hadith by its key: (collection:number), e.g. (abudawud:2080).',
            cls: 'setting-item-description'
        });

        new Setting(containerEl)
            .setName('Hadith Citation Trigger')
            .setDesc('Trigger for hadith search (e.g., /;). Type a key such as abudawud:2080, or search the English text. ' +
                'Prefix the query with + (in-text), - (parenthetical), ~ (citation + Arabic callout) or = (full callout).')
            .addText(text => text
                .setPlaceholder('/;')
                .setValue(this.plugin.settings.hadithTrigger)
                .onChange(async (value) => {
                    this.plugin.settings.hadithTrigger = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Include Hadith Translation by Default')
            .setDesc('When inserting a hadith callout, include the English translation?')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.includeHadithTranslationByDefault)
                .onChange(async (value) => {
                    this.plugin.settings.includeHadithTranslationByDefault = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Include Grade')
            .setDesc('Add the grading shown by Hadith Unlocked (when the collection provides one) to callouts.')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.includeHadithGrade)
                .onChange(async (value) => {
                    this.plugin.settings.includeHadithGrade = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Include Isnad (chain of narrators)')
            .setDesc('Add the chain of narrators to callouts. The Arabic chain goes before the Arabic text; the English chain goes on the last line.')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.includeHadithIsnad)
                .onChange(async (value) => {
                    this.plugin.settings.includeHadithIsnad = value;
                    await this.plugin.saveSettings();
                }));

        containerEl.createEl('h3', { text: 'Searchable collections' });
        containerEl.createEl('p', {
            text: 'Enabled collections are loaded at startup and included in text search. ' +
                'Any collection can still be cited and looked up by key (e.g. /;bukhari:1); it is downloaded the first time it is needed.',
            cls: 'setting-item-description'
        });

        HADITH_COLLECTIONS.forEach(collection => {
            new Setting(containerEl)
                .setName(collection.name)
                .setDesc(`Key: ${collection.slug}  -  e.g. (${collection.slug}:1)`)
                .addToggle(toggle => toggle
                    .setValue(this.plugin.settings.hadithCollections.includes(collection.slug))
                    .onChange(async (value) => {
                        const enabled = new Set(this.plugin.settings.hadithCollections);
                        if (value) enabled.add(collection.slug);
                        else enabled.delete(collection.slug);
                        this.plugin.settings.hadithCollections = Array.from(enabled);
                        await this.plugin.saveSettings();

                        if (value) {
                            await this.plugin.ensureHadithCollection(collection.slug, true);
                        }
                    }));
        });

        new Setting(containerEl)
            .setName('Additional collection keys')
            .setDesc('Comma-separated Hadith Unlocked book keys (the part after hadithunlocked.com/ in a book\'s address) ' +
                'to make citable and searchable. Applied when you leave this field; reload the plugin for Live Preview highlighting of new keys.')
            .addText(text => {
                text
                    .setPlaceholder('comma-separated keys')
                    .setValue(this.plugin.settings.hadithCustomSlugs)
                    .onChange(async (value) => {
                        this.plugin.settings.hadithCustomSlugs = value;
                        await this.plugin.saveSettings();
                    });
                text.inputEl.addEventListener('blur', () => {
                    void this.plugin.refreshHadithCollections();
                });
            });
    }
}
