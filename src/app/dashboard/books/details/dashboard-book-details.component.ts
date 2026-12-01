import { Component, computed, inject, signal, OnInit, OnDestroy, effect, viewChild } from '@angular/core';
import { CommonModule, DatePipe, NgOptimizedImage } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DashboardBooksService } from '../dashboard-books.service';
import { RefreshButtonComponent } from '../../../../ui/refresh-button/refresh-button.component';
import { ModalDialogComponent } from '../../../../ui/modal-dialog/modal-dialog.component';
import { BookChapterDTO, BookDTO, BookStatus } from '../../../../openapi/generated/storage';
import { forkJoin, Observable, of, Subscription } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { BookEditorData, DashboardBookEditComponent } from '../editors/book-edit/dashboard-book-edit.component';
import { ChapterEditorData, DashboardChapterEditComponent } from '../editors/chapter-edit/dashboard-chapter-edit.component';
import { BookFileUserWorkerTaskDTO, WorkStatus } from '../../../../openapi/generated/worker';
import {TranslatePipe} from '@ngx-translate/core';

import {primaryNickname} from '../../artists/artist.util';
@Component({
    selector: 'app-dashboard-book-details',
    standalone: true,
    imports: [
        CommonModule,
        RouterModule,
        RefreshButtonComponent,
        NgOptimizedImage,
        ModalDialogComponent,
        DatePipe,
        TranslatePipe
    ],
    templateUrl: './dashboard-book-details.component.html',
    styleUrl: './dashboard-book-details.component.css'
})
export class DashboardBookDetailsComponent implements OnInit, OnDestroy {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly booksService = inject(DashboardBooksService);

    bookId = signal<string | undefined>(undefined);
    protected readonly primaryNickname = primaryNickname;
    book = signal<BookDTO | null>(null);

    private static readonly CHAPTER_PAGE_SIZE = 1000;

    chapters = signal<BookChapterDTO[]>([]);
    totalChapters = signal(0);
    isChaptersFetching = signal(false);
    isLoadingMoreChapters = signal(false);
    private loadedChapterPages = 0;
    private chaptersToken = 0;

    /** Chapters that exist but aren't loaded yet. */
    hiddenChapters = computed(() => Math.max(0, this.totalChapters() - this.chapters().length));
    /** How many chapters the "load more" button fetches. */
    nextChapterBatch = computed(() => Math.min(this.hiddenChapters(), DashboardBookDetailsComponent.CHAPTER_PAGE_SIZE));

    coverUri = signal<string | null>(null);
    fullCoverUri = signal<string | null>(null);

    prequels = signal<BookDTO[]>([]);
    sequels = signal<BookDTO[]>([]);
    isPrequelsLoading = signal(false);
    isSequelsLoading = signal(false);
    relatedCovers = signal<Record<string, string>>({});

    activeRelatedType = signal<'prequels' | 'sequels'>('prequels');
    activeRelatedBooks = computed(() => this.activeRelatedType() === 'prequels' ? this.prequels() : this.sequels());

    relatedBooksModal = viewChild<ModalDialogComponent<any, any>>('relatedBooksModal');

    bookDialog = viewChild<ModalDialogComponent<BookEditorData, BookEditorData>>('bookDialog');
    bookDialogData = signal<{ data: BookEditorData } | undefined>(undefined);
    readonly DashboardBookEdit = DashboardBookEditComponent;

    chapterDialog = viewChild<ModalDialogComponent<ChapterEditorData, ChapterEditorData>>('chapterDialog');
    chapterDialogData = signal<{ data: ChapterEditorData } | undefined>(undefined);
    readonly DashboardChapterEdit = DashboardChapterEditComponent;

    private libraryId(): string | undefined {
        return this.book()?.library?.id
            ?? this.route.snapshot.paramMap.get('libraryId')
            ?? this.route.parent?.snapshot.paramMap.get('libraryId')
            ?? this.route.parent?.parent?.snapshot.paramMap.get('libraryId')
            ?? undefined;
    }

    openEditBookModal() {
        const book = this.book();
        const libraryId = this.libraryId();
        if (!book || !libraryId) return;
        this.bookDialogData.set({data: {book, libraryId}});
        setTimeout(() => this.bookDialog()?.openModal());
    }

    onBookSave = (result: BookEditorData): Observable<boolean> => {
        return this.booksService.saveBook(result).pipe(
            map(() => {
                // Reload the full book (tags, artists, cover...) and re-check file generation, which edits usually trigger.
                this.refreshGenerationStatus(this.loadToken, true);
                return true;
            }),
            catchError(() => of(false))
        );
    }

    openCreateChapterModal() {
        const bookId = this.bookId();
        if (!bookId) return;
        const highest = Math.max(0, ...this.chapters().map(c => c.chapterNumber ?? 0));
        this.chapterDialogData.set({data: {chapter: {}, bookId, suggestedChapterNumber: highest + 1}});
        setTimeout(() => this.chapterDialog()?.openModal());
    }

    openEditChapterModal(event: Event, chapter: BookChapterDTO) {
        event.preventDefault();
        event.stopPropagation();
        const bookId = this.bookId();
        if (!bookId) return;
        this.chapterDialogData.set({data: {chapter, bookId}});
        setTimeout(() => this.chapterDialog()?.openModal());
    }

    onChapterSave = (result: ChapterEditorData): Observable<boolean> => {
        return this.booksService.saveChapter(result).pipe(
            map(() => {
                // Reload the chapter list and the book (chapter count / generation state).
                this.loadChapters();
                this.refreshGenerationStatus(this.loadToken, true);
                return true;
            }),
            catchError(() => of(false))
        );
    }


    bookFormats = computed(() => {
        const formats = this.book()?.formatReferenceIds;
        if (!formats) return [];
        return Object.entries(formats).map(([key, value]) => ({ key, value }));
    });

    isDownloadingFormat = signal<string | null>(null);

    /**
     * Worker task referenced by the book's activeWorkerTaskId.
     * undefined = not loaded yet, null = book has no active task, task null = task no longer exists.
     */
    generationTask = signal<{ taskId: string, task: BookFileUserWorkerTaskDTO | null } | null | undefined>(undefined);

    /** What the file generation indicator should show, based on the actual worker task status. */
    fileGenerationState = computed<'generating' | 'queued' | 'failed' | 'none'>(() => {
        const b = this.book();
        if (!b) return 'none';

        if (b.activeWorkerTaskId) {
            const info = this.generationTask();
            if (!info || info.taskId !== b.activeWorkerTaskId) {
                return 'none';
            }
            switch (info.task?.status) {
                case WorkStatus.IN_PROGRESS:
                    return 'generating';
                case WorkStatus.NOT_STARTED:
                    return 'queued';
                case WorkStatus.FAILED:
                    return 'failed';
            }
        }

        if (b.fileGenerationFailed) return 'failed';
        if (b.needsBookFileGeneration) return 'queued';
        return 'none';
    });

    queuedStartAt = computed(() => {
        const info = this.generationTask();
        return info?.task?.status === WorkStatus.NOT_STARTED ? info.task.startAt ?? null : null;
    });

    downloadFormat(format: string, fileReferenceId: string) {
        const b = this.book();
        if (this.isDownloadingFormat() !== null || !b) return;
        this.isDownloadingFormat.set(format);
        this.booksService.downloadAttachment(fileReferenceId, b).subscribe({
            next: () => this.isDownloadingFormat.set(null),
            error: () => this.isDownloadingFormat.set(null)
        });
    }

    constructor() {
        effect(() => {
            const b = this.book();
            if (b?.cover?.fileReferenceId) {
                const refId = b.cover.fileReferenceId;
                this.booksService.getCoverUri(refId).subscribe({
                    next: (res) => {
                        this.coverUri.set(res?.thumbnailUri || res?.uri || null);
                        this.fullCoverUri.set(res?.uri || null);
                    },
                    error: () => {
                        this.coverUri.set(null);
                        this.fullCoverUri.set(null);
                    }
                });
            } else {
                this.coverUri.set(null);
                this.fullCoverUri.set(null);
            }

            if (b?.prequels && b.prequels.length > 0) {
                this.isPrequelsLoading.set(true);
                const requests = b.prequels.map(id => {
                    const cached = this.booksService.booksDataSet.getPageSignal()()?.content?.find(x => x.id === id);
                    if (cached) return of(cached);
                    return this.booksService.booksDataSet.getById(id).pipe(catchError(() => of(null)));
                });
                forkJoin(requests).subscribe({
                    next: (books) => {
                        const validBooks = books.filter((item): item is BookDTO => item !== null);
                        this.prequels.set(validBooks);
                        this.isPrequelsLoading.set(false);
                        validBooks.forEach(bk => this.loadRelatedCover(bk));
                    },
                    error: () => {
                        this.prequels.set([]);
                        this.isPrequelsLoading.set(false);
                    }
                });
            } else {
                this.prequels.set([]);
                this.isPrequelsLoading.set(false);
            }

            if (b?.sequels && b.sequels.length > 0) {
                this.isSequelsLoading.set(true);
                const requests = b.sequels.map(id => {
                    const cached = this.booksService.booksDataSet.getPageSignal()()?.content?.find(x => x.id === id);
                    if (cached) return of(cached);
                    return this.booksService.booksDataSet.getById(id).pipe(catchError(() => of(null)));
                });
                forkJoin(requests).subscribe({
                    next: (books) => {
                        const validBooks = books.filter((item): item is BookDTO => item !== null);
                        this.sequels.set(validBooks);
                        this.isSequelsLoading.set(false);
                        validBooks.forEach(bk => this.loadRelatedCover(bk));
                    },
                    error: () => {
                        this.sequels.set([]);
                        this.isSequelsLoading.set(false);
                    }
                });
            } else {
                this.sequels.set([]);
                this.isSequelsLoading.set(false);
            }
        });
    }

    private static readonly POLL_GENERATING_MS = 5000;
    private static readonly POLL_QUEUED_MS = 15000;

    private pollTimer: ReturnType<typeof setTimeout> | undefined;
    private statusSubscription: Subscription | undefined;
    /** Incremented whenever the viewed book changes, so responses for a previous book are dropped. */
    private loadToken = 0;

    ngOnInit() {
        this.route.paramMap.subscribe(params => {
            const id = params.get('bookId');
            if (!id) return;

            this.stopStatusPolling();
            const token = ++this.loadToken;
            this.bookId.set(id);
            this.generationTask.set(undefined);

            const existing = this.booksService.booksDataSet.getPageSignal()()?.content?.find(b => b.id === id);
            if (existing) {
                // Show the cached list entry right away, but always refresh it: its generation flags may be stale.
                this.book.set(existing);
                this.refreshGenerationStatus(token, true);
            } else {
                this.book.set(null);
                this.booksService.booksDataSet.getById(id).subscribe({
                    next: b => {
                        if (token !== this.loadToken) return;
                        this.book.set(b);
                        this.refreshGenerationStatus(token, false);
                    },
                    error: err => {
                        if (err.status === 404) {
                            this.router.navigate(['/404'], { skipLocationChange: true });
                        }
                    }
                });
            }

            // New book: don't show the previous book's chapters while loading.
            this.chapters.set([]);
            this.totalChapters.set(0);
            this.loadChapters();
        });
    }

    /** Reloads the book (optionally) and its active worker task, then schedules the next poll if generation is pending. */
    private refreshGenerationStatus(token: number, refetchBook: boolean) {
        const id = this.bookId();
        if (!id || token !== this.loadToken) return;

        clearTimeout(this.pollTimer);
        this.pollTimer = undefined;
        this.statusSubscription?.unsubscribe();

        const book$ = refetchBook ? this.booksService.getBookQuietly(id) : of(this.book());

        this.statusSubscription = book$.pipe(
            map(book => book ?? this.book()),
            switchMap(book => {
                const taskId = book?.activeWorkerTaskId;
                const task$ = taskId ? this.booksService.getBookFileTaskQuietly(taskId) : of(null);
                return task$.pipe(map(task => ({ book, taskId, task })));
            })
        ).subscribe(({ book, taskId, task }) => {
            if (token !== this.loadToken) return;

            if (book) this.book.set(book);
            this.generationTask.set(taskId ? { taskId, task } : null);
            this.scheduleNextPoll(token);
        });
    }

    private scheduleNextPoll(token: number) {
        const state = this.fileGenerationState();
        const delay = state === 'generating'
            ? DashboardBookDetailsComponent.POLL_GENERATING_MS
            : state === 'queued' ? DashboardBookDetailsComponent.POLL_QUEUED_MS : null;

        if (delay !== null) {
            this.pollTimer = setTimeout(() => this.refreshGenerationStatus(token, true), delay);
        }
    }

    private stopStatusPolling() {
        clearTimeout(this.pollTimer);
        this.pollTimer = undefined;
        this.statusSubscription?.unsubscribe();
        this.statusSubscription = undefined;
    }

    ngOnDestroy() {
        this.loadToken++;
        this.stopStatusPolling();
    }

    refreshChapters() {
        this.loadChapters();
    }

    /** (Re)loads the chapter list from the start: the first CHAPTER_PAGE_SIZE chapters in reading order. */
    loadChapters() {
        const bookId = this.bookId();
        if (!bookId) return;
        const token = ++this.chaptersToken;
        this.isChaptersFetching.set(true);
        this.isLoadingMoreChapters.set(false);

        this.booksService.fetchChapterPage(bookId, 0, DashboardBookDetailsComponent.CHAPTER_PAGE_SIZE).subscribe({
            next: page => {
                if (token !== this.chaptersToken) return;
                const chapters = page.content ?? [];
                this.chapters.set(chapters);
                this.totalChapters.set(page.page?.totalElements ?? chapters.length);
                this.loadedChapterPages = 1;
                this.isChaptersFetching.set(false);
            },
            error: () => {
                if (token === this.chaptersToken) this.isChaptersFetching.set(false);
            }
        });
    }

    /** Appends the next page of chapters (only offered for books longer than one page). */
    loadMoreChapters() {
        const bookId = this.bookId();
        if (!bookId || this.isLoadingMoreChapters() || this.hiddenChapters() === 0) return;
        const token = this.chaptersToken;
        const size = DashboardBookDetailsComponent.CHAPTER_PAGE_SIZE;
        const nextPage = this.loadedChapterPages;
        this.isLoadingMoreChapters.set(true);

        this.booksService.fetchChapterPage(bookId, nextPage, size).subscribe({
            next: page => {
                if (token !== this.chaptersToken) return;
                this.loadedChapterPages = nextPage + 1;
                const loadedIds = new Set(this.chapters().map(c => c.id));
                const added = (page.content ?? []).filter(c => !loadedIds.has(c.id));
                this.chapters.update(chapters => [...chapters, ...added]);
                const total = page.page?.totalElements ?? this.totalChapters();
                this.totalChapters.set((page.content ?? []).length ? total : this.chapters().length);
            },
            // Also runs when a refresh supersedes this request (it completes without a value).
            complete: () => {
                if (token === this.chaptersToken) this.isLoadingMoreChapters.set(false);
            },
            error: () => {
                if (token === this.chaptersToken) this.isLoadingMoreChapters.set(false);
            }
        });
    }

    getFormatIcon(format: string): string {
        switch (format.toLowerCase()) {
            case 'azw3':
            case 'mobi':
                return 'bi bi-amazon';
            case 'pdf':
                return 'bi bi-file-earmark-pdf';
            case 'html':
                return 'bi bi-filetype-html';
            case 'epub':
                return 'bi bi-book';
            default:
                return 'bi bi-file-earmark-text';
        }
    }

    searchTag(event: Event, tag: any) {
        event.preventDefault();
        event.stopPropagation();
        this.router.navigate(['../'], {
            relativeTo: this.route,
            queryParams: { query: '#' + tag.name }
        });
    }

    getContrastColor(hexColor?: string): string {
        if (!hexColor) return '#ffffff';
        let hex = hexColor.replace('#', '');
        if (hex.length === 3) {
            hex = hex.split('').map(char => char + char).join('');
        }
        const r = parseInt(hex.substring(0, 2), 16) || 0;
        const g = parseInt(hex.substring(2, 4), 16) || 0;
        const b = parseInt(hex.substring(4, 6), 16) || 0;

        const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
        return (yiq >= 128) ? '#000000' : '#ffffff';
    }

    openRelatedModal(type: 'prequels' | 'sequels') {
        this.activeRelatedType.set(type);
        this.relatedBooksModal()?.openModal();
    }

    statusBadgeClass(status?: BookStatus): string {
        switch (status) {
            case BookStatus.COMPLETED:
                return 'badge-success';
            case BookStatus.IN_PROGRESS:
                return 'badge-warning';
            case BookStatus.ON_HOLD:
                return 'bg-orange-500 text-white border-none';
            case BookStatus.CANCELED:
                return 'badge-error';
            default:
                return 'badge-ghost';
        }
    }

    private loadRelatedCover(bk: BookDTO) {
        if (bk.cover?.fileReferenceId && bk.id) {
            const id = bk.id;
            this.booksService.getCoverUri(bk.cover.fileReferenceId).subscribe(res => {
                const uri = res?.thumbnailUri || res?.uri;
                if (uri) {
                    this.relatedCovers.update(prev => ({ ...prev, [id]: uri }));
                }
            });
        }
    }
}
