import { HttpContext, HttpHeaders, HttpParams } from '@angular/common/http';

export interface UploadRequestOptions {
    method?: 'POST' | 'PUT' | 'PATCH';
    headers?: HttpHeaders | Record<string, string | string[]>;
    params?: HttpParams | Record<string, string | number | boolean | ReadonlyArray<string | number | boolean>>;
    reportProgress?: boolean;
    reportUploadProgress?: boolean;
    withCredentials?: boolean;
    context?: HttpContext;
}
