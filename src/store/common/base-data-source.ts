import {computed, Signal, signal} from '@angular/core';
import {defer, Observable, Subject} from 'rxjs';
import {finalize, takeUntil} from 'rxjs/operators';

export abstract class BaseDataSource {
    /**
     * Requests that may overlap (writes like create/update/delete, single-item reads): counted, so loading only
     * ends when the last of them finishes.
     */
    private readonly pendingRequests = signal<number>(0);
    /** The one list read whose result goes into the data signal; never more than one at a time. */
    private readonly exclusiveReadInFlight = signal<boolean>(false);
    private readonly cancelExclusiveRead$ = new Subject<void>();

    protected readonly isFetching = computed(() => this.pendingRequests() > 0 || this.exclusiveReadInFlight());

    getIsFetchingSignal(): Signal<boolean> {
        return this.isFetching;
    }

    /** For requests that may run in parallel. */
    protected track<T>(): (source: Observable<T>) => Observable<T> {
        return (source: Observable<T>) => defer(() => {
            this.pendingRequests.update(n => n + 1);
            return source.pipe(
                finalize(() => this.pendingRequests.update(n => Math.max(0, n - 1)))
            );
        });
    }

    /**
     * For the read that fills the data signal (which holds a single result): latest wins. Subscribing cancels
     * (aborts) the previous one still in flight, which then completes without emitting, so an older,
     */
    protected trackExclusive<T>(): (source: Observable<T>) => Observable<T> {
        return (source: Observable<T>) => defer(() => {
            // Cancel the previous one first; its finalize runs synchronously here, before we mark this one.
            this.cancelExclusiveRead$.next();
            this.exclusiveReadInFlight.set(true);
            let cancelled = false;
            const cancel$ = new Subject<void>();
            const subscription = this.cancelExclusiveRead$.subscribe(() => {
                cancelled = true;
                cancel$.next();
            });
            return source.pipe(
                takeUntil(cancel$),
                finalize(() => {
                    subscription.unsubscribe();
                    // A cancelled read leaves the flag to the read that replaced it.
                    if (!cancelled) this.exclusiveReadInFlight.set(false);
                })
            );
        });
    }
}
