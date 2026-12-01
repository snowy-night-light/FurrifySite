import {computed, effect, inject, Injectable, signal, untracked} from '@angular/core';
import {Observable, of} from 'rxjs';
import {catchError, map, tap} from 'rxjs/operators';
import {CrudDataSet} from '../../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../../store/common/crud/crud-data-source';
import {EndpointDataSet} from '../../../store/common/endpoint/endpoint-data-set';
import {EndpointDataSource} from '../../../store/common/endpoint/endpoint-data-source';
import {
    LibraryContent,
    LibraryDTO,
    LibraryStatisticsDto,
    LibraryV1RestControllerService
} from '../../../openapi/generated/storage';

/** Statistics of one library; null when they couldn't be loaded. */
export type LibraryCounts = LibraryStatisticsDto | null;

export interface LibraryRemovalState {
    phase: 'scheduled' | 'running';
    parts: LibraryContent[];
}

export const isLibraryBusy = (library: LibraryDTO): boolean => !!(library.scheduledForRemoval || library.removalInProgress);

@Injectable({providedIn: 'root'})
export class DashboardLibrariesService {
    private readonly libraryService = inject(LibraryV1RestControllerService);

    readonly librariesDataSet = new CrudDataSet(new CrudDataSource(this.libraryService));
    readonly clearEndpointDataSet = new EndpointDataSet(new EndpointDataSource());
    readonly statisticsEndpointDataSet = new EndpointDataSet(new EndpointDataSource());

    readonly counts = signal<Record<string, LibraryCounts | undefined>>({});

    /**
     * Removal requests not yet reflected in a fetched list: 'inflight' until the 202 arrives, then 'settling' until
     * the next fetched list (which carries the backend's `scheduledForRemoval`) takes over.
     * Prevents a second click in the gap between clicking and the refreshed list.
     */
    private readonly requestedRemovals = signal<ReadonlyMap<string, { state: 'inflight' | 'settling', parts: LibraryContent[] }>>(new Map());

    readonly removingIds = computed<ReadonlySet<string>>(() => {
        const flagged = (this.librariesDataSet.getPageSignal()()?.content ?? [])
            .filter(l => isLibraryBusy(l) && l.id)
            .map(l => l.id!);
        return new Set([...flagged, ...this.requestedRemovals().keys()]);
    });

    private removalPollTimer?: ReturnType<typeof setInterval>;
    private static readonly REMOVAL_POLL_MS = 10_000;

    constructor() {
        this.librariesDataSet.setPageable({size: 100, sort: ['title,asc']});

        effect(() => {
            const page = this.librariesDataSet.getPageSignal()();
            untracked(() => {
                if (!page) return;
                const requested = this.requestedRemovals();
                if ([...requested.values()].some(r => r.state === 'settling')) {
                    this.requestedRemovals.set(new Map([...requested].filter(([, r]) => r.state === 'inflight')));
                }
                const anyRemoving = (page.content ?? []).some(isLibraryBusy);
                if (anyRemoving) this.startRemovalPolling(); else this.stopRemovalPolling();
            });
        });
    }

    loadCounts(libraryIds: string[]) {
        for (const id of libraryIds) {
            if (!(id in this.counts())) {
                this.counts.update(c => ({...c, [id]: undefined}));
            }
            this.statisticsEndpointDataSet.sendRequest(() => this.libraryService.statistics(id), {quiet: true}).pipe(
                catchError(() => of(null))
            ).subscribe(stats => this.counts.update(c => ({...c, [id]: stats})));
        }
    }

    removalState(library: LibraryDTO): LibraryRemovalState | null {
        if (library.removalInProgress) return {phase: 'running', parts: this.removalParts(library)};
        if (library.scheduledForRemoval) return {phase: 'scheduled', parts: this.removalParts(library)};
        const requested = library.id ? this.requestedRemovals().get(library.id) : undefined;
        if (requested) return {phase: 'scheduled', parts: requested.parts};
        return null;
    }

    isRemoving(id: string | undefined): boolean {
        return !!id && this.removingIds().has(id);
    }

    refresh(): void {
        this.librariesDataSet.refresh();
    }

    save(library: LibraryDTO): Observable<LibraryDTO> {
        const request = {
            title: (library.title ?? '').trim(),
            likesEnabled: !!library.likesEnabled,
            dislikesEnabled: !!library.dislikesEnabled
        };
        return library.id
            ? this.librariesDataSet.updateById(library.id, request)
            : this.librariesDataSet.create(request);
    }

    delete(id: string): Observable<void> {
        this.setRequested(id, 'inflight', []);
        return this.librariesDataSet.deleteById(id).pipe(
            tap({
                next: () => this.settle(id),
                error: () => this.setRequested(id, null)
            })
        );
    }

    clear(id: string, parts: LibraryContent[]): Observable<void> {
        this.setRequested(id, 'inflight', parts);
        return this.clearEndpointDataSet.sendRequest(() => this.libraryService.clear(id, parts)).pipe(
            map(() => undefined),
            tap({
                next: () => this.settle(id),
                error: () => this.setRequested(id, null)
            })
        );
    }

    private settle(id: string) {
        this.setRequested(id, 'settling', this.requestedRemovals().get(id)?.parts ?? []);
        this.refresh();
    }

    private removalParts(library: LibraryDTO): LibraryContent[] {
        return (library.contentRemoval ?? []) as LibraryContent[];
    }

    private setRequested(id: string, state: 'inflight' | 'settling' | null, parts: LibraryContent[] = []) {
        this.requestedRemovals.update(map => {
            const next = new Map(map);
            if (state) next.set(id, {state, parts}); else next.delete(id);
            return next;
        });
    }

    private startRemovalPolling() {
        if (this.removalPollTimer) return;
        this.removalPollTimer = setInterval(() => this.refresh(), DashboardLibrariesService.REMOVAL_POLL_MS);
    }

    private stopRemovalPolling() {
        clearInterval(this.removalPollTimer);
        this.removalPollTimer = undefined;
    }
}
