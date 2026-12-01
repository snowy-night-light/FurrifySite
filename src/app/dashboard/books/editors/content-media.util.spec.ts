import {
    extractMediaIds, MediaBases, mergeVersionMedia, toDisplayHtml, toDisplaySrc, toStoredHtml, toStoredSrc
} from './content-media.util';

const BASES: MediaBases = {cdn: 'https://cdn.example.test', gateway: 'https://gateway.example.test'};

describe('content-media.util', () => {
    it('sends API paths to the gateway and files to the CDN', () => {
        expect(toDisplaySrc('/attachments/v1/files/abc/fallback', BASES)).toBe('https://gateway.example.test/attachments/v1/files/abc/fallback');
        expect(toDisplaySrc('/abc/attachment.jxl', BASES)).toBe('https://cdn.example.test/abc/attachment.jxl');
        expect(toDisplaySrc('images/a.png', BASES)).toBe('https://cdn.example.test/images/a.png');
        expect(toDisplaySrc('https://ext.org/b.png', BASES)).toBe('https://ext.org/b.png');
        expect(toDisplaySrc('//other.org/a.png', BASES)).toBe('//other.org/a.png');
        expect(toDisplaySrc('data:image/png;base64,AAA', BASES)).toBe('data:image/png;base64,AAA');
    });

    it('resolves <picture> sources and fallbacks (imported content)', () => {
        const stored = '<picture><source type="image/jxl" srcset="/7f00/attachment.jxl">' +
            '<img alt="" src="/attachments/v1/files/7f00/fallback"></picture>';
        const display = toDisplayHtml(stored, BASES);
        expect(display).toContain('srcset="https://cdn.example.test/7f00/attachment.jxl"');
        expect(display).toContain('src="https://gateway.example.test/attachments/v1/files/7f00/fallback"');
        expect(toStoredHtml(display, BASES)).toBe(stored);
    });

    it('handles srcset with several candidates', () => {
        const display = toDisplayHtml('<img src="/a.png" srcset="/a.png 1x, /a@2x.png 2x">', BASES);
        expect(display).toContain('srcset="https://cdn.example.test/a.png 1x, https://cdn.example.test/a@2x.png 2x"');
    });

    it('leaves absolute URLs alone and strips the gateway or CDN base when storing', () => {
        expect(toDisplayHtml('<img src="https://cdn.example.test/x.png">', BASES)).toBe('<img src="https://cdn.example.test/x.png">');
        expect(toStoredSrc('https://gateway.example.test/attachments/v1/files/a/fallback', BASES)).toBe('/attachments/v1/files/a/fallback');
        expect(toStoredSrc('https://cdn.example.test/a/attachment.jxl', BASES)).toBe('/a/attachment.jxl');
        expect(toStoredSrc('https://ext.org/a.png', BASES)).toBe('https://ext.org/a.png');
    });

    it('rewrites video/audio sources and posters', () => {
        const display = toDisplayHtml('<video src="/v.webm" poster="/p.jpg"></video><audio src="/s.ogg"></audio>', BASES);
        expect(display).toContain('src="https://cdn.example.test/v.webm"');
        expect(display).toContain('poster="https://cdn.example.test/p.jpg"');
        expect(display).toContain('src="https://cdn.example.test/s.ogg"');
    });

    it('leaves html without media untouched', () => {
        expect(toDisplayHtml('<p class="x">plain</p>', BASES)).toBe('<p class="x">plain</p>');
        expect(toDisplayHtml(undefined, BASES)).toBe('');
    });

    it('extracts unique media ids across fragments', () => {
        const stored = '<p>Hi <img data-media-id="m1" src="/files/a.png"></p>';
        expect(extractMediaIds(stored, '<img data-media-id="m2"><img data-media-id="m1">', null)).toEqual(['m1', 'm2']);
    });

    it('keeps importer media, drops removed editor images, adds new ones', () => {
        expect(mergeVersionMedia(['m0', 'm1', 'm2'], ['m1', 'm2'], ['m2', 'm3'])).toEqual(['m0', 'm2', 'm3']);
    });
});
