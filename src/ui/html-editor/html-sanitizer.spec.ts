import {neutralizeActiveContent, sanitizeContentHtml} from './html-sanitizer';
import {toDisplayHtml} from '../../app/dashboard/books/editors/content-media.util';

const USER_SAMPLE = `<div class="bbcode-center">
 <p class="calibre3" style="text-align: center;"><picture style="display: inline-block;"><source type="image/jxl" srcset="/7f000101-a209-182a-81a2-09d27fd14125/attachment.jxl"><img alt="" src="/attachments/v1/files/7f000101-a209-182a-81a2-09d27fd14125/fallback"></picture>
  <br class="calibre2">
  <picture style="display: inline-block;"><source type="image/jxl" srcset="/7f000101-a209-182a-81a2-09d2802c4126/attachment.jxl"><img alt="" src="/attachments/v1/files/7f000101-a209-182a-81a2-09d2802c4126/fallback"></picture></p>
</div>`;

describe('sanitizeContentHtml', () => {
    it('keeps styles, classes and <picture> markup (and the resolved URLs)', () => {
        const out = sanitizeContentHtml(toDisplayHtml(USER_SAMPLE, {cdn: 'https://cdn.example.test', gateway: 'https://gateway.example.test'}));
        expect(out).toContain('<picture style="display: inline-block;">');
        expect(out).toContain('<p class="calibre3" style="text-align: center;">');
        expect(out).toContain('<div class="bbcode-center">');
        expect(out).toContain('<br class="calibre2">');
        expect(out).toContain('srcset="https://cdn.example.test/7f000101-a209-182a-81a2-09d27fd14125/attachment.jxl"');
        expect(out).toContain('src="https://gateway.example.test/attachments/v1/files/7f000101-a209-182a-81a2-09d27fd14125/fallback"');
        expect(out.match(/<picture/g)?.length).toBe(2);
    });

    it('removes scripts, event handlers and dangerous URLs', () => {
        const out = sanitizeContentHtml(
            '<p onclick="x()">a<script>alert(1)</script></p>' +
            '<img src="x.png" onerror="alert(1)">' +
            '<a href="javascript:alert(1)">j</a><a href=" java\nscript:alert(1)">j2</a><a href="https://ok.org">ok</a>' +
            '<iframe src="https://evil.org"></iframe><style>body{display:none}</style>' +
            '<svg onload="alert(1)"></svg>'
        );
        expect(out).not.toMatch(/script|onclick|onerror|onload|iframe|<style|<svg|javascript/i);
        expect(out).toContain('href="https://ok.org"');
        expect(out).toContain('<img src="x.png">');
        expect(out).toContain('<a>j</a>');
    });

    it('unwraps unknown elements but keeps their text, and drops comments', () => {
        expect(sanitizeContentHtml('<custom-x class="c"><b>bold</b></custom-x><!-- note -->')).toBe('<b>bold</b>');
    });

    it('keeps safe data: images and adds noopener to target=_blank links', () => {
        expect(sanitizeContentHtml('<img src="data:image/png;base64,iVBORw0KGgo=">')).toContain('data:image/png;base64');
        expect(sanitizeContentHtml('<a href="/x" target="_blank" rel="nofollow">x</a>')).toContain('rel="nofollow noopener"');
    });
});

describe('neutralizeActiveContent', () => {
    it('keeps all markup for the editor and only removes executable parts', () => {
        const html = '<style>.x{color:red}</style><svg viewBox="0 0 1 1"><rect width="1" height="1"></rect></svg>' +
            '<p class="a" style="color: red" onmouseover="x()">t</p><a href="javascript:x()">l</a><script>x()</script>';
        const out = neutralizeActiveContent(html);
        expect(out).toContain('<style>.x{color:red}</style>');
        expect(out).toContain('<svg viewBox="0 0 1 1">');
        expect(out).toContain('<p class="a" style="color: red">t</p>');
        expect(out).not.toMatch(/onmouseover|javascript|<script/);
    });

    it('removes srcdoc and javascript: URLs on iframes', () => {
        const out = neutralizeActiveContent('<iframe srcdoc="<script>x()</script>" src="javascript:x()"></iframe><iframe src="https://ok.org/embed"></iframe>');
        expect(out).not.toMatch(/srcdoc|javascript/);
        expect(out).toContain('<iframe src="https://ok.org/embed"></iframe>');
    });

    it('returns harmless content unchanged (byte for byte)', () => {
        expect(neutralizeActiveContent(USER_SAMPLE)).toBe(USER_SAMPLE);
    });
});
