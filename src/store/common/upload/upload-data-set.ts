import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseDataSet } from '../base-data-set';
import { UploadDataSource } from './upload-data-source';
import { UploadRequestOptions } from './upload-request-options';

export class UploadDataSet extends BaseDataSet {
    constructor(protected override dataSource: UploadDataSource) {
        super(dataSource);
    }

    upload<RESPONSE = unknown>(
        url: string,
        body: FormData | Blob,
        options?: UploadRequestOptions,
        errorTitleKey?: string
    ): Observable<HttpEvent<RESPONSE>> {
        return this.dataSource.upload<RESPONSE>(url, body, options).pipe(
            this.handleError(errorTitleKey)
        );
    }

    uploadFile<RESPONSE = unknown>(
        url: string,
        file: File,
        fileParamName = 'file',
        additionalFields?: Record<string, string | Blob>,
        options?: UploadRequestOptions,
        errorTitleKey?: string
    ): Observable<HttpEvent<RESPONSE>> {
        return this.dataSource.uploadFile<RESPONSE>(url, file, fileParamName, additionalFields, options).pipe(
            this.handleError(errorTitleKey)
        );
    }

    sendRequest<RESPONSE>(
        request: (client: HttpClient) => Observable<RESPONSE>,
        errorTitleKey?: string
    ): Observable<RESPONSE> {
        return this.dataSource.sendRequest<RESPONSE>(request).pipe(
            this.handleError(errorTitleKey)
        );
    }

    getHttpClient(): HttpClient {
        return this.dataSource.getHttpClient();
    }
}
