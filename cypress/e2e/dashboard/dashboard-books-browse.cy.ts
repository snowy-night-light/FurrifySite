import {BOOK_ID, LIBRARY_ID, book, decodeSpec, page} from '../../support/data';

describe('Dashboard books browse', () => {

    const SECOND_BOOK_ID = 'b0000000-0000-4000-8000-000000000002';
    const books = [
        book(),
        book({id: SECOND_BOOK_ID, title: 'Second Story', status: 'COMPLETED', rating: 'SAFE', artists: [], tags: []})
    ];

    beforeEach(() => {
        cy.login();
        cy.intercept('GET', '**/storage/v1/books?**', {body: page(books, 20, 45)}).as('getBooks');
        cy.visit(`/dashboard/${LIBRARY_ID}/books`);
        cy.wait('@getBooks');
    });

    it('lists books with their author, status and tags', () => {
        cy.get('.book-card').should('have.length', 2);
        cy.get('.book-card').eq(0).should('contain.text', 'Pony Quest');
        // The author shown is the highest-priority nickname.
        cy.get('.book-card').eq(0).find('.book-author').should('contain.text', 'Snowy');
        cy.get('.book-card').eq(0).should('contain.text', 'adventure');
        cy.get('.book-card').eq(1).find('.book-author').should('contain.text', 'Unknown');
    });

    it('requests only books of the current library', () => {
        cy.get('app-dashboard-books-browse ui-refresh-button .refresh-btn').click();
        cy.wait('@getBooks').its('request.headers').should(headers => {
            expect(decodeSpec(headers['furrify-spec'])).to.include(LIBRARY_ID);
        });
    });

    it('searches books by title text', () => {
        cy.get('.search-bar').find('input').type('pony');

        cy.wait('@getBooks').its('request.headers').should(headers => {
            expect(decodeSpec(headers['furrify-spec'])).to.include('%pony%');
        });
        cy.location('search').should('include', 'query=pony');
    });

    it('searches books of an author when the author is clicked', () => {
        cy.get('.book-card').eq(0).find('.book-author').click();

        cy.wait('@getBooks').its('request.headers').should(headers => {
            expect(decodeSpec(headers['furrify-spec'])).to.include('artists.nicknames.nickname =^ Snowy');
        });
    });

    it('switches between grid and list view', () => {
        cy.get('.book-card').eq(0).should('have.class', 'flex-col');
        cy.get('.view-list-btn').click();
        cy.location('search').should('include', 'view=list');
        cy.get('.book-card').eq(0).should('have.class', 'sm:flex-row');
        cy.get('.view-grid-btn').click();
        cy.location('search').should('include', 'view=grid');
    });

    it('sorts by views and toggles the sort direction', () => {
        cy.get('.sort-select').select('views');
        cy.wait('@getBooks').its('request.url').should('include', 'sort=views,desc');

        cy.get('.sort-direction-btn').click();
        cy.wait('@getBooks').its('request.url').should('include', 'sort=views,asc');
    });

    it('pages through results', () => {
        cy.get('ui-pagination').contains('button', '2').click();
        cy.wait('@getBooks').its('request.url').should('include', 'page=1');
        cy.location('search').should('include', 'page=1');
    });

    it('opens book details on card click', () => {
        cy.intercept('GET', '**/storage/v1/books/chapters?**', {body: page([])});
        // Details show the cached list entry at once, then refetch the book for fresh generation flags.
        cy.intercept('GET', `**/storage/v1/books/${BOOK_ID}`, {body: book()}).as('getBook');
        cy.get('.book-card').eq(0).click();
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${BOOK_ID}`);
        cy.get('.book-title').should('contain.text', 'Pony Quest');
        cy.wait('@getBook');
    });

    it('creates a book and opens it', () => {
        const NEW_ID = 'b0000000-0000-4000-8000-0000000000ff';
        cy.intercept('POST', '**/storage/v1/books', {statusCode: 201, body: book({id: NEW_ID, title: 'Brand New'})}).as('createBook');
        cy.intercept('GET', `**/storage/v1/books/${NEW_ID}`, {body: book({id: NEW_ID, title: 'Brand New'})});
        cy.intercept('GET', '**/storage/v1/books/chapters?**', {body: page([])});

        cy.get('.add-book-btn').click();
        cy.get('.edit-book-dialog app-dashboard-book-edit').should('be.visible');
        cy.get('.edit-book-dialog app-dashboard-book-edit input[type="text"]').eq(0).type('Brand New');
        cy.get('.edit-book-dialog .modal-save-btn').click();

        cy.wait('@createBook').its('request.body').should(body => {
            expect(body.title).to.equal('Brand New');
            expect(body.library).to.deep.equal({id: LIBRARY_ID});
        });
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${NEW_ID}`);
    });

    it('does not allow creating a book without a title', () => {
        cy.get('.add-book-btn').click();
        cy.get('.edit-book-dialog .modal-save-btn').should('be.disabled');
    });

    it('uploads a file and schedules a plugin import', () => {
        cy.intercept('POST', '**/attachments/v1/files', {statusCode: 201, body: {id: 'att-1', fileName: 'get-libraries.json'}}).as('uploadFile');
        cy.intercept('POST', '**/workers/v1/workers/user/plugin/import', {statusCode: 201, body: {id: 'task-1', status: 'NOT_STARTED'}}).as('scheduleImport');

        cy.get('.book-actions-menu').click();
        cy.get('.import-books-btn').click();
        cy.get('.import-books-dialog app-dashboard-books-import').should('be.visible');
        cy.get('.import-books-dialog input[type="file"]').selectFile('cypress/fixtures/dashboard/get-libraries.json', {force: true});
        cy.get('.import-books-dialog .modal-save-btn').click();

        cy.wait('@uploadFile');
        cy.wait('@scheduleImport').its('request.body').should(body => {
            expect(body.provider).to.equal('fimfarchive');
            expect(body.fileReferenceId).to.equal('att-1');
            expect(body.destinationLibraryReferenceId).to.equal(LIBRARY_ID);
        });
    });
});
