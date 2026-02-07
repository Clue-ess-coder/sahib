import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import SahibPlugin from './main';

export interface SahibSettings {
    translationId: string;
    includeTranslationByDefault: boolean;
    showDailyAyah: boolean;
    lastDailyAyahDate: string;
    citationTrigger: string;
    arabicScript: string;
    arabicFont: string;
    reflectionsPath: string;
}

export const DEFAULT_SETTINGS: SahibSettings = {
    translationId: 'eng-mustafakhattaba',
    includeTranslationByDefault: true,
    showDailyAyah: true,
    lastDailyAyahDate: '',
    citationTrigger: '@@',
    arabicScript: 'ara-quranuthmanienc',
    arabicFont: 'hafs_uthmanic_v14_full',
    reflectionsPath: 'Reflections'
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
    }
}
