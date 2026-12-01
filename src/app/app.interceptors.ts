import { HttpInterceptorFn } from '@angular/common/http';
import { Provider } from '@angular/core';
import {
    createInterceptorCondition,
    INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
    IncludeBearerTokenCondition,
    includeBearerTokenInterceptor
} from 'keycloak-angular';
import { environment } from '../environments/environment';

export const multipartFormDataInterceptor: HttpInterceptorFn = (req, next) => {
    if (req.body instanceof FormData) {
        const modifiedReq = req.clone({
            headers: req.headers.delete('Content-Type')
        });
        return next(modifiedReq);
    }
    return next(req);
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the gateway origin itself and anything under it, but not look-alike hosts. */
export const createGatewayUrlPattern = (gatewayUrl: string) =>
    new RegExp(`^${escapeRegExp(gatewayUrl.replace(/\/+$/, ''))}(?:[/?#]|$)`, 'i');

export const gatewayUrlPattern = createGatewayUrlPattern(environment.gatewayUrl);

export const urlCondition = createInterceptorCondition<IncludeBearerTokenCondition>({
    urlPattern: gatewayUrlPattern,
    bearerPrefix: 'Bearer'
});

export const provideBearerTokenConfig = (): Provider => ({
    provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
    useValue: [urlCondition]
});

export const isCypress = typeof window !== 'undefined' && 'Cypress' in window;
export const appInterceptors: readonly HttpInterceptorFn[] = isCypress ? [] : [includeBearerTokenInterceptor];
