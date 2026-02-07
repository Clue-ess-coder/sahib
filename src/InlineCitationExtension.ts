import {
    Decoration,
    DecorationSet,
    EditorView,
    MatchDecorator,
    ViewPlugin,
    ViewUpdate
} from "@codemirror/view";

export const inlineCitationExtension = ViewPlugin.fromClass(
    class {
        decorator: MatchDecorator;
        decorations: DecorationSet;

        constructor(view: EditorView) {
            this.decorator = new MatchDecorator({
                regexp: /\(Q(\d{1,3}):(\d{1,3})\)/g,
                decoration: (match) => {
                    return Decoration.mark({
                        class: 'sahib-inline-citation',
                        attributes: {
                            'data-surah': match[1],
                            'data-ayah': match[2]
                        }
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
