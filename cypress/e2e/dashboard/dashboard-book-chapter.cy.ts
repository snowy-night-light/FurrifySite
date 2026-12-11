import {BOOK_ID, CHAPTER_ID, LIBRARY_ID, book, chapter, decodeSpec, page, version} from '../../support/data';

describe('Dashboard book chapter', () => {

    const OLD_VERSION_ID = 'v0000000-0000-4000-8000-000000000001';
    const NEW_VERSION_ID = 'v0000000-0000-4000-8000-000000000002';
    const versions = [
        // Deliberately listed lowest first: the highest version number must be shown first.
        version({id: OLD_VERSION_ID, chapterVersion: 1, contentHtml: '<p>The quick brown fox jumps over the lazy dog.</p>', contentUpdatedAt: '2026-01-11T10:00:00Z'}),
        version({id: NEW_VERSION_ID, chapterVersion: 2, contentHtml: '<p>The quick red fox jumps over the sleepy dog.</p>', contentUpdatedAt: '2026-02-11T10:00:00Z'})
    ];

    const visit = (versionList: unknown[] = versions) => {
        cy.intercept('GET', `**/storage/v1/books/${BOOK_ID}`, {body: book()}).as('getBook');
        cy.intercept('GET', `**/storage/v1/books/chapters/${CHAPTER_ID}`, {body: chapter()}).as('getChapter');
        cy.intercept('GET', '**/storage/v1/books/chapters/versions?**', {body: page(versionList)}).as('getVersions');
        // Saving a chapter refreshes the cached chapter list.
        cy.intercept('GET', '**/storage/v1/books/chapters?**', {body: page([chapter()])});
        cy.visit(`/dashboard/${LIBRARY_ID}/books/${BOOK_ID}/chapters/${CHAPTER_ID}`);
        cy.wait('@getChapter');
        cy.wait('@getVersions');
    };

    beforeEach(() => {
        cy.login();
    });

    it('loads the versions of this chapter, highest version first', () => {
        visit();

        cy.get('@getVersions').should(record => {
            expect(decodeSpec(record.request.headers['furrify-spec'])).to.include(`chapter.id = ${CHAPTER_ID}`);
            expect(record.request.url).to.include('sort=chapterVersion,desc');
        });
        cy.get('.chapter-content').should('contain.text', 'The quick red fox');
        cy.get('.version-select').should('have.value', NEW_VERSION_ID);
    });

    it('shows another version when picked', () => {
        visit();

        cy.get('.version-select').select(OLD_VERSION_ID);
        cy.get('.chapter-content').should('contain.text', 'The quick brown fox');
    });

    it('highlights the differences between two versions', () => {
        visit();

        cy.get('.compare-versions-btn').click();
        cy.get('.version-diff').should('be.visible');
        cy.get('.version-diff del.version-diff-del').should('contain.text', 'brown');
        cy.get('.version-diff del.version-diff-del').should('contain.text', 'lazy');
        cy.get('.version-diff ins.version-diff-ins').should('contain.text', 'red');
        cy.get('.version-diff ins.version-diff-ins').should('contain.text', 'sleepy');
    });

    it('shows content images from the CDN', () => {
        visit([version({contentHtml: '<p>Look:</p><p><img src="/abc/attachment.jxl" alt="pic"></p>'})]);

        cy.get('.chapter-content img').invoke('attr', 'src').should('match', /^https?:\/\/[^/]+\/abc\/attachment\.jxl$/);
    });

    it('shows an empty state when the chapter has no versions', () => {
        visit([]);

        cy.get('.chapter-content').should('not.exist');
        cy.get('app-dashboard-book-chapter').should('contain.text', 'No content available');
    });

    it('creates a new version based on the current one', () => {
        visit();
        cy.intercept('POST', '**/storage/v1/books/chapters/versions', {statusCode: 201, body: version({id: 'v-new', chapterVersion: 3})}).as('createVersion');

        cy.get('.add-version-btn').click();
        cy.get('.edit-version-dialog app-dashboard-version-edit').should('be.visible');
        cy.get('.edit-version-dialog .ProseMirror').eq(1).should('contain.text', 'The quick red fox');
        cy.get('.edit-version-dialog .ProseMirror').eq(1).type(' A new ending.');
        cy.get('.edit-version-dialog .modal-save-btn').click();

        cy.wait('@createVersion').its('request.body').should(body => {
            expect(body.chapter).to.deep.equal({id: CHAPTER_ID});
            expect(body.contentHtml).to.include('A new ending.');
        });
        cy.wait('@getVersions');
    });

    it('edits the current version', () => {
        visit();
        cy.intercept('PATCH', `**/storage/v1/books/chapters/versions/${NEW_VERSION_ID}`, {body: versions[1]}).as('patchVersion');

        cy.get('.edit-version-btn').click();
        cy.get('.edit-version-dialog .ProseMirror').eq(1).type(' Edited.');
        cy.get('.edit-version-dialog .modal-save-btn').click();

        cy.wait('@patchVersion').its('request.body.contentHtml').should('include', 'Edited.');
    });

    it('edits the chapter', () => {
        visit();
        cy.intercept('PATCH', `**/storage/v1/books/chapters/${CHAPTER_ID}`, {body: chapter({title: 'The Beginning'})}).as('patchChapter');

        cy.get('.edit-chapter-btn').click();
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).should('have.value', 'Chapter One');
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).clear();
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).type('The Beginning');
        cy.get('.edit-chapter-dialog .modal-save-btn').click();

        cy.wait('@patchChapter').its('request.body.title').should('eq', 'The Beginning');
    });

    it('goes back to the book', () => {
        visit();

        cy.get('.back-to-book-btn').click();
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${BOOK_ID}`);
    });
});
