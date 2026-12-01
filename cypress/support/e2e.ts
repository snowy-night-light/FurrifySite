import './commands';

// Turn off CSS transitions and animations in the app under test. daisyUI animates `visibility` / `content-visibility`
// when dialogs, dropdowns and menus open, and Cypress (which checks visibility with Element.checkVisibility())
// treats elements as hidden until such an animation has finished, which in headless runs can exceed its retry time.
Cypress.on('window:before:load', win => {
    win.document.addEventListener('DOMContentLoaded', () => {
        const style = win.document.createElement('style');
        style.setAttribute('data-cypress', 'no-motion');
        style.textContent = '*, *::before, *::after, ::details-content { transition: none !important; animation: none !important; }';
        win.document.head.appendChild(style);
    });
});

// Registered first, so any intercept a spec defines for the same request takes precedence.
beforeEach(() => {
    cy.stubBackend();
});
