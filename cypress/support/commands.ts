import {page, libraryStatistics} from './data';

declare global {
    namespace Cypress {
        interface Chainable<Subject = any> {
            login(): Chainable<any>;
            /** Default answers for the calls every dashboard page makes, so specs only stub what they test. */
            stubBackend(): Chainable<any>;
        }
    }
}

Cypress.Commands.add('login', () => {
    cy.log('Bypassing Keycloak authentication for E2E tests (Mocked via AuthService)');
});

Cypress.Commands.add('stubBackend', () => {
    // Sidebar library list and the Manage Libraries page.
    cy.intercept('GET', '**/storage/v1/libraries**', {fixture: 'dashboard/get-libraries.json'});
    cy.intercept('GET', '**/storage/v1/libraries/*/statistics', {body: libraryStatistics()});
    // Worker task lists the navbar's worker tasks button keeps polling.
    cy.intercept('GET', '**/workers/v1/workers/user/**', {body: page([])});
    cy.intercept('GET', '**/workers/v1/workers/user/plugin/import/list', {body: [{provider: 'fimfarchive', name: 'FimFarchive', allowedExtensions: ['json']}]});
});
