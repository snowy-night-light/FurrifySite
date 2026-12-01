import DOMPurify from 'dompurify';

/**
 * HTML sanitizing for the editor, built on DOMPurify. Saved content is sanitized by the backend; these only protect
 * the page while editing (pasted HTML, HTML source mode, previews of preserved blocks).
 *
 * Angular's built-in [innerHTML] sanitizer can't be used here: it drops `style` attributes, which imported
 * chapters rely on. Each mode has its own DOMPurify instance so their hooks don't affect each other.
 */

/** Strict mode: presentational markup only, so a preview can't run code or restyle the app (no <style>). */
const previewPurifier = DOMPurify(window);
previewPurifier.addHook('afterSanitizeAttributes', node => {
    // Prevent reverse tabnabbing while keeping the author's other rel values.
    if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
        const rel = new Set((node.getAttribute('rel') ?? '').split(' ').filter(Boolean));
        rel.add('noopener');
        node.setAttribute('rel', [...rel].join(' '));
    }
});

const PREVIEW_CONFIG = {
    FORBID_TAGS: ['style', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'option'],
    ADD_ATTR: ['target'],
};

/** Lossless mode: keeps any element or attribute DOMPurify considers safe, plus iframes, <style> and custom tags. */
const editorPurifier = DOMPurify(window);

const isEventHandler = (attributeName: string) => attributeName.startsWith('on');

const EDITOR_CONFIG = {
    ADD_TAGS: ['iframe'],
    // Unknown attributes are kept too (URL values are still checked); event handlers and srcdoc never are.
    ADD_ATTR: (attributeName: string) => !isEventHandler(attributeName),
    FORBID_ATTR: ['srcdoc'],
    CUSTOM_ELEMENT_HANDLING: {
        tagNameCheck: () => true,
        attributeNameCheck: (attributeName: string) => !isEventHandler(attributeName),
    },
    // Keeps a leading <style> in the fragment instead of moving it into <head> (where it would be dropped).
    FORCE_BODY: true,
};

/** Sanitized HTML for previews of preserved HTML blocks. */
export const sanitizeContentHtml = (html: string | null | undefined): string =>
    html ? previewPurifier.sanitize(html, PREVIEW_CONFIG) : '';

/**
 * Lossless counterpart of {@link sanitizeContentHtml} for content loaded or pasted into the editor: keeps styles,
 * svg, iframes, <style> blocks and unknown markup, and only removes what can execute (scripts, event handlers,
 * javascript: URLs...), so visual editing never drops legitimate markup.
 */
export const neutralizeActiveContent = (html: string | null | undefined): string =>
    html ? editorPurifier.sanitize(html, EDITOR_CONFIG) : '';
