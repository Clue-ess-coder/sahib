import MiniSearch from 'minisearch';

export interface Ayah {
    id: string;
    surah: number;
    ayah: number;
    text_en: string;
    text_ar: string;
    surah_name: string;
}

export class QuranData {
    private index: MiniSearch;
    private ayahs: Ayah[] = [];
    private surahNames: { [key: number]: string } = {};

    constructor() {
        this.index = new MiniSearch({
            fields: ['text_en', 'text_ar'], // fields to index for full-text search
            storeFields: ['id', 'surah', 'ayah', 'text_en', 'text_ar', 'surah_name'], // fields to return with search results
            searchOptions: {
                fuzzy: 0.2,
                prefix: true
            }
        });
    }

    public async loadData(translationJson: any, arabicJson: any) {
        const ayahs: Ayah[] = [];
        this.surahNames = {};

        // Handle raw API format (array under "quran" key) or old format
        const arList = arabicJson.quran || arabicJson;
        const enList = translationJson.quran || translationJson;

        // Create a map for quick lookup
        const arMap = new Map<string, string>();
        if (Array.isArray(arList)) {
            arList.forEach((item: any) => {
                arMap.set(`${item.chapter}:${item.verse}`, item.text);
            });
        } else {
            // Grouped format
            for (const surahId in arList) {
                const surah = arList[surahId];
                if (surah && surah.Ayahs) {
                    for (const ayahId in surah.Ayahs) {
                        arMap.set(`${surahId}:${ayahId}`, surah.Ayahs[ayahId].Arabic || Object.values(surah.Ayahs[ayahId])[0]);
                    }
                }
            }
        }

        // Parse English and pair with Arabic
        if (Array.isArray(enList)) {
            // Flat list format
            enList.forEach((item: any) => {
                const key = `${item.chapter}:${item.verse}`;
                const text_ar = arMap.get(key) || "Arabic missing";
                const surahName = this.getSurahName(item.chapter);

                ayahs.push({
                    id: key,
                    surah: item.chapter,
                    ayah: item.verse,
                    text_en: item.text,
                    text_ar: text_ar,
                    surah_name: surahName
                });
            });
        } else {
            // Grouped format
            for (const surahId in translationJson) {
                const surah = translationJson[surahId];
                const surahName = surah.SurahTransliteratedName || this.getSurahName(parseInt(surahId));
                this.surahNames[parseInt(surahId)] = surahName;

                const enAyahs = surah.Ayahs;
                for (const ayahId in enAyahs) {
                    const key = `${surahId}:${ayahId}`;
                    let text_en = enAyahs[ayahId]["Umm Muhammad (Sahih International)"] || Object.values(enAyahs[ayahId])[0] as string;
                    const text_ar = arMap.get(key) || "Arabic missing";

                    // Simple HTML decode
                    if (typeof text_en === 'string') {
                        text_en = text_en
                            .replace(/&#91;/g, '[')
                            .replace(/&#93;/g, ']')
                            .replace(/&quot;/g, '"')
                            .replace(/&amp;/g, '&');
                    }

                    ayahs.push({
                        id: key,
                        surah: parseInt(surahId),
                        ayah: parseInt(ayahId),
                        text_en: text_en,
                        text_ar: text_ar,
                        surah_name: surahName
                    });
                }
            }
        }

        this.ayahs = ayahs;
        this.index.removeAll();
        this.index.addAll(ayahs);
    }

    private getSurahName(id: number): string {
        const names: { [key: number]: string } = {
            1: "al-Fatihah", 2: "al-Baqarah", 3: "Al 'Imran", 4: "an-Nisa'", 5: "al-Ma'idah",
            6: "al-An'am", 7: "al-A'raf", 8: "al-Anfal", 9: "at-Tawbah", 10: "Yunus",
            11: "Hud", 12: "Yusuf", 13: "ar-Ra'd", 14: "Ibrahim", 15: "al-Hijr",
            16: "an-Nahl", 17: "al-Isra'", 18: "al-Kahf", 19: "Maryam", 20: "Ta-Ha",
            21: "al-Anbiya'", 22: "al-Hajj", 23: "al-Mu'minun", 24: "an-Nur", 25: "al-Furqan",
            26: "ash-Shu'ara'", 27: "an-Naml", 28: "al-Qasas", 29: "al-'Ankabut", 30: "ar-Rum",
            31: "Luqman", 32: "as-Sajdah", 33: "al-Ahzab", 34: "Saba'", 35: "Fatir",
            36: "Ya-Sin", 37: "as-Saffat", 38: "Sad", 39: "az-Zumar", 40: "Ghafir",
            41: "Fussilat", 42: "ash-Shura", 43: "az-Zukhruf", 44: "ad-Dukhan", 45: "al-Jathiyah",
            46: "al-Ahqaf", 47: "Muhammad", 48: "al-Fath", 49: "al-Hujurat", 50: "Qaf",
            51: "adh-Dhariyat", 52: "at-Tur", 53: "an-Najm", 54: "al-Qamar", 55: "ar-Rahman",
            56: "al-Waqi'ah", 57: "al-Hadid", 58: "al-Mujadilah", 59: "al-Hashr", 60: "al-Mumtahanah",
            61: "as-Saff", 62: "al-Jumu'ah", 63: "al-Munafiqun", 64: "at-Taghabun", 65: "at-Talaq",
            66: "at-Tahrim", 67: "al-Mulk", 68: "al-Qalam", 69: "al-Haqqah", 70: "al-Ma'arij",
            71: "Nuh", 72: "al-Jinn", 73: "al-Muzzammil", 74: "al-Muddaththir", 75: "al-Qiyamah",
            76: "al-Insan", 77: "al-Mursalat", 78: "an-Naba'", 79: "an-Nazi'at", 80: "Abasa",
            81: "at-Takwir", 82: "al-Infitar", 83: "al-Mutaffifin", 84: "al-Inshiqaq", 85: "al-Buruj",
            86: "at-Tariq", 87: "al-A'la", 88: "al-Ghashiyah", 89: "al-Fajr", 90: "al-Balad",
            91: "ash-Shams", 92: "al-Layl", 93: "ad-Duha", 94: "ash-Sharh", 95: "at-Tin",
            96: "al-'Alaq", 97: "al-Qadr", 98: "al-Bayyinah", 99: "az-Zalzalah", 100: "al-'Adiyat",
            101: "al-Qari'ah", 102: "at-Takathur", 103: "al-'Asr", 104: "al-Humazah", 105: "al-Fil",
            106: "Quraysh", 107: "al-Ma'un", 108: "al-Kawthar", 109: "al-Kafirun", 110: "an-Nasr",
            111: "al-Masad", 112: "al-Ikhlas", 113: "al-Falaq", 114: "an-Nas"
        };
        if (!this.surahNames[id]) this.surahNames[id] = names[id] || `Surah ${id}`;
        return names[id] || `Surah ${id}`;
    }

    public search(query: string) {
        return this.index.search(query);
    }

    public getAyah(surah: number, ayah: number) {
        return this.ayahs.find(a => a.surah === surah && a.ayah === ayah);
    }

    public getChapters() {
        if (Object.keys(this.surahNames).length === 0) {
            for (let i = 1; i <= 114; i++) {
                this.getSurahName(i);
            }
        }
        return Object.entries(this.surahNames).map(([id, name]) => ({
            id: parseInt(id),
            name: name
        })).sort((a, b) => a.id - b.id);
    }

    public getAyahsBySurah(surahId: number) {
        return this.ayahs.filter(a => a.surah === surahId).sort((a, b) => a.ayah - b.ayah);
    }
}
