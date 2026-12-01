import {BOOK_FILE_TASK_ID, BOOK_ID, LIBRARY_ID, PLUGIN_TASK_ID, book, bookFileTask, page, pluginImportTask} from '../../support/data';

describe('Dashboard worker task details', () => {

    beforeEach(() => {
        cy.login();
    });

    it('shows a plugin import with its details, errors and log', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}`,
            {body: pluginImportTask({errors: ['Story 12 failed'], log: 'Imported 40 stories.'})}).as('getTask');
        cy.visit(`/dashboard/workers/tasks/plugin/imports/${PLUGIN_TASK_ID}`);
        cy.wait('@getTask');

        cy.get('app-dashboard-worker-task-details').should('contain.text', 'fimfarchive');
        cy.get('app-dashboard-worker-task-details').should('contain.text', 'index.json');
        cy.get('app-dashboard-worker-task-details').should('contain.text', 'Story 12 failed');
        cy.get('app-dashboard-worker-task-details').should('contain.text', 'Imported 40 stories.');
        // A finished task can't be cancelled.
        cy.get('.cancel-task-btn').should('not.exist');
    });

    it('refreshes the task', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}`, {body: pluginImportTask()}).as('getTask');
        cy.visit(`/dashboard/workers/tasks/plugin/imports/${PLUGIN_TASK_ID}`);
        cy.wait('@getTask');

        cy.get('#refreshTaskBtn .refresh-btn').click();
        cy.wait('@getTask');
    });

    it('cancels a running task', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}`,
            {body: pluginImportTask({status: 'IN_PROGRESS', finishedAt: null})}).as('getTask');
        cy.intercept('POST', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}/cancel`, {statusCode: 200}).as('cancelTask');
        cy.visit(`/dashboard/workers/tasks/plugin/imports/${PLUGIN_TASK_ID}`);
        cy.wait('@getTask');

        cy.get('.cancel-task-btn').click();
        cy.wait('@cancelTask');
        cy.wait('@getTask');
    });

    it('links a book file generation to its book', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/books/files/generator/${BOOK_FILE_TASK_ID}`, {body: bookFileTask()}).as('getTask');
        cy.intercept('GET', `**/storage/v1/books/${BOOK_ID}`, {body: book()}).as('getBook');
        cy.intercept('GET', '**/storage/v1/books/chapters?**', {body: page([])});
        cy.visit(`/dashboard/workers/tasks/book/files/${BOOK_FILE_TASK_ID}`);
        cy.wait('@getTask');

        cy.get('.task-book-link').click();
        cy.wait('@getBook');
        cy.location('pathname').should('eq', `/dashboard/${LIBRARY_ID}/books/${BOOK_ID}`);
    });

    it('explains when the task can not be loaded', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}`,
            {statusCode: 404, body: {status: 404, error: 'Not Found'}}).as('getTask');
        cy.visit(`/dashboard/workers/tasks/plugin/imports/${PLUGIN_TASK_ID}`);
        cy.wait('@getTask');

        cy.get('app-dashboard-worker-task-details').should('contain.text', 'Failed to load task details');
    });
});
