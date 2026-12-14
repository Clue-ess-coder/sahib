import {
    Decoration,
    DecorationSet,
    EditorView,
    MatchDecorator,
    ViewPlugin,
    ViewUpdate
} from "@codemirror/view";
import { createCitationRegex, parseCitation } from './citations';

/**
 * Live Preview decorations for citations: (Q2:255) and (abudawud:2080).
 * `getSlugs` supplies the hadith collection keys that count as citations.
 */
export function createInlineCitationExtension(getSlugs: () => string[]) {
    return ViewPlugin.fromClass(
        class {
            decorator: MatchDecorator;
            decorations: DecorationSet;

            constructor(view: EditorView) {
                this.decorator = new MatchDecorator({
                    regexp: createCitationRegex(getSlugs()),
                    decoration: (match) => {
                        const parsed = parseCitation(match);
                        const attributes = parsed.type === 'quran'
                            ? { 'data-surah': String(parsed.surah), 'data-ayah': String(parsed.ayah) }
                            : { 'data-hadith': parsed.key };

                        return Decoration.mark({
                            class: 'sahib-inline-citation',
                            attributes
                        });
                    }
                });
                this.decorations = this.decorator.createDeco(view);
            }

            update(update: ViewUpdate) {
                this.decorations = this.decorator.updateDeco(update, this.decorations);
            }
        },
        {
            decorations: (v) => v.decorations
        }
    );
}
