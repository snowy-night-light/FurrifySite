import {Extension, Mark, Node} from '@tiptap/core';
import {neutralizeActiveContent, sanitizeContentHtml} from './html-sanitizer';

/**
 * Extensions that make the visual editor keep HTML it doesn't have a button for, so imported or hand-written
 * markup survives visual editing:
 *
 *  - every attribute (class, style, id, lang, data-*...) on the standard nodes and marks,
 *  - wrapper elements (div, section, figure...) as editable containers,
 *  - inline elements (span, sup, sub, small, mark...) as editable marks,
 *  - anything else block-level (tables, pre, iframes, <style>...) as a preserved, non-editable HTML block.
 *
 * Known normalizations that remain: <b>/<i>/<strike> become <strong>/<em>/<s>, list items get a <p> inside,
 * and HTML comments are dropped.
 */

type Attrs = Record<string, string>;

/** Name of the first opening tag in an HTML snippet, e.g. "table" in `<table class="x">...`. */
const OPENING_TAG_NAME = /^<([a-z0-9-]+)/i;

/** Attributes the stock extensions already model; everything else goes through `htmlAttrs`. */
const NATIVE_ATTRIBUTES: Record<string, string[]> = {
    link: ['href', 'target', 'rel', 'class', 'title'],
    image: ['src', 'alt', 'title', 'width', 'height', 'data-media-id'],
    blockImage: ['src', 'alt', 'title', 'width', 'height', 'data-media-id'],
    orderedList: ['start', 'type'],
    listItem: ['data-type'],
};

const collectAttributes = (element: HTMLElement, skip: string[] = []): Attrs | null => {
    const attrs: Attrs = {};
    for (const attr of Array.from(element.attributes)) {
        // Event handlers never survive, e.g. from pasted HTML.
        if (!skip.includes(attr.name) && !attr.name.toLowerCase().startsWith('on')) attrs[attr.name] = attr.value;
    }
    return Object.keys(attrs).length ? attrs : null;
};

const htmlAttrsAttribute = (skip: string[] = []) => ({
    default: null,
    parseHTML: (element: HTMLElement) => collectAttributes(element, skip),
    renderHTML: (attributes: Record<string, unknown>) => (attributes['htmlAttrs'] as Attrs | null) ?? {}
});

const STANDARD_TYPES = [
    'paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'listItem', 'horizontalRule', 'hardBreak', 'image', 'blockImage',
    'bold', 'italic', 'underline', 'strike', 'code', 'link'
];

/** Keeps all extra attributes on the stock nodes and marks. */
export const PreserveAttributes = Extension.create({
    name: 'preserveAttributes',
    addGlobalAttributes() {
        return STANDARD_TYPES.map(type => ({
            types: [type],
            attributes: {htmlAttrs: htmlAttrsAttribute(NATIVE_ATTRIBUTES[type])}
        }));
    }
});

const BLOCK_TAGS = new Set([
    'address', 'article', 'aside', 'blockquote', 'center', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure',
    'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section',
    'table', 'ul', 'iframe', 'video', 'audio', 'picture', 'svg', 'canvas', 'object', 'embed', 'math', 'style', 'noscript'
]);

const CONTAINER_TAGS = ['div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav', 'figure', 'figcaption', 'center', 'address'];

const hasBlockChildren = (element: HTMLElement) =>
    Array.from(element.children).some(child => BLOCK_TAGS.has(child.tagName.toLowerCase()));

const containerAttributes = () => ({
    tag: {default: 'div', rendered: false},
    htmlAttrs: {default: null, rendered: false}
});

/** <div>/<section>/... holding block content (paragraphs, headings, other containers). */
export const BlockContainer = Node.create({
    name: 'htmlBlockContainer',
    group: 'block',
    content: 'block+',
    defining: true,
    addAttributes: containerAttributes,
    parseHTML() {
        return CONTAINER_TAGS.map(tag => ({
            tag,
            getAttrs: (element: HTMLElement) =>
                hasBlockChildren(element) ? {tag, htmlAttrs: collectAttributes(element)} : false
        }));
    },
    renderHTML({node}) {
        return [node.attrs['tag'], node.attrs['htmlAttrs'] ?? {}, 0];
    }
});

/** <div>/<figcaption>/... holding only text and inline markup; edited like a paragraph. */
export const TextContainer = Node.create({
    name: 'htmlTextContainer',
    group: 'block',
    content: 'inline*',
    defining: true,
    addAttributes: containerAttributes,
    parseHTML() {
        return CONTAINER_TAGS.map(tag => ({
            tag,
            getAttrs: (element: HTMLElement) =>
                hasBlockChildren(element) ? false : {tag, htmlAttrs: collectAttributes(element)}
        }));
    },
    renderHTML({node}) {
        return [node.attrs['tag'], node.attrs['htmlAttrs'] ?? {}, 0];
    }
});

const INLINE_TAGS = [
    'span', 'sup', 'sub', 'small', 'big', 'mark', 'abbr', 'kbd', 'samp', 'var', 'cite', 'q', 'dfn', 'time', 'ins',
    'bdi', 'bdo', 'font', 'tt', 'a'
];

/** span, sup, sub, small, mark... and <a> without href; any attributes kept. */
export const InlineElement = Mark.create({
    name: 'htmlInline',
    excludes: '',
    priority: 40,
    addAttributes() {
        return {
            tag: {default: 'span', rendered: false},
            htmlAttrs: {default: null, rendered: false}
        };
    },
    parseHTML() {
        return INLINE_TAGS.map(tag => ({
            tag,
            getAttrs: (element: HTMLElement) =>
                tag === 'a' && element.hasAttribute('href') ? false : {tag, htmlAttrs: collectAttributes(element)}
        }));
    },
    renderHTML({mark}) {
        return [mark.attrs['tag'], mark.attrs['htmlAttrs'] ?? {}, 0];
    }
});

const RAW_TAGS = [
    'table', 'pre', 'iframe', 'details', 'dl', 'svg', 'video', 'audio', 'picture', 'object', 'embed', 'canvas',
    'math', 'style', 'noscript', 'form', 'fieldset'
];

const htmlToElement = (html: string): globalThis.Node => {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content.firstChild ?? document.createTextNode('');
};

/**
 * Block markup the editor has no model for, kept verbatim. Shown as-is (not editable visually) and can be
 * selected, moved and deleted as a whole; its HTML can be changed in HTML mode.
 */
export const RawHtmlBlock = Node.create({
    name: 'rawHtmlBlock',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    addAttributes() {
        return {html: {default: '', rendered: false}};
    },
    parseHTML() {
        return RAW_TAGS.map(tag => ({
            tag,
            priority: 40,
            getAttrs: (element: HTMLElement) => ({html: neutralizeActiveContent(element.outerHTML)})
        }));
    },
    renderHTML({node}) {
        return htmlToElement(node.attrs['html']) as HTMLElement;
    },
    addNodeView() {
        return ({node}) => {
            const dom = document.createElement('div');
            dom.className = 'raw-html-block';
            dom.contentEditable = 'false';
            dom.title = 'Kept as HTML. Edit it in HTML mode.';
            const content = document.createElement('div');
            // Preview only: strictly sanitized, so e.g. a <style> block can't restyle the app while editing.
            // The stored HTML (node.attrs.html) is untouched.
            const preview = sanitizeContentHtml(node.attrs['html']);
            if (preview.trim()) {
                content.innerHTML = preview;
            } else {
                const tag = OPENING_TAG_NAME.exec(node.attrs['html'] ?? '')?.[1]?.toLowerCase() ?? 'html';
                content.className = 'raw-html-placeholder';
                content.textContent = `<${tag}> block`;
            }
            dom.appendChild(content);
            return {dom};
        };
    }
});

export const HtmlPreservingExtensions = [PreserveAttributes, BlockContainer, TextContainer, InlineElement, RawHtmlBlock];
