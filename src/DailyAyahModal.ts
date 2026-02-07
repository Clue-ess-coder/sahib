import { App, Modal, Setting, Notice, TFile } from 'obsidian';
import SahibPlugin from './main';
import { Ayah } from './data_loader';

export class DailyAyahModal extends Modal {
    plugin: SahibPlugin;
    ayah: Ayah;

    constructor(app: App, plugin: SahibPlugin, ayah: Ayah) {
        super(app);
        this.plugin = plugin;
        this.ayah = ayah;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('sahib-daily-modal');

        contentEl.createEl('h2', { text: 'Ayah of the Day', cls: 'sahib-daily-title' });

        const ayahContainer = contentEl.createDiv({ cls: 'sahib-daily-content' });

        ayahContainer.createEl('div', {
            text: this.ayah.text_ar,
            cls: 'sahib-ayah-arabic'
        });

        ayahContainer.createEl('div', {
            text: this.ayah.text_en,
            cls: 'sahib-ayah-translation'
        });

        ayahContainer.createEl('div', {
            text: `${this.ayah.surah_name} (Q${this.ayah.surah}:${this.ayah.ayah})`,
            cls: 'sahib-ayah-ref'
        });

        const buttonContainer = contentEl.createDiv({ cls: 'sahib-daily-buttons' });

        new Setting(buttonContainer)
            .addButton(btn => btn
                .setButtonText('Reflect')
                .setCta()
                .onClick(async () => {
                    await this.plugin.createReflectionNote(this.ayah);
                    this.close();
                }))
            .addButton(btn => btn
                .setButtonText('Close')
                .onClick(() => {
                    this.close();
                }));
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
