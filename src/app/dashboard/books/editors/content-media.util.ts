import {environment} from '../../../../environments/environment';

/**
 * How media inside chapter HTML is stored:
 *
 *   <img data-media-id="<Media uuid>" src="/<attachment fileUri>" alt="...">
 *
 * `data-media-id` is the source of truth (it's what goes into the version's `media` list). URLs are kept relative
 * so changing FURRIFY_CDN_URL or the gateway URL doesn't break old chapters; the base is added only for display:
 *
 *  - API paths (`/attachments/...`, `/storage/...`, `/workers/...`, e.g. the `.../fallback` image endpoint)
 *    go to the gateway,
 *  - every other relative path (attachment files such as `/<id>/attachment.jxl`) goes to the CDN.
 *
 * This covers `src` and `srcset` on <img> and <source> (so <picture> works), plus <video>/<audio> `src` and
 * `poster`. Absolute, protocol-relative, data: and blob: URLs are left untouched.
 */

export interface MediaBases {
    cdn: string;
    gateway: string;
}

export const DEFAULT_MEDIA_BASES: MediaBases = {cdn: environment.cdnUrl, gateway: environment.gatewayUrl};

const MEDIA_ATTR = 'data-media-id';
const GATEWAY_PATH_PREFIXES = ['/attachments/', '/storage/', '/workers/', '/worker/'];
const URL_ATTRIBUTES: [selector: string, attribute: string, isSrcset: boolean][] = [
    ['img[src]', 'src', false],
    ['img[srcset]', 'srcset', true],
    ['source[src]', 'src', false],
    ['source[srcset]', 'srcset', true],
    ['video[src]', 'src', false],
    ['video[poster]', 'poster', false],
    ['audio[src]', 'src', false],
];
const HAS_MEDIA_TAG = /<(img|source|video|audio)[\s>]/i;

const parse = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;

const isRelative = (url: string) => !/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//') && !url.startsWith('#');

const trimBase = (base: string) => base.replace(/\/+$/, '');

const withLeadingSlash = (path: string) => '/' + path.replace(/^\/+/, '');

/** Display URL for a stored (relative) media URL. */
export const toDisplaySrc = (src: string, bases: MediaBases = DEFAULT_MEDIA_BASES): string => {
    const url = src?.trim();
    if (!url || !isRelative(url)) return src;
    const path = withLeadingSlash(url);
    const base = GATEWAY_PATH_PREFIXES.some(prefix => path.startsWith(prefix)) ? bases.gateway : bases.cdn;
    return trimBase(base) + path;
};

/** Stored URL for a display URL: strips the gateway or CDN base again. */
export const toStoredSrc = (src: string, bases: MediaBases = DEFAULT_MEDIA_BASES): string => {
    const url = src?.trim() ?? '';
    for (const base of [bases.gateway, bases.cdn]) {
        const prefix = trimBase(base) + '/';
        if (url.startsWith(prefix)) return '/' + url.substring(prefix.length);
    }
    return src;
};

/** Applies `convert` to each candidate URL of a srcset ("a.jxl 1x, b.jxl 2x"). */
const mapSrcset = (srcset: string, convert: (url: string) => string): string =>
    srcset.split(',').map(candidate => {
        const [url, ...descriptors] = candidate.trim().split(/\s+/);
        return url ? [convert(url), ...descriptors].join(' ') : '';
    }).filter(Boolean).join(', ');

const rewriteUrls = (html: string | null | undefined, convert: (url: string) => string): string => {
    if (!html || !HAS_MEDIA_TAG.test(html)) return html ?? '';
    const body = parse(html);
    let changed = false;
    for (const [selector, attribute, isSrcset] of URL_ATTRIBUTES) {
        body.querySelectorAll(selector).forEach(element => {
            const value = element.getAttribute(attribute) ?? '';
            const next = isSrcset ? mapSrcset(value, convert) : convert(value);
            if (next !== value) {
                element.setAttribute(attribute, next);
                changed = true;
            }
        });
    }
    return changed ? body.innerHTML : html;
};

/** Stored -> display: add the gateway / CDN base to relative media URLs. */
export const toDisplayHtml = (html: string | null | undefined, bases: MediaBases = DEFAULT_MEDIA_BASES): string =>
    rewriteUrls(html, url => toDisplaySrc(url, bases));

/** Display -> stored: strip the bases again, so stored content stays independent of where it's served from. */
export const toStoredHtml = (html: string | null | undefined, bases: MediaBases = DEFAULT_MEDIA_BASES): string =>
    rewriteUrls(html, url => toStoredSrc(url, bases));

/** Media ids referenced by <img data-media-id> in the given HTML fragments, in order, without duplicates. */
export const extractMediaIds = (...htmls: (string | null | undefined)[]): string[] => {
    const ids = new Set<string>();
    for (const html of htmls) {
        if (!html || !html.includes(MEDIA_ATTR)) continue;
        parse(html).querySelectorAll(`img[${MEDIA_ATTR}]`).forEach(img => {
            const id = img.getAttribute(MEDIA_ATTR)?.trim();
            if (id) ids.add(id);
        });
    }
    return [...ids];
};

/**
 * Media list to save for a version.
 * Keeps media the editor doesn't manage (e.g. attached by an importer), drops editor images the user removed,
 * and adds the ones that are referenced now.
 */
export const mergeVersionMedia = (existingMediaIds: string[], originalHtmlIds: string[], currentHtmlIds: string[]): string[] => {
    const current = new Set(currentHtmlIds);
    const removed = new Set(originalHtmlIds.filter(id => !current.has(id)));
    return [...new Set([...existingMediaIds.filter(id => !removed.has(id)), ...currentHtmlIds])];
};
