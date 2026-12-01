import { Component, computed, inject, signal, OnInit, effect, viewChild } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SearchBarComponent } from '../../../../ui/search-bar/search-bar.component';
import { PaginationComponent } from '../../../../ui/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../ui/refresh-button/refresh-button.component';
import { ModalDialogComponent } from '../../../../ui/modal-dialog/modal-dialog.component';
import { DashboardBooksImportComponent } from '../import/dashboard-books-import.component';
import { BookEditorData, DashboardBookEditComponent } from '../editors/book-edit/dashboard-book-edit.component';
import { DashboardBooksService } from '../dashboard-books.service';
import { formatSearchTerm } from '../book-search-query';
import { combineLatest, Observable, of } from 'rxjs';
import { catchError, debounceTime, map } from 'rxjs/operators';

import {primaryNickname} from '../../artists/artist.util';
@Component({
    selector: 'app-dashboard-books-browse',
    standalone: true,
    imports: [
        CommonModule,
        RouterModule,
        ReactiveFormsModule,
        TranslatePipe,
        SearchBarComponent,
        PaginationComponent,
        RefreshButtonComponent,
        ModalDialogComponent,
        NgOptimizedImage
    ],
    templateUrl: './dashboard-books-browse.component.html',
    styleUrl: './dashboard-books-browse.component.css'
})
export class DashboardBooksBrowseComponent implements OnInit {
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly booksService = inject(DashboardBooksService);

    currentQuery = signal<string>('');
    currentSort = signal<string>('newest');
    currentSortDir = signal<'desc' | 'asc'>('desc');
    displayMode = signal<'grid' | 'list'>('grid');
    currentLibraryId = signal<string | undefined>(undefined);

    booksData = computed(() => this.booksService.booksDataSet.getPageSignal()());
    isFetching = computed(() => this.booksService.booksDataSet.getIsFetchingSignal()());

    // Instead of coverUris, we can use the service method in the HTML directly via a local method,
    // but observable bindings in *ngIf is tricky without async pipe, so let's cache them here when data updates.
    coverUris = signal<Record<string, string>>({});

    tagLimit = computed(() => this.displayMode() === 'grid' ? 7 : 20);

    importForm = new FormGroup({
        files: new FormControl<string>(''),
        strategy: new FormControl<string>('merge')
    });

    importDialog = viewChild<ModalDialogComponent<any, any>>('importDialog');
    DashboardBooksImport = DashboardBooksImportComponent;

    bookDialog = viewChild<ModalDialogComponent<BookEditorData, BookEditorData>>('bookDialog');
    bookDialogData = signal<{ data: BookEditorData } | undefined>(undefined);
    DashboardBookEdit = DashboardBookEditComponent;

    openCreateBookModal() {
        const libraryId = this.currentLibraryId();
        if (!libraryId) return;
        this.bookDialogData.set({data: {book: {}, libraryId}});
        setTimeout(() => this.bookDialog()?.openModal());
    }

    onBookSave = (result: BookEditorData): Observable<boolean> => {
        return this.booksService.saveBook(result).pipe(
            map(book => {
                if (book.id) {
                    this.router.navigate([book.id], {relativeTo: this.route, queryParamsHandling: 'preserve'});
                }
                return true;
            }),
            catchError(() => of(false))
        );
    }

    constructor() {
        effect(() => {
            const data = this.booksData();
            if (data?.content) {
                data.content.forEach(book => {
                    if (book.cover?.fileReferenceId && book.id) {
                        const refId = book.cover.fileReferenceId;
                        const bookId = book.id;
                        this.booksService.getCoverUri(refId).subscribe({
                            next: (res) => {
                                const uri = res?.thumbnailUri || res?.uri;
                                if (uri) {
                                    this.coverUris.update(uris => ({...uris, [bookId]: uri}));
                                }
                            },
                            error: () => {}
                        });
                    }
                });
            }
        });
    }

    ngOnInit() {
        combineLatest([
            this.route.parent!.paramMap, // parent is the libraryId route
            this.route.queryParamMap
        ]).pipe(
            debounceTime(0)
        ).subscribe(([params, queryParams]) => {
            const libraryId = params.get('libraryId');
            const query = queryParams.get('query') || '';
            const sort = queryParams.get('sort') || 'newest';
            const sortDir = (queryParams.get('sortDir') as 'desc' | 'asc') || 'desc';
            const page = parseInt(queryParams.get('page') || '0', 10) || 0;

            const viewParam = queryParams.get('view');
            if (viewParam === 'grid' || viewParam === 'list') {
                this.displayMode.set(viewParam);
            } else {
                this.displayMode.set('grid');
            }

            this.currentQuery.set(query);
            this.currentSort.set(sort);
            this.currentSortDir.set(sortDir);

            if (libraryId) {
                this.currentLibraryId.set(libraryId);

                this.booksService.booksDataSet.setPageable({
                    ...this.booksService.booksDataSet.getPageableSignal()(),
                    page
                });

                this.booksService.fetchBooks(query, libraryId, sort, sortDir);
            }
        });
    }

    getCoverUri(fileReferenceId: string | undefined) {
        if (!fileReferenceId) return null;
        return this.booksService.getCoverUri(fileReferenceId);
    }

    onQueryChanged(query: string) {
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { query: query || null, page: null },
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    protected readonly primaryNickname = primaryNickname;

    searchAuthor(event: Event, book: any) {
        event.preventDefault();
        event.stopPropagation();
        const nickname = primaryNickname(book.artists?.[0]);
        if (nickname) {
            this.onQueryChanged(formatSearchTerm('@', nickname));
        }
    }

    onSortChanged(event: Event) {
        const sort = (event.target as HTMLSelectElement).value;
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { sort, page: null },
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    toggleSortDirection() {
        const current = this.currentSortDir();
        const next = current === 'desc' ? 'asc' : 'desc';
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { sortDir: next, page: null },
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    onViewChanged(mode: 'grid' | 'list') {
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { view: mode },
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    refreshBooks() {
        const libraryId = this.currentLibraryId();
        if (libraryId) {
            this.booksService.fetchBooks(this.currentQuery(), libraryId, this.currentSort(), this.currentSortDir());
        }
    }

    getContrastColor(hexColor: string | undefined | null): string {
        if (!hexColor) return '#000000';
        const hex = hexColor.replace('#', '');
        if (hex.length !== 6) return '#000000';
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
        return (yiq >= 128) ? '#000000' : '#ffffff';
    }

    openImportModal() {
        this.importDialog()?.openModal();
    }

    onImportSave = (data: Parameters<DashboardBooksService['schedulePluginImport']>[0]) => {
        const libraryId = this.currentLibraryId();

        return libraryId
            ? this.booksService.schedulePluginImport(data, libraryId)
            : of(false);
    }
}
