import {Component, computed, effect, input, output, signal, untracked} from '@angular/core';
import {toObservable} from '@angular/core/rxjs-interop';
import {merge, Subject} from 'rxjs';
import {debounceTime, filter, map} from 'rxjs/operators';
import {InputFieldComponent} from '../input-field/input-field.component';
import {form, FormField} from '@angular/forms/signals';

export interface SearchData {
    query: string;
}

const SEARCH_DEBOUNCE_MS = 300;

/** Trims and collapses whitespace so "foo  bar " and "foo bar" are the same search. */
const normalize = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

@Component({
    selector: 'ui-search-bar',
    imports: [InputFieldComponent, FormField],
    templateUrl: './search-bar.component.html'
})
export class SearchBarComponent {
    /** Emits the normalized query, only when it actually changed. */
    queryChange = output<string>();

    searchModel = signal<SearchData>({query: ''});
    query = input<string>('');
    placeholder = input<string>('');

    searchForm = form(this.searchModel, () => {});

    /**
     * Last normalized value we emitted or received from the parent. Used to:
     *  - ignore the parent echoing our own emission back (which used to overwrite text typed meanwhile),
     *  - avoid emitting values the parent already has (initial empty value, trailing spaces, ...).
     */
    private lastKnownQuery: string | null = null;
    private readonly submit$ = new Subject<void>();
    private readonly normalizedQuery = computed(() => normalize(this.searchModel().query));

    constructor() {
        effect(() => {
            const incoming = normalize(this.query());
            untracked(() => {
                if (incoming === this.lastKnownQuery) {
                    return;
                }
                this.lastKnownQuery = incoming;
                if (this.normalizedQuery() !== incoming) {
                    this.searchModel.update(m => ({...m, query: incoming}));
                }
            });
        });

        merge(
            toObservable(this.normalizedQuery).pipe(debounceTime(SEARCH_DEBOUNCE_MS)),
            this.submit$.pipe(map(() => this.normalizedQuery()))
        ).pipe(
            filter(query => this.lastKnownQuery !== null && query !== this.lastKnownQuery)
        ).subscribe(query => {
            this.lastKnownQuery = query;
            this.queryChange.emit(query);
        });
    }

    /** Enter searches immediately instead of waiting for the debounce. */
    submitNow(event: Event) {
        event.preventDefault();
        this.submit$.next();
    }
}
