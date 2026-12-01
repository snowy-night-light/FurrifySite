import { InjectionToken } from "@angular/core";
import { HttpInterceptor, HttpContextToken } from "@angular/common/http";

/**
 * Injection token for the Worker client base API path
 */
export const BASE_PATH_WORKER = new InjectionToken<string>('BASE_PATH_WORKER', {
    providedIn: 'root',
    factory: () => '/api', // Default fallback
});
/**
 * Injection token for the Worker client HTTP interceptor instances
 */
export const HTTP_INTERCEPTORS_WORKER = new InjectionToken<HttpInterceptor[]>('HTTP_INTERCEPTORS_WORKER', {
    providedIn: 'root',
    factory: () => [], // Default empty array
});
/**
 * HttpContext token to identify requests belonging to the Worker client
 */
export const CLIENT_CONTEXT_TOKEN_WORKER = new HttpContextToken<string>(() => 'Worker');
