import {LIBRARY_ID, page} from '../../support/data';

describe('Dashboard navigation', () => {

    beforeEach(() => {
        cy.login();
        // Cypress' default 1000px viewport is below the `lg` breakpoint, where the sidebar collapses into a menu.
        cy.viewport(1280, 800);
        cy.intercept('GET', '**/storage/v1/libraries**', {fixture: 'dashboard/get-libraries.json'}).as('getLibraries');
        cy.intercept('GET', '**/storage/v1/user/**/statistics', {fixture: 'dashboard/get-user-statistics.json'});
        cy.visit('/');
        cy.wait('@getLibraries');
    });

    it('opens the overview by default', () => {
        cy.location('pathname').should('eq', '/dashboard/overview');
    });

    it('lists the libraries in the sidebar and refreshes them', () => {
        cy.get('ui-sidebar').should('contain.text', 'Favourites');
        cy.get('ui-sidebar').should('contain.text', 'Personal');

        cy.get('ui-sidebar ui-refresh-button .refresh-btn').click();
        cy.wait('@getLibraries');
    });

    it('opens a library section from the sidebar', () => {
        cy.intercept('GET', '**/storage/v1/books?**', {body: page([])}).as('getBooks');

        cy.contains('ui-sidebar summary', 'Favourites').click();
        cy.get(`ui-sidebar a[href="/dashboard/${LIBRARY_ID}/books"]`).click();

        cy.wait('@getBooks');
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books`);
    });

    it('opens Manage Libraries from the sidebar', () => {
        cy.get('ui-sidebar a[href="/dashboard/libraries"]').click();
        cy.location('pathname').should('eq', '/dashboard/libraries');
        cy.get('app-dashboard-libraries').should('be.visible');
    });

    it('opens the sidebar from the menu button on small screens', () => {
        cy.viewport(390, 800);
        cy.get('ui-sidebar button[aria-label="Toggle Menu"]').click();
        cy.get('ui-sidebar a[href="/dashboard/libraries"]').click();
        cy.location('pathname').should('eq', '/dashboard/libraries');
    });

    it('switches the color theme', () => {
        // daisyUI's theme controller: the checkbox is visually hidden inside the sun/moon toggle.
        cy.get('.theme-controller').should('not.be.checked');
        cy.get('.theme-toggle').click();
        cy.get('.theme-controller').should('be.checked');
        cy.get('.theme-toggle').click();
        cy.get('.theme-controller').should('not.be.checked');
    });

    it('shows the language menu', () => {
        cy.get('.language-menu-btn').click();
        cy.get('ui-navbar').should('contain.text', 'English');
    });

    it('signs out through Keycloak from the user menu', () => {
        cy.intercept('GET', '**/protocol/openid-connect/logout**', {
            statusCode: 200,
            headers: {'content-type': 'text/html'},
            body: '<html><body>Signed out</body></html>'
        }).as('keycloakLogout');

        cy.get('.user-menu-btn').click();
        cy.contains('.user-menu-item', 'Logout').click();

        cy.wait('@keycloakLogout');
    });
});
