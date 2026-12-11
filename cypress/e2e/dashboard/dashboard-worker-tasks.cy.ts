import {BOOK_FILE_TASK_ID, PLUGIN_TASK_ID, bookFileTask, decodeSpec, page, pluginImportTask} from '../../support/data';

describe('Dashboard worker tasks list', () => {

    // The tasks page asks for 20 per page; the navbar's worker tasks button polls the same endpoints with other sizes.
    const PAGE_QUERY = {size: '20'};

    beforeEach(() => {
        cy.login();
        cy.intercept({method: 'GET', url: '**/workers/v1/workers/user/plugin/import?**', query: PAGE_QUERY},
            {body: page([pluginImportTask({status: 'IN_PROGRESS', finishedAt: null})], 20)}).as('getImports');
        cy.intercept({method: 'GET', url: '**/workers/v1/workers/user/books/files/generator?**', query: PAGE_QUERY},
            {body: page([bookFileTask({errors: ['Cover missing'], warnings: ['Slow']})], 20)}).as('getBookFiles');
        cy.visit('/dashboard/workers/tasks');
        cy.wait('@getImports');
        cy.wait('@getBookFiles');
    });

    it('lists plugin imports and book file generations', () => {
        cy.get('.task-row').should('have.length', 2);
        cy.get('.task-row').eq(0).should('contain.text', 'fimfarchive');
        cy.get('app-dashboard-worker-tasks').should('contain.text', '1 error');
        cy.get('app-dashboard-worker-tasks').should('contain.text', '1 warning');
    });

    it('only asks for recently finished or still active tasks by default, and for all of them when chosen', () => {
        cy.get('@getImports').its('request.headers').should(headers => {
            const spec = decodeSpec(headers['furrify-spec']);
            expect(spec).to.include('finishedAt >=');
            expect(spec).to.include('status = IN_PROGRESS');
        });

        cy.get('.time-filter select').select('all');
        cy.wait('@getImports').its('request.headers').should(headers => {
            expect(decodeSpec(headers['furrify-spec'])).not.to.include('finishedAt');
        });
    });

    it('filters by status', () => {
        cy.get('.status-filter select').select('FAILED');
        cy.wait('@getImports').its('request.headers').should(headers => {
            expect(decodeSpec(headers['furrify-spec'])).to.include('status = FAILED');
        });
    });

    it('filters by source', () => {
        cy.get('.source-filter select').select('plugin-import');
        cy.get('.task-row').should('have.length', 1);
        cy.get('.task-row').eq(0).should('contain.text', 'fimfarchive');
    });

    it('sorts by another field and direction', () => {
        cy.get('.sort-field-filter select').select('startedAt');
        cy.wait('@getImports').its('request.url').should('include', 'sort=startedAt,desc');

        cy.get('.sort-direction-filter select').select('asc');
        cy.wait('@getImports').its('request.url').should('include', 'sort=startedAt,asc');
    });

    it('cancels an active task', () => {
        cy.intercept('POST', `**/workers/v1/workers/user/plugin/import/${PLUGIN_TASK_ID}/cancel`, {statusCode: 200}).as('cancelImport');

        // Only the running import can be cancelled.
        cy.get('.cancel-task-btn').should('have.length', 1);
        cy.get('.task-row').eq(0).find('.cancel-task-btn').click();

        cy.wait('@cancelImport');
        cy.wait('@getImports');
        // Cancelling must not open the task.
        cy.location('pathname').should('eq', '/dashboard/workers/tasks');
    });

    it('opens task details on row click', () => {
        cy.intercept('GET', `**/workers/v1/workers/user/books/files/generator/${BOOK_FILE_TASK_ID}`, {body: bookFileTask()});

        cy.get('.task-row').eq(1).click();
        cy.location('pathname').should('eq', `/dashboard/workers/tasks/book/files/${BOOK_FILE_TASK_ID}`);
    });
});
