import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {provideTranslateService} from '@ngx-translate/core';
import {DashboardChapterEditComponent} from './chapter-edit/dashboard-chapter-edit.component';
import {DashboardVersionEditComponent} from './version-edit/dashboard-version-edit.component';
import {DashboardBookEditComponent} from './book-edit/dashboard-book-edit.component';
import {BookRating, BookStatus} from '../../../../openapi/generated/storage';
import {of} from 'rxjs';
import {DashboardBooksService} from '../dashboard-books.service';
import {fromDateTimeLocal, parseWholeNumber, toDateTimeLocal} from './editor-form.util';

const booksServiceStub = {
    getCoverUri: () => of({}),
    getBookQuietly: (id: string) => of({id, title: 'Book ' + id})
};

const setup = async <T>(component: new (...args: any[]) => T, data: unknown) => {
    await TestBed.configureTestingModule({
        imports: [component],
        providers: [
            provideTranslateService(), provideHttpClient(), provideHttpClientTesting(),
            {provide: DashboardBooksService, useValue: booksServiceStub}
        ]
    }).compileComponents();
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('data', {data});
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
};

describe('editor-form.util', () => {
    it('round-trips datetime-local values', () => {
        const date = new Date(2026, 10, 20, 11, 30);
        expect(fromDateTimeLocal(toDateTimeLocal(date))?.getTime()).toBe(date.getTime());
        expect(toDateTimeLocal(undefined)).toBe('');
        expect(fromDateTimeLocal('')).toBeUndefined();
    });

    it('parses whole numbers', () => {
        expect(parseWholeNumber(' 12 ')).toBe(12);
        expect(parseWholeNumber('')).toBeNull();
        expect(parseWholeNumber('1.5')).toBeNull();
    });
});

describe('DashboardChapterEditComponent', () => {
    it('suggests the next chapter number and requires a title', async () => {
        const c = await setup(DashboardChapterEditComponent, {chapter: {}, bookId: 'b1', suggestedChapterNumber: 4});
        expect(c.chapterModel().chapterNumber).toBe('4');
        expect(c.isValid).toBe(false);

        c.chapterModel.update(m => ({...m, title: 'Ch 4'}));
        expect(c.isValid).toBe(true);
        expect(c.onSaveReturnValue().values?.title).toBe('Ch 4');
    });

    it('rejects chapter number 0 and prefills edits', async () => {
        const c = await setup(DashboardChapterEditComponent, {chapter: {id: 'c1', title: 'Old', chapterNumber: 2, views: 9}, bookId: 'b1'});
        expect(c.chapterModel().title).toBe('Old');
        expect(c.chapterModel().views).toBe('9');
        c.chapterModel.update(m => ({...m, chapterNumber: '0'}));
        expect(c.isValid).toBe(false);
    });
});

describe('DashboardVersionEditComponent', () => {
    it('prefills a new version from a template and counts words', async () => {
        const c = await setup(DashboardVersionEditComponent, {
            mode: 'create',
            version: {chapterVersion: 2, contentHtml: '<p>Hello brave <b>new</b> world</p>', contentUpdatedAt: new Date(2020, 0, 1)},
            chapterId: 'c1'
        });
        expect(c.versionModel().contentHtml).toContain('Hello');
        expect(c.wordCount()).toBe(4);
        expect(c.versionModel().contentUpdatedAt).not.toBe(toDateTimeLocal(new Date(2020, 0, 1)));
        expect(c.isValid).toBe(true);
    });

    it('requires content with actual words', async () => {
        const c = await setup(DashboardVersionEditComponent, {mode: 'create', version: {}, chapterId: 'c1'});
        expect(c.isValid).toBe(false);
        c.versionModel.update(m => ({...m, contentHtml: '<p>  </p>'}));
        expect(c.isValid).toBe(false);
    });
});

describe('DashboardBookEditComponent', () => {
    it('starts with sensible defaults and requires a title', async () => {
        const c = await setup(DashboardBookEditComponent, {book: {}, libraryId: 'lib'});
        expect(c.bookModel().status).toBe(BookStatus.IN_PROGRESS);
        expect(c.bookModel().rating).toBe(BookRating.UNRATED);
        expect(c.isValid).toBe(false);
        c.bookModel.update(m => ({...m, title: 'A book'}));
        expect(c.isValid).toBe(true);
    });

    it('prefills an existing book', async () => {
        const c = await setup(DashboardBookEditComponent, {
            book: {
                id: 'b1', title: 'Existing', status: BookStatus.COMPLETED, rating: BookRating.TEEN, views: 5, likes: 3,
                tags: [{id: 't1', name: 'romance'}], artists: [{id: 'a1', nicknames: [{nickname: 'Low', priority: 0}, {nickname: 'Main', priority: 10}]}]
            },
            libraryId: 'lib'
        });
        expect(c.bookModel().title).toBe('Existing');
        expect(c.bookModel().tagIds).toEqual(['t1']);
        expect(c.bookModel().likes).toBe('3');
        expect(c.initialArtists()[0].text).toBe('Main');
        expect(c.onSaveReturnValue().coverFile).toBeNull();
    });

    it('resolves prequel titles for display', async () => {
        const c = await setup(DashboardBookEditComponent, {book: {id: 'b1', title: 'X', prequels: ['p1']}, libraryId: 'lib'});
        expect(c.bookModel().prequelIds).toEqual(['p1']);
        expect(c.initialPrequels()[0].text).toBe('Book p1');
    });
});
