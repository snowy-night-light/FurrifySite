import {AfterViewInit, Component, computed, ElementRef, inject, input, OnDestroy, signal, viewChild} from '@angular/core';
import {NgClass} from '@angular/common';
import {Observable} from 'rxjs';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import {UiFormControl} from '../core/abstract/ui-form-control.abstract';
import {ValidationFeedbackComponent} from '../validation-feedback/validation-feedback.component';
import {UiToastService} from '../core/service/ui-toast.service';
import {HtmlPreservingExtensions} from './html-preserving-extensions';
import {neutralizeActiveContent} from './html-sanitizer';

export type HtmlEditorImageUpload = (file: File) => Observable<{ src: string, mediaId?: string }>;

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** What Tiptap's getHTML() returns for an empty document: a single empty paragraph. */
const EMPTY_DOCUMENT = /^<p>\s*<\/p>$/;

/** Tiptap renders an empty document as an empty paragraph; store that as an empty string. */
export function normalizeEditorHtml(html: string): string {
    return EMPTY_DOCUMENT.test(html.trim()) ? '' : html;
}

/** Image node that round-trips `data-media-id`, so uploaded images stay linked to their Media entity. */
const MediaImage = Image.extend({
    addAttributes() {
        return {
            ...this.parent?.(),
            mediaId: {
                default: null,
                parseHTML: (element: HTMLElement) => element.getAttribute('data-media-id'),
                renderHTML: (attributes: Record<string, unknown>) =>
                    attributes['mediaId'] ? {'data-media-id': attributes['mediaId']} : {}
            }
        };
    }
});

/** Images placed directly in a wrapper or at top level (e.g. <figure><img><figcaption>), kept outside paragraphs. */
const BLOCK_IMAGE_PARENTS = new Set(['body', 'div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav', 'figure', 'center']);
const BlockMediaImage = MediaImage.extend({
    name: 'blockImage',
    inline: false,
    group: 'block',
    parseHTML() {
        return [{
            tag: 'img[src]',
            priority: 60,
            getAttrs: (element: HTMLElement) =>
                BLOCK_IMAGE_PARENTS.has(element.parentElement?.tagName.toLowerCase() ?? 'body') && null
        }];
    }
});

/**
 * Small WYSIWYG HTML editor (Tiptap) with a raw HTML source mode.
 *
 * The form value is always the *stored* HTML. `toDisplay` / `toStored` convert between the stored form and what the
 * editor shows (e.g. relative image paths vs. CDN URLs). Markup without a toolbar button (classes, styles, wrappers,
 * tables...) is preserved by {@link HtmlPreservingExtensions}, and content is never rewritten until the user edits it.
 */
@Component({
    selector: 'ui-html-editor',
    imports: [NgClass, ValidationFeedbackComponent],
    templateUrl: './html-editor.component.html',
    styleUrl: './html-editor.component.css',
    host: {class: 'block w-full'}
})
export class HtmlEditorComponent extends UiFormControl implements AfterViewInit, OnDestroy {
    private readonly toastService = inject(UiToastService);

    placeholder = input<string>('');
    minHeight = input<number>(8);
    imageUpload = input<HtmlEditorImageUpload | undefined>(undefined);
    toDisplay = input<(html: string) => string>(html => html);
    toStored = input<(html: string) => string>(html => html);
    /** Headings are noise in short fields like author notes. */
    headings = input<boolean>(true);

    private readonly editorHost = viewChild.required<ElementRef<HTMLElement>>('editorHost');
    private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

    private editor?: Editor;
    /** Last value we emitted; writeValue echoes of it are ignored so the editor doesn't reset under the cursor. */
    private lastEmitted: string | undefined;

    mode = signal<'visual' | 'source'>('visual');
    /** Bumped on every editor transaction so toolbar active-states recompute. */
    private readonly tick = signal(0);
    uploadingCount = signal(0);
    linkEditorOpen = signal(false);
    linkUrl = signal('');

    isEmpty = computed(() => {
        this.tick();
        return this.editor?.isEmpty ?? !this.value();
    });

    isActive(name: string, attributes?: Record<string, unknown>): boolean {
        this.tick();
        return this.editor?.isActive(name, attributes) ?? false;
    }

    canUndo = computed(() => {
        this.tick();
        return this.editor?.can().undo() ?? false;
    });
    canRedo = computed(() => {
        this.tick();
        return this.editor?.can().redo() ?? false;
    });

    ngAfterViewInit() {
        const initial = this.value() ?? '';

        this.editor = new Editor({
            element: this.editorHost().nativeElement,
            extensions: [
                StarterKit.configure({
                    heading: this.headings() ? {levels: [1, 2, 3]} : false,
                    codeBlock: false,
                    link: {openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: {target: null, rel: null, class: null}}
                }),
                MediaImage.configure({inline: true, allowBase64: false}),
                BlockMediaImage.configure({allowBase64: false}),
                ...HtmlPreservingExtensions
            ],
            content: this.forEditor(initial),
            editable: !this.disabled(),
            editorProps: {
                attributes: {class: 'prose max-w-none focus:outline-none px-4 py-3'},
                handlePaste: (_view, event) => this.handleFiles(event.clipboardData?.files),
                handleDrop: (view, event, _slice, moved) => {
                    if (moved) return false;
                    const pos = view.posAtCoords({left: event.clientX, top: event.clientY})?.pos;
                    return this.handleFiles(event.dataTransfer?.files, pos);
                }
            },
            onTransaction: () => this.tick.update(n => n + 1),
            onUpdate: ({editor}) => this.emit(this.toStored()(normalizeEditorHtml(editor.getHTML()))),
            onBlur: () => this.onBlur()
        });
    }

    ngOnDestroy() {
        this.editor?.destroy();
    }

    override writeValue(value: string | undefined): void {
        super.writeValue(value);
        if (value === this.lastEmitted) return;
        this.lastEmitted = undefined;
        if (!this.editor) return;

        this.editor.commands.setContent(this.forEditor(value ?? ''), {emitUpdate: false});
    }

    override setDisabledState(isDisabled: boolean): void {
        super.setDisabledState(isDisabled);
        this.editor?.setEditable(!isDisabled, false);
    }

    /**
     * What the visual editor is given: display URLs, with executable bits (scripts, event handlers,
     * javascript: links) removed so nothing in the content can run inside the editor. All other markup is kept,
     * and nothing is written back unless the user edits.
     */
    private forEditor(stored: string): string {
        return neutralizeActiveContent(this.toDisplay()(stored));
    }

    private emit(html: string) {
        this.lastEmitted = html;
        this.value.set(html);
        this.onChange(html);
        this.updateFeedback();
    }

    onSourceInput(event: Event) {
        this.emit((event.target as HTMLTextAreaElement).value);
    }

    setMode(mode: 'visual' | 'source') {
        if (mode === this.mode()) return;
        if (mode === 'visual') {
            // Show the source edits in the visual editor without rewriting the stored value yet.
            this.editor?.commands.setContent(this.forEditor(this.value() ?? ''), {emitUpdate: false});
        }
        this.linkEditorOpen.set(false);
        this.mode.set(mode);
        if (mode === 'visual') {
            setTimeout(() => this.editor?.commands.focus());
        }
    }

    run(command: string, attrs?: Record<string, unknown>) {
        const chain = this.editor?.chain().focus() as any;
        if (!chain || typeof chain[command] !== 'function') return;
        chain[command](attrs).run();
    }

    setParagraph() {
        this.editor?.chain().focus().setParagraph().run();
    }

    toggleHeading(level: 1 | 2 | 3) {
        this.editor?.chain().focus().toggleHeading({level}).run();
    }

    openLinkEditor() {
        if (!this.editor) return;
        this.linkUrl.set((this.editor.getAttributes('link')['href'] as string) ?? '');
        this.linkEditorOpen.set(true);
    }

    applyLink(event?: Event) {
        event?.preventDefault();
        const url = this.linkUrl().trim();
        const chain = this.editor?.chain().focus().extendMarkRange('link');
        if (!chain) return;
        (url ? chain.setLink({href: url}) : chain.unsetLink()).run();
        this.linkEditorOpen.set(false);
    }

    removeLink() {
        this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
        this.linkEditorOpen.set(false);
    }

    pickImages() {
        this.fileInput()?.nativeElement.click();
    }

    onFilesPicked(event: Event) {
        const input = event.target as HTMLInputElement;
        this.handleFiles(input.files);
        input.value = '';
    }

    /** Uploads image files and inserts them; returns true when it took over the event. */
    private handleFiles(files: FileList | null | undefined, position?: number): boolean {
        const upload = this.imageUpload();
        const images = Array.from(files ?? []).filter(f => f.type.startsWith('image/'));
        if (!upload || images.length === 0 || this.mode() !== 'visual') {
            return false;
        }

        for (const file of images) {
            if (file.size > MAX_IMAGE_BYTES) {
                this.toast(`"${file.name}" is larger than 20 MB.`);
                continue;
            }

            this.uploadingCount.update(n => n + 1);
            upload(file).subscribe({
                next: ({src, mediaId}) => {
                    this.uploadingCount.update(n => n - 1);
                    const node = {type: 'image', attrs: {src, alt: file.name.replace(/\.[^.]+$/, ''), mediaId: mediaId ?? null}};
                    const chain = this.editor?.chain().focus();
                    if (!chain) return;
                    (position !== undefined ? chain.insertContentAt(position, node) : chain.insertContent(node)).run();
                },
                error: () => {
                    this.uploadingCount.update(n => n - 1);
                    this.toast(`Uploading "${file.name}" failed.`);
                }
            });
        }
        return true;
    }

    private toast(text: string) {
        this.toastService.addToast({iconClassList: ['bi', 'bi-exclamation-triangle'], text, duration: 6000, color: 'error'});
    }
}
