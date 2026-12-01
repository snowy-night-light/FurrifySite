import {diffVersionHtml} from './version-diff';

const dels = (html: string) => [...html.matchAll(/<del class="version-diff-del">(.*?)<\/del>/g)].map(m => m[1]);
const inss = (html: string) => [...html.matchAll(/<ins class="version-diff-ins">(.*?)<\/ins>/g)].map(m => m[1]);

describe('diffVersionHtml', () => {
    it('marks nothing for identical text', () => {
        const d = diffVersionHtml('<p>Same <b>text</b> here.</p>', '<p>Same <b>text</b> here.</p>');
        expect(d.addedWords + d.removedWords).toBe(0);
        expect(d.newHtml).toBe('<p>Same <b>text</b> here.</p>');
    });

    it('highlights a changed word on both sides and keeps markup', () => {
        const d = diffVersionHtml(
            '<p class="a" style="color: red">The quick brown fox.</p>',
            '<p class="a" style="color: red">The quick red fox.</p>'
        );
        expect(dels(d.oldHtml)).toEqual(['brown']);
        expect(inss(d.newHtml)).toEqual(['red']);
        expect(d.newHtml).toContain('<p class="a" style="color: red">The quick <ins');
        expect(d.addedWords).toBe(1);
        expect(d.removedWords).toBe(1);
    });

    it('merges consecutive changed words into one highlight', () => {
        const d = diffVersionHtml('<p>Hello world.</p>', '<p>Hello brave new world.</p>');
        expect(inss(d.newHtml)).toEqual(['brave new']);
        expect(dels(d.oldHtml)).toEqual([]);
    });

    it('handles changes across paragraphs and formatting', () => {
        const d = diffVersionHtml(
            '<p>One two three.</p><p>Four <em>five</em> six.</p>',
            '<p>One three.</p><p>Four <em>five</em> six seven.</p>'
        );
        expect(dels(d.oldHtml)).toEqual(['two']);
        expect(inss(d.newHtml)).toEqual(['seven']);
        expect(d.newHtml).toContain('<em>five</em>');
    });

    it('treats punctuation as separate tokens', () => {
        const d = diffVersionHtml('<p>Yes.</p>', '<p>Yes!</p>');
        expect(dels(d.oldHtml)).toEqual(['.']);
        expect(inss(d.newHtml)).toEqual(['!']);
    });

    it('finds a minimal diff in longer text', () => {
        const words = Array.from({length: 3000}, (_, i) => 'w' + i);
        const changed = [...words];
        changed.splice(1500, 1, 'CHANGED');
        changed.splice(10, 0, 'INSERTED');
        const d = diffVersionHtml(`<p>${words.join(' ')}</p>`, `<p>${changed.join(' ')}</p>`);
        expect(d.coarse).toBe(false);
        expect(inss(d.newHtml)).toEqual(['INSERTED', 'CHANGED']);
        expect(dels(d.oldHtml)).toEqual(['w1500']);
    });

    it('falls back to coarse marking for completely different long texts', () => {
        const a = Array.from({length: 2500}, (_, i) => 'a' + i).join(' ');
        const b = Array.from({length: 2500}, (_, i) => 'b' + i).join(' ');
        const d = diffVersionHtml(`<p>${a}</p>`, `<p>${b}</p>`);
        expect(d.coarse).toBe(true);
        expect(d.addedWords).toBe(2500);
        expect(d.removedWords).toBe(2500);
    });
});
