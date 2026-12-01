const RETRYABLE_ERRORS = new Set(['temporarily_unavailable', 'server_error']);

/**
 * Whether the page was loaded as Keycloak's login redirect carrying a code (…#state=…&code=…) or a retryable
 * server error.
 *
 * Captured when this module is first evaluated, i.e. before Angular bootstraps and before keycloak-js removes
 * those parameters from the URL. main.ts imports it first to guarantee that order.
 */
export const LOADED_FROM_AUTH_CALLBACK: boolean = (() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(
        [window.location.hash.replace(/^#/, ''), window.location.search.replace(/^\?/, '')].filter(Boolean).join('&')
    );
    if (!params.has('state')) return false;
    return params.has('code') || RETRYABLE_ERRORS.has(params.get('error') ?? '');
})();

const RETRY_KEY = 'furrify.authCallbackRetries';
const RETRY_WINDOW_MS = 2 * 60_000;
export const MAX_AUTH_CALLBACK_RETRIES = 2;

interface RetryState {
    count: number;
    since: number;
}

const read = (): RetryState => {
    const state = JSON.parse(sessionStorage.getItem(RETRY_KEY) ?? 'null') as RetryState | null;
    if (state && Date.now() - state.since < RETRY_WINDOW_MS) return state;

    return {count: 0, since: Date.now()};
};

export const authCallbackRetryCount = (): number => read().count;

export const recordAuthCallbackRetry = (): void => {
    const state = read();
    sessionStorage.setItem(RETRY_KEY, JSON.stringify({count: state.count + 1, since: state.since}));
};

export const clearAuthCallbackRetries = (): void => {
    sessionStorage.removeItem(RETRY_KEY);
};
