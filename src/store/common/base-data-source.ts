import {computed, Signal, signal} from '@angular/core';
import {defer, Observable, Subject} from 'rxjs';
import {finalize, takeUntil, tap} from 'rxjs/operators';

export abstract class BaseDataSource {
    /**
     * Requests that may overlap (writes like create/update/delete, single-item reads): counted, so loading only
     * ends when the last of them finishes.
     */
    private readonly pendingRequests = signal<number>(0);
    /** The one list read whose result goes into the data signal; never more than one at a time. */
    private readonly exclusiveReadInFlight = signal<boolean>(false);
    private readonly cancelExclusiveRead$ = new Subject<void>();
    /** Identifies the latest exclusive read, so only it may clear the loading flag. */
    private latestExclusiveRead = 0;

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
            // Cancel the previous one first, then mark this one as the latest.
            this.cancelExclusiveRead$.next();
            const readId = ++this.latestExclusiveRead;
            this.exclusiveReadInFlight.set(true);

            // A read that already delivered its result isn't cancelled anymore. A new read is often started from
            // code reacting to that very result (e.g. "deleted, now refresh"); cancelling then would cut the value
            // off before it reaches the subscriber, which would just see the stream complete empty.
            let delivered = false;
            const cancel$ = new Subject<void>();
            const subscription = this.cancelExclusiveRead$.subscribe(() => {
                if (!delivered) cancel$.next();
            });
            return source.pipe(
                tap(() => delivered = true),
                takeUntil(cancel$),
                finalize(() => {
                    subscription.unsubscribe();
                    // Only the latest read clears the flag; a replaced one leaves it to its successor.
                    if (readId === this.latestExclusiveRead) this.exclusiveReadInFlight.set(false);
                })
            );
        });
    }
}
