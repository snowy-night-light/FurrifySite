describe('Login page', () => {

    beforeEach(() => {
        cy.visit('/login');
    });

    it('should load login page', () => {
        cy.get('#login-btn').should('be.visible');
    });

    it('should navigate to Keycloak login', () => {
        // The Keycloak URL comes from the runtime configuration (env.js), so match the login endpoint on any host.
        cy.intercept('GET', '**/protocol/openid-connect/auth**', {
            statusCode: 200,
            headers: {'content-type': 'text/html'},
            body: '<html><body>Keycloak login</body></html>'
        }).as('keycloakLogin');

        cy.get('#login-btn').click();

        cy.wait('@keycloakLogin').its('request.url').should('include', 'client_id=');
    });
});
