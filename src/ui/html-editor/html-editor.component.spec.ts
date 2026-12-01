import {ComponentFixture, TestBed} from '@angular/core/testing';
import {HtmlEditorComponent, normalizeEditorHtml} from './html-editor.component';

const canonical = (html: string): string => {
    const body = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
    const walk = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
        if (node.nodeType !== Node.ELEMENT_NODE) return '';
        const el = node as Element;
        const attrs = Array.from(el.attributes)
            .map(a => [a.name, a.name === 'style' ? a.value.replace(/\s*([:;])\s*/g, '$1').replace(/;$/, '') : a.value])
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([n, v]) => ` ${n}="${v}"`).join('');
        const tag = el.tagName.toLowerCase();
        return `<${tag}${attrs}>${Array.from(el.childNodes).map(walk).join('')}</${tag}>`;
    };
    return Array.from(body.childNodes).map(walk).join('').replace(/>\s+</g, '><').trim();
};

describe('HtmlEditorComponent', () => {
    let fixture: ComponentFixture<HtmlEditorComponent>;
    let component: HtmlEditorComponent;
    const editorHtml = () => (component as any).editor.getHTML() as string;

    beforeEach(async () => {
        await TestBed.configureTestingModule({imports: [HtmlEditorComponent]}).compileComponents();
        fixture = TestBed.createComponent(HtmlEditorComponent);
        component = fixture.componentInstance;
    });

    const load = (html: string) => {
        component.writeValue(html);
        fixture.detectChanges();
    };

    it('treats an empty editor document as empty', () => {
        expect(normalizeEditorHtml('<p></p>')).toBe('');
        expect(normalizeEditorHtml('<p>x</p>')).toBe('<p>x</p>');
    });

    it('always opens in visual mode and does not rewrite content on load', () => {
        const changes: (string | undefined)[] = [];
        component.registerOnChange(v => changes.push(v));
        load('<div class="scene"><p class="indent" style="color: red">Hello</p></div><table><tr><td>x</td></tr></table>');
        expect(component.mode()).toBe('visual');
        expect(changes).toEqual([]);
    });

    const roundTrips: [string, string][] = [
        ['classes and styles on paragraphs and headings', '<h2 class="title" id="t1">Title</h2><p class="indent" style="text-align: center">Text</p>'],
        ['inline spans, sup, small', '<p>a <span class="red" style="color: red">red</span> x<sup>2</sup> <small>tiny</small></p>'],
        ['wrapper with blocks', '<div class="scene"><p>One</p><p>Two</p></div>'],
        ['nested wrappers', '<section class="s"><div class="d"><p>Deep</p></div></section>'],
        ['text-only wrapper', '<div class="note">Just text <em>here</em></div>'],
        ['figure with image and caption', '<figure class="pic"><img src="/a.png" alt="A" data-media-id="m1"><figcaption>Cap</figcaption></figure>'],
        ['tables are kept verbatim', '<table class="t"><tbody><tr><td style="width: 50%">a</td><td>b</td></tr></tbody></table>'],
        ['pre and style blocks are kept verbatim', '<pre class="code">  line 1\n  line 2</pre><style>.x { color: red; }</style>'],
        ['links keep their attributes and get none added', '<p><a href="https://x.org" class="ext" title="X">x</a> <a href="/y">y</a></p>'],
        ['anchors without href', '<p><a id="top" name="top">Top</a></p>'],
        ['list and blockquote attributes', '<ul class="l"><li><p>a</p></li></ul><blockquote class="q"><p>q</p></blockquote>'],
        ['top-level and inline images', '<img src="/top.png" alt="T"><p>Text <img src="/in.png" alt="I"> more</p>'],
        ['hr with class', '<p>a</p><hr class="scene-break"><p>b</p>'],
    ];

    for (const [name, html] of roundTrips) {
        it(`keeps ${name}`, () => {
            load(html);
            expect(canonical(editorHtml())).toBe(canonical(html));
        });
    }

    it('keeps preserved markup after a visual edit', () => {
        const changes: (string | undefined)[] = [];
        component.registerOnChange(v => changes.push(v));
        load('<div class="scene"><p class="indent">Hello</p></div><table><tbody><tr><td>x</td></tr></tbody></table>');

        (component as any).editor.chain().focus('start').insertContent('Oh, ').run();

        const result = changes.at(-1)!;
        expect(result).toContain('<div class="scene"><p class="indent">Oh, Hello</p></div>');
        expect(result).toContain('<table><tbody><tr><td>x</td></tr></tbody></table>');
    });

    it('emits HTML mode edits as-is', () => {
        const changes: (string | undefined)[] = [];
        component.registerOnChange(v => changes.push(v));
        load('<p>raw</p>');
        component.setMode('source');
        fixture.detectChanges();

        const textarea: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
        textarea.value = '<div class="a">raw 2</div>';
        textarea.dispatchEvent(new Event('input'));
        expect(changes).toEqual(['<div class="a">raw 2</div>']);
    });
});
