import {LIBRARY_ID, libraryStatistics, page} from '../../support/data';

describe('Dashboard libraries', () => {

    const visit = () => {
        cy.visit('/dashboard/libraries');
        cy.wait('@getLibraries');
    };

    beforeEach(() => {
        cy.login();

        cy.intercept('GET', '**/storage/v1/libraries**', {fixture: 'dashboard/get-libraries.json'}).as('getLibraries');
        cy.intercept('GET', '**/storage/v1/libraries/*/statistics', {body: libraryStatistics({booksCount: 12, artistsCount: 7})}).as('getStatistics');
    });

    it('lists libraries with their statistics', () => {
        visit();
        cy.wait('@getStatistics');

        cy.get('.library-card').should('have.length', 2);
        cy.get('.library-card').eq(0).should('contain.text', 'Favourites');
        cy.get('.library-card').eq(0).should('contain.text', '12');
        cy.get('.library-card').eq(0).should('contain.text', '7');
    });

    it('shows an empty state with a create button when there are no libraries', () => {
        cy.intercept('GET', '**/storage/v1/libraries**', {body: page([])}).as('getLibraries');
        visit();

        cy.get('.library-card').should('have.length', 0);
        cy.get('.add-first-library-btn').click();
        cy.get('.edit-library-dialog app-dashboard-library-edit').should('be.visible');
    });

    it('refreshes libraries on refresh button click', () => {
        visit();

        cy.get('app-dashboard-libraries ui-refresh-button .refresh-btn').click();
        cy.wait('@getLibraries');
    });

    it('creates a library', () => {
        visit();
        cy.intercept('POST', '**/storage/v1/libraries', {statusCode: 201, body: {id: 'new-library', title: 'Comics'}}).as('createLibrary');

        cy.get('.add-library-btn').click();
        cy.get('.edit-library-dialog input[type="text"]').type('Comics');
        cy.get('.edit-library-dialog .modal-save-btn').click();

        cy.wait('@createLibrary').its('request.body').should('deep.equal', {title: 'Comics', likesEnabled: true, dislikesEnabled: false});
        cy.wait('@getLibraries');
    });

    it('does not allow saving a library without a name', () => {
        visit();

        cy.get('.add-library-btn').click();
        cy.get('.edit-library-dialog input[type="text"]').type('x');
        cy.get('.edit-library-dialog input[type="text"]').clear();

        cy.get('.edit-library-dialog .modal-save-btn').should('be.disabled');
    });

    it('edits a library', () => {
        visit();
        cy.intercept('PATCH', `**/storage/v1/libraries/${LIBRARY_ID}`, {body: {id: LIBRARY_ID, title: 'Favourite books'}}).as('patchLibrary');

        cy.get('.library-card').eq(0).find('.edit-library-btn').click();
        cy.get('.edit-library-dialog input[type="text"]').should('have.value', 'Favourites');
        cy.get('.edit-library-dialog input[type="text"]').clear();
        cy.get('.edit-library-dialog input[type="text"]').type('Favourite books');
        cy.get('.edit-library-dialog input[type="checkbox"]').eq(1).check();
        cy.get('.edit-library-dialog .modal-save-btn').click();

        cy.wait('@patchLibrary').its('request.body').should('deep.equal', {title: 'Favourite books', likesEnabled: false, dislikesEnabled: true});
        cy.wait('@getLibraries');
    });

    it('clears the selected parts of a library after typing its name', () => {
        visit();
        cy.intercept('POST', `**/storage/v1/libraries/${LIBRARY_ID}/clear**`, {statusCode: 202}).as('clearLibrary');

        cy.get('.library-card').eq(0).find('.clear-library-btn').click();
        cy.get('.clear-library-dialog input[type="checkbox"]').eq(0).check();
        cy.get('.clear-library-dialog input[type="checkbox"]').eq(3).check();
        cy.get('.clear-library-dialog .modal-save-btn').should('be.disabled');

        cy.get('.clear-library-dialog input[type="text"]').type('Favourites');
        cy.get('.clear-library-dialog .modal-save-btn').click();

        cy.wait('@clearLibrary').its('request.url').should('include', 'parts=BOOKS').and('include', 'parts=TAGS');
        cy.wait('@getLibraries');
    });

    it('deletes a library after typing its name and closes the dialog', () => {
        visit();
        cy.intercept('DELETE', `**/storage/v1/libraries/${LIBRARY_ID}`, {statusCode: 202}).as('deleteLibrary');

        cy.get('.library-card').eq(0).find('.delete-library-btn').click();
        cy.get('.delete-library-dialog .modal-save-btn').should('be.disabled');
        cy.get('.delete-library-dialog input[type="text"]').type('Wrong name');
        cy.get('.delete-library-dialog .modal-save-btn').should('be.disabled');

        cy.get('.delete-library-dialog input[type="text"]').clear();
        cy.get('.delete-library-dialog input[type="text"]').type('Favourites');
        cy.get('.delete-library-dialog .modal-save-btn').click();

        cy.wait('@deleteLibrary');
        cy.wait('@getLibraries');
        cy.get('.delete-library-dialog dialog').should('not.have.attr', 'open');
    });

    it('shows a library scheduled for removal as busy, without actions', () => {
        cy.fixture('dashboard/get-libraries.json').then(libraries => {
            libraries.content[0].scheduledForRemoval = true;
            cy.intercept('GET', '**/storage/v1/libraries**', {body: libraries}).as('getLibraries');
        });
        visit();

        cy.get('.library-card').eq(0).find('.library-removal-badge').should('be.visible');
        cy.get('.library-card').eq(0).find('.delete-library-btn').should('not.exist');
        cy.get('.library-card').eq(0).find('.clear-library-btn').should('not.exist');
        cy.get('.library-card').eq(1).find('.delete-library-btn').should('exist');
    });
});
