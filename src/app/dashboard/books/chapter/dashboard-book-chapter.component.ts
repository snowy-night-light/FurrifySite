import { Component, computed, inject, signal, OnInit, effect, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DashboardBooksService } from '../dashboard-books.service';
import { RefreshButtonComponent } from '../../../../ui/refresh-button/refresh-button.component';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BookDTO, BookChapterDTO, BookChapterVersionDTO } from '../../../../openapi/generated/storage';
import {TranslatePipe} from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ModalDialogComponent } from '../../../../ui/modal-dialog/modal-dialog.component';
import { ChapterEditorData, DashboardChapterEditComponent } from '../editors/chapter-edit/dashboard-chapter-edit.component';
import { DashboardVersionEditComponent, VersionEditorData } from '../editors/version-edit/dashboard-version-edit.component';
import { toDisplayHtml } from '../editors/content-media.util';
import { diffVersionHtml } from './version-diff';
import {toTimestamp} from '../../../../shared/util/date.util';

/**
 * Newest first: by content update date, then version number, then creation date. Version numbers alone aren't
 * reliable, e.g. history imported from an older archive isn't necessarily numbered in chronological order.
 */
function compareRecency(a: BookChapterVersionDTO, b: BookChapterVersionDTO): number {
    return toTimestamp(b.contentUpdatedAt) - toTimestamp(a.contentUpdatedAt)
        || (b.chapterVersion ?? 0) - (a.chapterVersion ?? 0)
        || toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
}

@Component({
    selector: 'app-dashboard-book-chapter',
    standalone: true,
    imports: [
        CommonModule,
        RouterModule,
        FormsModule,
        RefreshButtonComponent,
        TranslatePipe,
        ModalDialogComponent
    ],
    templateUrl: './dashboard-book-chapter.component.html',
    styleUrl: './dashboard-book-chapter.component.css',
    host: {
        '(window:scroll)': 'onWindowScroll()'
    }
})
export class DashboardBookChapterComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly booksService = inject(DashboardBooksService);

    bookId = signal<string | undefined>(undefined);
    chapterId = signal<string | undefined>(undefined);

    book = signal<BookDTO | null>(null);
    chapter = signal<BookChapterDTO | null>(null);

    versionsData = computed(() => this.booksService.versionsDataSet.getPageSignal()());
    versions = computed(() => this.versionsData()?.content || []);
    isVersionsFetching = computed(() => this.booksService.versionsDataSet.getIsFetchingSignal()());

    selectedVersionId = signal<string>('');
    compareMode = signal<boolean>(false);
    compareSide = signal<'old' | 'new'>('new');
    compareVersionId = signal<string>('');
    scrollProgress = signal<number>(0);

    chapterDialog = viewChild<ModalDialogComponent<ChapterEditorData, ChapterEditorData>>('chapterDialog');
    chapterDialogData = signal<{ data: ChapterEditorData } | undefined>(undefined);
    readonly DashboardChapterEdit = DashboardChapterEditComponent;

    versionDialog = viewChild<ModalDialogComponent<VersionEditorData, VersionEditorData>>('versionDialog');
    versionDialogData = signal<{ data: VersionEditorData } | undefined>(undefined);
    readonly DashboardVersionEdit = DashboardVersionEditComponent;

    /** Versions of the current chapter, newest first (see {@link compareRecency}). */
    sortedVersions = computed(() => {
        if (this.booksService.versionsLoadedForChapterId() !== this.chapterId()) return [];
        return [...this.versions()].sort(compareRecency);
    });

    newestVersion = computed(() => this.sortedVersions()[0] ?? null);

    private versionPickedByUser = false;

    currentVersion = computed(() => this.sortedVersions().find(v => v.id === this.selectedVersionId()) || null);
    compareVersion = computed(() => this.sortedVersions().find(v => v.id === this.compareVersionId()) || null);

    /**
     * Compare mode: word-level differences between the "compare with" version (left, older) and the selected one
     * (right). Recomputed only when either version changes.
     */
    versionDiff = computed(() => {
        if (!this.compareMode()) return null;
        const older = this.compareVersion();
        const newer = this.currentVersion();
        if (!older || !newer) return null;
        const diff = diffVersionHtml(toDisplayHtml(older.contentHtml ?? ''), toDisplayHtml(newer.contentHtml ?? ''));
        return {
            ...diff,
            // Trusted: content is sanitized by the backend on save; the diff only adds <del>/<ins> wrappers around text.
            oldSafe: this.sanitizer.bypassSecurityTrustHtml(diff.oldHtml),
            newSafe: this.sanitizer.bypassSecurityTrustHtml(diff.newHtml)
        };
    });

    private readonly displayCache = new Map<string, SafeHtml>();

    /**
     * Content HTML for display, with media URLs resolved to the CDN / gateway. Trusted as-is because the backend
     * sanitizes chapter content on save (Angular's default [innerHTML] sanitizer would strip inline styles).
     * Cached per input so change detection doesn't hand Angular a new value and re-render the DOM every time.
     */
    displayHtml(html: string | null | undefined): SafeHtml | string {
        if (!html) return '';
        let safe = this.displayCache.get(html);
        if (!safe) {
            if (this.displayCache.size > 50) this.displayCache.clear();
            safe = this.sanitizer.bypassSecurityTrustHtml(toDisplayHtml(html));
            this.displayCache.set(html, safe);
        }
        return safe;
    }

    onWindowScroll() {
        const pos = document.documentElement.scrollTop || document.body.scrollTop;
        const max = (document.documentElement.scrollHeight || document.body.scrollHeight) - document.documentElement.clientHeight;
        if (max > 0) {
            this.scrollProgress.set((pos / max) * 100);
        } else {
            this.scrollProgress.set(0);
        }
    }

    constructor() {
        effect(() => {
            const sorted = this.sortedVersions();
            untracked(() => {
                const selected = this.selectedVersionId();
                if (sorted.length === 0) {
                    if (selected) {
                        this.selectedVersionId.set('');
                        this.compareVersionId.set('');
                    }
                    return;
                }

                const selectionExists = sorted.some(v => v.id === selected);
                if (!this.versionPickedByUser || !selectionExists) {
                    this.versionPickedByUser = false;
                    this.selectedVersionId.set(sorted[0].id ?? '');
                }

                const compare = this.compareVersionId();
                if (!sorted.some(v => v.id === compare) || compare === this.selectedVersionId()) {
                    this.compareVersionId.set(sorted.find(v => v.id !== this.selectedVersionId())?.id ?? '');
                }
            });
        });
    }

    ngOnInit() {
        this.route.paramMap.subscribe(params => {
            const bId = params.get('bookId');
            const cId = params.get('chapterId');

            if (bId && cId) {
                this.bookId.set(bId);
                if (this.chapterId() !== cId) {
                    this.versionPickedByUser = false;
                    this.selectedVersionId.set('');
                    this.compareVersionId.set('');
                }
                this.chapterId.set(cId);

                const existingBook = this.booksService.booksDataSet.getPageSignal()()?.content?.find(b => b.id === bId);
                if (existingBook) {
                    this.book.set(existingBook);
                } else {
                    this.booksService.booksDataSet.getById(bId).subscribe({
                        next: b => this.book.set(b),
                        error: err => {
                            if (err.status === 404) {
                                this.router.navigate(['/404'], { skipLocationChange: true });
                            }
                        }
                    });
                }

                const existingChapter = this.booksService.chaptersDataSet.getPageSignal()()?.content?.find(c => c.id === cId);
                if (existingChapter) {
                    this.chapter.set(existingChapter);
                } else {
                    this.booksService.chaptersDataSet.getById(cId).subscribe({
                        next: c => this.chapter.set(c),
                        error: err => {
                            if (err.status === 404) {
                                this.router.navigate(['/404'], { skipLocationChange: true });
                            }
                        }
                    });
                }

                this.booksService.fetchChapterVersions(cId);
            }
        });
    }

    private readonly sanitizer = inject(DomSanitizer);

    refreshVersions() {
        const cId = this.chapterId();
        if (cId) {
            this.booksService.fetchChapterVersions(cId);
        }
    }

    pickVersion(id: string) {
        this.versionPickedByUser = true;
        this.selectedVersionId.set(id);
    }

    toggleCompareMode() {
        this.compareMode.update(v => !v);
    }

    getSafeStylesheet(css: string) {
        return this.sanitizer.bypassSecurityTrustHtml(`<style>${css}</style>`);
    }

    openEditChapterModal() {
        const chapter = this.chapter();
        const bookId = this.bookId();
        if (!chapter || !bookId) return;
        this.chapterDialogData.set({data: {chapter, bookId}});
        setTimeout(() => this.chapterDialog()?.openModal());
    }

    onChapterSave = (result: ChapterEditorData): Observable<boolean> => {
        return this.booksService.saveChapter(result).pipe(
            map(chapter => {
                this.chapter.set({...this.chapter(), ...chapter});
                return true;
            }),
            catchError(() => of(false))
        );
    }

    /** New version, prefilled from the newest one so small corrections don't start from scratch. */
    openCreateVersionModal() {
        const chapterId = this.chapterId();
        if (!chapterId) return;
        this.versionDialogData.set({data: {mode: 'create', version: this.newestVersion() ?? {}, chapterId}});
        setTimeout(() => this.versionDialog()?.openModal());
    }

    openEditVersionModal() {
        const chapterId = this.chapterId();
        const version = this.currentVersion();
        if (!chapterId || !version) return;
        this.versionDialogData.set({data: {mode: 'edit', version, chapterId}});
        setTimeout(() => this.versionDialog()?.openModal());
    }

    onVersionSave = (result: VersionEditorData): Observable<boolean> => {
        return this.booksService.saveVersion(result).pipe(
            map(version => {
                if (version.id) {
                    this.versionPickedByUser = true;
                    this.selectedVersionId.set(version.id);
                    this.compareMode.set(false);
                }
                this.reloadChapter();
                return true;
            }),
            catchError(() => of(false))
        );
    }

    private reloadChapter() {
        const cId = this.chapterId();
        if (!cId) return;
        this.booksService.chaptersDataSet.getById(cId).pipe(catchError(() => of(null))).subscribe(c => {
            if (c) this.chapter.set(c);
        });
    }
}
