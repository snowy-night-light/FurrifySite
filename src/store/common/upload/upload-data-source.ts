import {
    createEnvironmentInjector,
    EnvironmentInjector,
    inject,
    InjectionToken,
    Provider
} from '@angular/core';
import {
    HttpClient,
    HttpEvent,
    HttpHeaders,
    HttpInterceptorFn,
    HttpXhrBackend,
    provideHttpClient,
    withInterceptors,
    withXhr
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseDataSource } from '../base-data-source';
import { UploadRequestOptions } from './upload-request-options';
import { appInterceptors, multipartFormDataInterceptor } from '../../../app/app.interceptors';

export const UPLOAD_INTERCEPTORS = new InjectionToken<readonly HttpInterceptorFn[]>('UPLOAD_INTERCEPTORS');
export const UPLOAD_HTTP_CLIENT = new InjectionToken<HttpClient>('UPLOAD_HTTP_CLIENT');

export function provideUploadClient(): Provider[] {
    return [
        {
            provide: UPLOAD_HTTP_CLIENT,
            useFactory: () => {
                const parentInjector = inject(EnvironmentInjector);
                const customInterceptors = inject(UPLOAD_INTERCEPTORS, { optional: true });
                const interceptorList = customInterceptors ? [...customInterceptors] : [...appInterceptors, multipartFormDataInterceptor];
                const uploadInjector = createEnvironmentInjector([
                    provideHttpClient(
                        withXhr(),
                        withInterceptors(interceptorList)
                    )
                ], parentInjector);
                return uploadInjector.get(HttpClient);
            }
        }
    ];
}

export class UploadDataSource extends BaseDataSource {
    private readonly httpClient: HttpClient;

    constructor(httpClient?: HttpClient) {
        super();
        if (httpClient) {
            this.httpClient = httpClient;
            return;
        }

        const injectedClient = inject(UPLOAD_HTTP_CLIENT, { optional: true });
        if (injectedClient) {
            this.httpClient = injectedClient;
            return;
        }

        let parentInjector: EnvironmentInjector | null = null;
        try {
            parentInjector = inject(EnvironmentInjector);
        } catch {
            parentInjector = null;
        }

        if (parentInjector) {
            const customInterceptors = inject(UPLOAD_INTERCEPTORS, { optional: true });
            const interceptorList = customInterceptors ? [...customInterceptors] : [...appInterceptors, multipartFormDataInterceptor];
            const uploadInjector = createEnvironmentInjector([
                provideHttpClient(
                    withXhr(),
                    withInterceptors(interceptorList)
                )
            ], parentInjector);
            this.httpClient = uploadInjector.get(HttpClient);
        } else {
            this.httpClient = new HttpClient(new HttpXhrBackend({ build: () => new XMLHttpRequest() }));
        }
    }

    upload<RESPONSE = unknown>(
        url: string,
        body: FormData | Blob,
        options?: UploadRequestOptions
    ): Observable<HttpEvent<RESPONSE>> {
        let headers: HttpHeaders;
        if (options?.headers instanceof HttpHeaders) {
            headers = options.headers;
        } else if (options?.headers) {
            headers = new HttpHeaders(options.headers);
        } else {
            headers = new HttpHeaders();
        }

        if (!headers.has('Accept')) {
            headers = headers.set('Accept', 'application/json');
        }

        if (body instanceof FormData) {
            headers = headers.delete('Content-Type');
        }

        const method = options?.method ?? 'POST';

        return this.httpClient.request<RESPONSE>(method, url, {
            body,
            headers,
            params: options?.params,
            observe: 'events',
            reportProgress: options?.reportProgress ?? true,
            reportUploadProgress: options?.reportUploadProgress ?? true,
            withCredentials: options?.withCredentials,
            context: options?.context
        }).pipe(this.track());
    }

    uploadFile<RESPONSE = unknown>(
        url: string,
        file: File,
        fileParamName = 'file',
        additionalFields?: Record<string, string | Blob>,
        options?: UploadRequestOptions
    ): Observable<HttpEvent<RESPONSE>> {
        const formData = new FormData();
        formData.append(fileParamName, file, file.name);
        if (additionalFields) {
            for (const [key, value] of Object.entries(additionalFields)) {
                formData.append(key, value);
            }
        }
        return this.upload<RESPONSE>(url, formData, options);
    }

    sendRequest<RESPONSE>(request: (client: HttpClient) => Observable<RESPONSE>): Observable<RESPONSE> {
        return request(this.httpClient).pipe(this.track());
    }

    getHttpClient(): HttpClient {
        return this.httpClient;
    }
}
