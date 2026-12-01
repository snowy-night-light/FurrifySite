import {ApplicationConfig, provideBrowserGlobalErrorListeners} from '@angular/core';
import {provideRouter} from '@angular/router';
import {provideTranslateService} from '@ngx-translate/core';
import {provideTranslateHttpLoader} from '@ngx-translate/http-loader';
import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {routes} from './app.routes';
import {
    provideKeycloak,
    withAutoRefreshToken,
    AutoRefreshTokenService,
    UserActivityService
} from 'keycloak-angular';
import {environment} from '../environments/environment';
import {provideStorageClient} from '../openapi/generated/storage';
import {provideAttachmentClient} from '../openapi/generated/attachment';
import {provideWorkerClient} from '../openapi/generated/worker';
import {appInterceptors, isCypress, multipartFormDataInterceptor, provideBearerTokenConfig} from './app.interceptors';
import {provideUploadClient} from '../store/common/upload';

export const appConfig: ApplicationConfig = {
    providers: [
        provideHttpClient(withInterceptors([...appInterceptors, multipartFormDataInterceptor])),
        provideUploadClient(),
        provideTranslateService({
            loader: provideTranslateHttpLoader({prefix: '/translations/', suffix: '.json'}),
            fallbackLang: 'en-US',
            lang: 'en-US'
        }),
        provideStorageClient({
            basePath: environment.gatewayUrl + '/storage',
        }),
        provideAttachmentClient({
            basePath: environment.gatewayUrl + '/attachments',
        }),
        provideWorkerClient({
            basePath: environment.gatewayUrl + '/workers',
        }),
        provideKeycloak({
            config: {
                url: environment.keycloakUrl,
                realm: environment.keycloakRealm,
                clientId: environment.keycloakClientId
            },
            // Under Cypress the session is mocked (see AuthService), so skip the silent check-sso: it would make
            // every test wait on a real Keycloak. Init still runs, so the login button can redirect to Keycloak.
            initOptions: isCypress ? {checkLoginIframe: false} : {
                onLoad: 'check-sso',
                silentCheckSsoRedirectUri: window.location.origin + '/silent-check-sso.html',
                // The session-check iframe is loaded before the login callback is processed and has no timeout,
                // so a slow Keycloak delays (or blocks) startup; token refresh already detects ended sessions.
                checkLoginIframe: false,
                // Default 10s; give a busy Keycloak more time for the silent check-sso before treating it as failed.
                messageReceiveTimeout: 30000
            },
            features: [
                withAutoRefreshToken({
                    onInactivityTimeout: 'logout',
                    sessionTimeout: 1200000
                })
            ],
            providers: [
                AutoRefreshTokenService,
                UserActivityService
            ]
        }),
        provideBearerTokenConfig(),
        provideBrowserGlobalErrorListeners(),
        provideRouter(routes)
    ]
};
