import {
    App,
    Editor,
    EditorPosition,
    EditorSuggest,
    EditorSuggestContext,
    EditorSuggestTriggerInfo,
    TFile
} from 'obsidian';
import { Hadith } from './hadith_data';
import { buildHadithCallout, hadithInTextCitation, hadithParenthetical } from './hadith_format';
import { renderHadithSuggestion } from './HadithSuggestModal';
import SahibPlugin from './main';

/**
 * Inline hadith search. Default trigger: @@@
 *
 *   @@@abudawud:2080     key lookup (also "abudawud 2080", "abu dawud 2080")
 *   @@@intention deeds   search the English text of the enabled collections
 *
 * Decorators (same as the Ayah suggester):
 *   +  in-text citation      Sunan Abu Dawud (abudawud:2080)
 *   -  parenthetical         (abudawud:2080)
 *   ~  hybrid                (abudawud:2080) + Arabic callout below
 *   =  full callout          Arabic + English
 *   (none)                   callout, translation per settings
 */
export class HadithSuggest extends EditorSuggest<Hadith> {
    plugin: SahibPlugin;

    constructor(app: App, plugin: SahibPlugin) {
        super(app);
        this.plugin = plugin;
    }

    onTrigger(cursor: EditorPosition, editor: Editor, file: TFile): EditorSuggestTriggerInfo | null {
        const trigger = this.plugin.settings.hadithTrigger;
        if (!trigger) return null;

        const line = editor.getLine(cursor.line);
        const sub = line.substring(0, cursor.ch);
        const lastTrigger = sub.lastIndexOf(trigger);

        if (lastTrigger === -1) return null;

        return {
            start: { line: cursor.line, ch: lastTrigger },
            end: cursor,
            query: sub.substring(lastTrigger + trigger.length)
        };
    }

    async getSuggestions(context: EditorSuggestContext): Promise<Hadith[]> {
        let query = context.query;

        // Strip decorator for search logic
        if (query.length > 0 && ['+', '-', '~', '='].includes(query[0])) {
            query = query.substring(1);
        }

        if (!query.trim()) return [];
        return this.plugin.findHadith(query, 8);
    }

    renderSuggestion(hadith: Hadith, el: HTMLElement): void {
        renderHadithSuggestion(hadith, el, true);
    }

    selectSuggestion(hadith: Hadith, evt: MouseEvent | KeyboardEvent): void {
        const context = this.context;
        if (!context) return;
        const { editor, start, end, query } = context;

        let mode = 'default';
        if (query.startsWith('+')) mode = 'in-text';
        else if (query.startsWith('-')) mode = 'parenthetical';
        else if (query.startsWith('~')) mode = 'hybrid';
        else if (query.startsWith('=')) mode = 'full';

        const citation = hadithParenthetical(hadith);
        let replacement = "";

        if (mode === 'hybrid') {
            // Parenthetical citation + Arabic callout below
            replacement = `${citation}\n\n` + buildHadithCallout(hadith, this.plugin.getHadithCalloutOptions(false));
        } else if (mode === 'in-text') {
            // In-text citation: Sunan Abu Dawud (abudawud:2080)
            replacement = hadithInTextCitation(hadith);
        } else if (mode === 'parenthetical') {
            // Parenthetical citation: (abudawud:2080)
            replacement = citation;
        } else if (mode === 'full') {
            // Full callout: Arabic + English
            replacement = buildHadithCallout(hadith, this.plugin.getHadithCalloutOptions(true));
        } else {
            // Default: callout, translation per settings
            replacement = buildHadithCallout(
                hadith,
                this.plugin.getHadithCalloutOptions(this.plugin.settings.includeHadithTranslationByDefault)
            );
        }

        // Perform the replacement atomically at the trigger range
        editor.replaceRange(replacement, start, end);

        // For hybrid, leave the cursor right after the parenthetical citation
        if (mode === 'hybrid') {
            editor.setCursor({
                line: start.line,
                ch: start.ch + citation.length
            });
        }

        this.close();
    }
}
