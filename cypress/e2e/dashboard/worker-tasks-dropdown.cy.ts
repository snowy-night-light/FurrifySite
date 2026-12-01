import {BOOK_ID, PLUGIN_TASK_ID, book, bookFileTask, page, pluginImportTask} from '../../support/data';

describe('Worker tasks dropdown', () => {

    const runningImport = pluginImportTask({status: 'IN_PROGRESS', startedAt: new Date(Date.now() - 65_000).toISOString(), finishedAt: null});

    beforeEach(() => {
        cy.login();
        // Active imports (and every other import list request) return one running import.
        cy.intercept('GET', '**/workers/v1/workers/user/plugin/import?**', {body: page([runningImport])}).as('getImports');
        cy.intercept('GET', '**/workers/v1/workers/user/books/files/generator?**', {body: page([bookFileTask({status: 'FAILED', errors: ['Broken cover']})])}).as('getBookFiles');
        cy.intercept('GET', '**/storage/v1/user/**/statistics', {fixture: 'dashboard/get-user-statistics.json'});
        // Book file tasks are titled with their book's title.
        cy.intercept('GET', `**/storage/v1/books/${BOOK_ID}`, {body: book()});
        cy.visit('/dashboard/overview');
        cy.wait('@getImports');
    });

    it('shows a spinner on the navbar button while a task is active', () => {
        cy.get('.worker-tasks-btn .loading-spinner').should('exist');
    });

    it('lists running and recent tasks when opened', () => {
        cy.get('.worker-tasks-btn').click();

        cy.get('app-worker-tasks-dropdown').should('be.visible');
        cy.get('app-worker-tasks-dropdown .worker-task-row').should('have.length.at.least', 1);
        cy.get('app-worker-tasks-dropdown').should('contain.text', 'index.json');
        cy.get('app-worker-tasks-dropdown').should('contain.text', 'Pony Quest');
        // Running time counted from the task's start.
        cy.get('app-worker-tasks-dropdown').should('contain.text', '1:0');
    });

    it('cancels a running task from the dropdown', () => {
        cy.intercept('POST', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}/cancel`, {statusCode: 200}).as('cancelImport');

        cy.get('.worker-tasks-btn').click();
        cy.get('app-worker-tasks-dropdown .cancel-worker-task-btn').first().click();

        cy.wait('@cancelImport');
        // The dropdown stays open while cancelling.
        cy.get('app-worker-tasks-dropdown').should('be.visible');
    });

    it('opens the full task list', () => {
        cy.get('.worker-tasks-btn').click();
        cy.get('app-worker-tasks-dropdown .view-all-tasks-btn').click();

        cy.location('pathname').should('eq', '/dashboard/workers/tasks');
    });
});
