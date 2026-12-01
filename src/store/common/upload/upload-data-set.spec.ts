import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
    HttpClient,
    HttpErrorResponse,
    HttpEvent,
    HttpHandler,
    HttpRequest,
    HttpResponse
} from '@angular/common/http';
import { firstValueFrom, Observable, of, throwError, toArray } from 'rxjs';
import { UploadDataSource } from './upload-data-source';
import { UploadDataSet } from './upload-data-set';
import { UiToastService } from '../../../ui/core/service/ui-toast.service';

interface MockResponse {
    id: string;
}

class TestHttpHandler implements HttpHandler {
    lastRequest: HttpRequest<unknown> | null = null;
    mockResponse: Observable<HttpEvent<unknown>> = of(
        new HttpResponse<MockResponse>({ body: { id: 'test-id' }, status: 200 })
    );

    handle(req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
        this.lastRequest = req;
        return this.mockResponse;
    }
}

describe('UploadDataSet & UploadDataSource', () => {
    let testHandler: TestHttpHandler;
    let httpClient: HttpClient;
    let toastService: UiToastService;

    beforeEach(() => {
        testHandler = new TestHttpHandler();
        httpClient = new HttpClient(testHandler);
        TestBed.configureTestingModule({
            providers: [
                provideTranslateService(),
                UiToastService
            ]
        });
        toastService = TestBed.inject(UiToastService);
    });

    it('should track isFetching and upload file with events observe mode', async () => {
        await TestBed.runInInjectionContext(async () => {            // Clear the previous timeout so it stays visible for duration of the latest occurrence

            const dataSource = new UploadDataSource(httpClient);
            const dataSet = new UploadDataSet(dataSource);

            expect(dataSet.getIsFetchingSignal()()).toBe(false);

            const file = new File(['dummy-content'], 'test.txt', { type: 'text/plain' });
            const formData = new FormData();
            formData.append('file', file);

            const events = await firstValueFrom(
                dataSet.upload('https://example.com/api/upload', formData).pipe(toArray())
            );

            expect(testHandler.lastRequest?.method).toBe('POST');
            expect(testHandler.lastRequest?.url).toBe('https://example.com/api/upload');
            expect(testHandler.lastRequest?.reportUploadProgress).toBe(true);
            expect(events.length).toBe(1);
            expect(dataSet.getIsFetchingSignal()()).toBe(false);
        });
    });

    it('should support uploadFile helper with additional form fields', async () => {
        await TestBed.runInInjectionContext(async () => {
            const dataSource = new UploadDataSource(httpClient);
            const dataSet = new UploadDataSet(dataSource);

            const file = new File(['content'], 'sample.pdf', { type: 'application/pdf' });

            await firstValueFrom(
                dataSet.uploadFile(
                    'https://example.com/api/upload-file',
                    file,
                    'document',
                    { description: 'Sample doc' }
                )
            );

            expect(testHandler.lastRequest?.url).toBe('https://example.com/api/upload-file');
            const body = testHandler.lastRequest?.body;
            expect(body instanceof FormData).toBe(true);
            if (body instanceof FormData) {
                expect(body.has('document')).toBe(true);
                expect(body.get('description')).toBe('Sample doc');
            }
        });
    });

    it('should toast and forward error when upload fails', async () => {
        await TestBed.runInInjectionContext(async () => {
            const addToastSpy = vitest.spyOn(toastService, 'addToast');
            testHandler.mockResponse = throwError(() => new HttpErrorResponse({
                status: 400,
                error: { message: 'Invalid file format' }
            }));

            const dataSource = new UploadDataSource(httpClient);
            const dataSet = new UploadDataSet(dataSource);

            const formData = new FormData();
            let caughtError: unknown = null;
            try {
                await firstValueFrom(dataSet.upload('https://example.com/upload-fail', formData));
            } catch (err: unknown) {
                caughtError = err;
            }

            expect(caughtError instanceof HttpErrorResponse).toBe(true);
            if (caughtError instanceof HttpErrorResponse) {
                expect(caughtError.status).toBe(400);
            }
            expect(addToastSpy).toHaveBeenCalled();
            expect(dataSet.getIsFetchingSignal()()).toBe(false);
        });
    });
});
