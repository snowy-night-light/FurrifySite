import {BOOK_FILE_TASK_ID, BOOK_ID, CHAPTER_ID, LIBRARY_ID, book, bookFileTask, chapter, decodeSpec, page} from '../../support/data';

describe('Dashboard book details', () => {

    const SECOND_CHAPTER_ID = 'c0000000-0000-4000-8000-000000000002';
    const chapters = [chapter(), chapter({id: SECOND_CHAPTER_ID, title: 'Chapter Two', chapterNumber: 2})];

    const visit = (bookOverrides: Record<string, unknown> = {}, chapterPage: unknown = page(chapters, 1000)) => {
        cy.intercept('GET', `**/storage/v1/books/${BOOK_ID}`, {body: book(bookOverrides)}).as('getBook');
        cy.intercept('GET', '**/storage/v1/books/chapters?**', {body: chapterPage}).as('getChapters');
        cy.visit(`/dashboard/${LIBRARY_ID}/books/${BOOK_ID}`);
        cy.wait('@getBook');
        cy.wait('@getChapters');
    };

    beforeEach(() => {
        cy.login();
    });

    it('shows the book with its author, tags and chapters', () => {
        visit();

        cy.get('.book-title').should('contain.text', 'Pony Quest');
        cy.get('app-dashboard-book-details').should('contain.text', 'Snowy');
        cy.get('app-dashboard-book-details').should('contain.text', 'adventure');
        cy.get('.chapter-row').should('have.length', 2);
        cy.get('.chapter-row').eq(0).should('contain.text', 'Chapter One');
    });

    it('loads the chapters of this book in reading order', () => {
        visit();

        cy.get('app-dashboard-book-details ui-refresh-button .refresh-btn').click();
        cy.wait('@getChapters').should(record => {
            expect(decodeSpec(record.request.headers['furrify-spec'])).to.include(`book.id = ${BOOK_ID}`);
            expect(record.request.url).to.include('sort=chapterNumber,asc');
        });
    });

    it('opens a chapter on row click', () => {
        visit();
        cy.intercept('GET', `**/storage/v1/books/chapters/${CHAPTER_ID}`, {body: chapter()});
        cy.intercept('GET', '**/storage/v1/books/chapters/versions?**', {body: page([])});

        cy.get('.chapter-row').eq(0).click();
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${BOOK_ID}/chapters/${CHAPTER_ID}`);
    });

    it('shows an empty state when the book has no chapters', () => {
        visit({}, page([]));

        cy.get('.chapter-row').should('have.length', 0);
        cy.get('app-dashboard-book-details').should('contain.text', 'No chapters available yet.');
    });

    it('creates a chapter', () => {
        visit();
        cy.intercept('POST', '**/storage/v1/books/chapters', {statusCode: 201, body: chapter({id: 'new-chapter', title: 'Chapter Three'})}).as('createChapter');

        cy.get('.add-chapter-btn').click();
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).type('Chapter Three');
        cy.get('.edit-chapter-dialog .modal-save-btn').click();

        cy.wait('@createChapter').its('request.body').should(body => {
            expect(body.title).to.equal('Chapter Three');
            expect(body.book).to.deep.equal({id: BOOK_ID});
        });
        cy.wait('@getChapters');
    });

    it('edits a chapter from the list', () => {
        visit();
        cy.intercept('PATCH', `**/storage/v1/books/chapters/${CHAPTER_ID}`, {body: chapter({title: 'Chapter 1: Renamed'})}).as('patchChapter');

        cy.get('.chapter-row').eq(0).find('.edit-chapter-row-btn').click();
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).should('have.value', 'Chapter One');
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).clear();
        cy.get('.edit-chapter-dialog input[type="text"]').eq(0).type('Chapter 1: Renamed');
        cy.get('.edit-chapter-dialog .modal-save-btn').click();

        cy.wait('@patchChapter').its('request.body.title').should('eq', 'Chapter 1: Renamed');
        cy.wait('@getChapters');
        // Editing from the list must not navigate into the chapter.
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${BOOK_ID}`);
    });

    it('edits the book', () => {
        visit();
        // Saving refreshes the cached book list too.
        cy.intercept('GET', '**/storage/v1/books?**', {body: page([book()])});
        cy.intercept('PATCH', `**/storage/v1/books/${BOOK_ID}`, {body: book({title: 'Pony Quest II'})}).as('patchBook');

        cy.get('.edit-book-btn').click();
        cy.get('.edit-book-dialog app-dashboard-book-edit input[type="text"]').eq(0).should('have.value', 'Pony Quest');
        cy.get('.edit-book-dialog app-dashboard-book-edit input[type="text"]').eq(0).clear();
        cy.get('.edit-book-dialog app-dashboard-book-edit input[type="text"]').eq(0).type('Pony Quest II');
        cy.get('.edit-book-dialog .modal-save-btn').click();

        cy.wait('@patchBook').its('request.body.title').should('eq', 'Pony Quest II');
        cy.wait('@getBook');
    });

    it('shows that files are being generated while the worker task runs', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/books/files/generator/${BOOK_FILE_TASK_ID}`, {body: bookFileTask({status: 'IN_PROGRESS', finishedAt: null})}).as('getTask');
        visit({activeWorkerTaskId: BOOK_FILE_TASK_ID});

        cy.wait('@getTask');
        cy.get('app-dashboard-book-details').should('contain.text', 'Generating files...');
    });

    it('shows that generation failed', () => {
        visit({fileGenerationFailed: true});
        cy.get('app-dashboard-book-details').should('contain.text', 'Generation Failed');
    });

    it('downloads a generated file', () => {
        cy.intercept('GET', '**/attachments/v1/files/att-epub', {body: {id: 'att-epub', fileName: 'book.epub', fileUri: '/att-epub/book.epub'}}).as('getAttachment');
        cy.intercept('GET', '**/att-epub/book.epub', {body: 'epub-bytes', headers: {'content-type': 'application/epub+zip'}}).as('downloadFile');
        visit({formatReferenceIds: {epub: 'att-epub'}});

        cy.get('.download-btn').click();
        cy.get('.download-format-btn').eq(0).click();
        cy.wait('@getAttachment');
        cy.wait('@downloadFile');
    });

    it('offers loading more chapters for very long books', () => {
        visit({}, page(chapters, 1000, 1500));

        cy.get('.load-more-chapters-btn').click();
        cy.wait('@getChapters').its('request.url').should('include', 'page=1');
    });

    it('goes back to the book list', () => {
        visit();
        cy.intercept('GET', '**/storage/v1/books?**', {body: page([book()])}).as('getBooks');

        cy.get('.back-to-books-btn').click();
        cy.wait('@getBooks');
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books`);
    });
});
