import { inject, Injectable, signal } from '@angular/core';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import { CrudDataSet } from '../../../store/common/crud/crud-data-set';
import { Page } from '../../../openapi/base/page.interface';
import { CrudDataSource } from '../../../store/common/crud/crud-data-source';
import { UploadDataSet, UploadDataSource } from '../../../store/common/upload';
import { EndpointDataSet } from '../../../store/common/endpoint/endpoint-data-set';
import { EndpointDataSource } from '../../../store/common/endpoint/endpoint-data-source';
import {
    BookV1RestControllerService,
    BookChapterV1RestControllerService,
    BookChapterVersionV1RestControllerService,
} from '../../../openapi/generated/storage';
import { AttachmentFileV1RestControllerService, AttachmentFileDTO } from '../../../openapi/generated/attachment';
import {
    BookChapterDTO,
    BookChapterVersionDTO,
    BookDTO,
    BookRating,
    BookStatus,
    MediaV1RestControllerService,
} from '../../../openapi/generated/storage';
import type { BookEditorData } from './editors/book-edit/dashboard-book-edit.component';
import type { ChapterEditorData } from './editors/chapter-edit/dashboard-chapter-edit.component';
import type { VersionEditorData } from './editors/version-edit/dashboard-version-edit.component';
import { fromDateTimeLocal, parseWholeNumber } from './editors/editor-form.util';
import { extractMediaIds, mergeVersionMedia, toDisplaySrc } from './editors/content-media.util';

export interface UploadedMedia {
    mediaId: string;
    fileReferenceId: string;
    fileUri?: string;
}
import { BookFileUserWorkerTaskDTO, BookFileUserWorkerTaskV1RestControllerService, CreateBookFileUserWorkerTaskRequest } from '../../../openapi/generated/worker';
import { SpecConnector, SpecOperator } from '../../../store/common/specification';
import { Observable, from, of, throwError } from 'rxjs';
import { map, catchError, shareReplay, switchMap, tap, filter, concatMap, toArray, finalize } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import {UiToastService} from '../../../ui/core/service/ui-toast.service';
import {TranslateService} from '@ngx-translate/core';
import {AttachmentService} from '../../../shared/service/attachment.service';
import {ImportSubmission} from './import/dashboard-books-import.component';
import {WorkerTasksService} from '../../worker-tasks/worker-tasks.service';
import {parseBookSearchQuery} from './book-search-query';

export interface ImportUploadProgress {
    percentage: number;
    loadedBytes: number;
    totalBytes: number;
    currentFileName?: string;
    currentFileIndex: number;
    totalFiles: number;
    status: 'uploading' | 'scheduling' | 'completed' | 'error';
}

@Injectable({
    providedIn: 'root'
})
export class DashboardBooksService {
    private readonly bookService = inject(BookV1RestControllerService);
    private readonly chapterService = inject(BookChapterV1RestControllerService);
    private readonly versionService = inject(BookChapterVersionV1RestControllerService);
    private readonly attachmentService = inject(AttachmentFileV1RestControllerService);
    private readonly bookFileTaskService = inject(BookFileUserWorkerTaskV1RestControllerService);
    private readonly mediaService = inject(MediaV1RestControllerService);
    private readonly workerTasksService = inject(WorkerTasksService);
    private readonly toastService = inject(UiToastService);
    private readonly translate = inject(TranslateService);

    readonly booksDataSet = new CrudDataSet(new CrudDataSource(this.bookService));
    /** Single-book lookups (status polling, related books) that shouldn't toggle the book list's loading state. */
    private readonly bookLookupDataSet = new CrudDataSet(new CrudDataSource(this.bookService));
    private readonly bookFileTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileTaskService)
    );
    readonly chaptersDataSet = new CrudDataSet(new CrudDataSource(this.chapterService));
    readonly chapterPagesDataSet = new CrudDataSet(new CrudDataSource(this.chapterService));
    readonly versionsDataSet = new CrudDataSet(new CrudDataSource(this.versionService));
    readonly versionsLoadedForChapterId = signal<string | null>(null);

    readonly attachmentDataSet = inject(AttachmentService).createDataSet();

    readonly uploadAttachmentDataSet = new UploadDataSet(new UploadDataSource());
    readonly mediaUploadEndpointDataSet = new EndpointDataSet(new EndpointDataSource());
    readonly uploadProgress = signal<ImportUploadProgress | null>(null);

    private readonly coverCache = new Map<string, Observable<{ uri?: string, thumbnailUri?: string }>>();
    private readonly importAttachmentCache = new Map<File, string>();
    private readonly uploadedAttachmentCache = new Map<File, { fileReferenceId: string, fileUri?: string }>();
    private readonly uploadedMediaCache = new Map<File, UploadedMedia>();

    schedulePluginImport(submission: ImportSubmission, destinationLibraryReferenceId: string): Observable<boolean> {
        const startAt = new Date(submission.startAt);
        const totalFiles = submission.files.length;
        const totalBytes = submission.files.reduce((sum, f) => sum + f.size, 0);
        const loadedBytesMap = new Map<File, number>();

        for (const file of submission.files) {
            loadedBytesMap.set(file, 0);
        }

        const updateProgress = (currentFile: File, fileIndex: number, loaded: number) => {
            loadedBytesMap.set(currentFile, loaded);
            const totalLoaded = Array.from(loadedBytesMap.values()).reduce((sum, val) => sum + val, 0);
            const overallPercent = totalBytes > 0
                ? Math.min(100, Math.round((totalLoaded / totalBytes) * 100))
                : 100;

            this.uploadProgress.set({
                percentage: overallPercent,
                loadedBytes: totalLoaded,
                totalBytes,
                currentFileName: currentFile.name,
                currentFileIndex: fileIndex + 1,
                totalFiles,
                status: 'uploading'
            });
        };

        this.uploadProgress.set({
            percentage: 0,
            loadedBytes: 0,
            totalBytes,
            currentFileName: submission.files[0]?.name,
            currentFileIndex: 1,
            totalFiles,
            status: 'uploading'
        });

        return from(submission.files).pipe(
            concatMap((file, index) => {
                return this.uploadImportAttachment(file, loaded => {
                    updateProgress(file, index, loaded);
                }).pipe(
                    switchMap(fileReferenceId => {
                        this.uploadProgress.update(p => p ? {
                            ...p,
                            status: 'scheduling',
                            percentage: 100
                        } : null);

                        return this.workerTasksService.pluginImportTaskDataSet.create({
                            startAt,
                            fileReferenceId,
                            destinationLibraryReferenceId,
                            provider: submission.provider,
                            downloadExternalMedia: submission.downloadExternalMedia,
                            retryAllMissingMedia: submission.retryAllMissingMedia
                        });
                    })
                );
            }),
            toArray(),
            tap(() => {
                this.uploadProgress.update(p => p ? {
                    ...p,
                    status: 'completed',
                    percentage: 100
                } : null);

                this.toastService.addToast({
                    iconClassList: ['bi', 'bi-check-circle'],
                    text: this.translate.instant('app.dashboard.books.import.scheduled'),
                    duration: 5000,
                    color: 'success'
                });
            }),
            map(() => true),
            catchError((err: unknown) => {
                this.uploadProgress.update(p => p ? {
                    ...p,
                    status: 'error'
                } : null);
                return throwError(() => err);
            }),
            finalize(() => {
                this.uploadProgress.set(null);
            })
        );
    }

    private uploadImportAttachment(file: File, onProgress?: (loaded: number, total: number) => void): Observable<string> {
        const cachedAttachmentId = this.importAttachmentCache.get(file);
        if (cachedAttachmentId) {
            onProgress?.(file.size, file.size);
            return of(cachedAttachmentId);
        }

        const formData = new FormData();
        formData.append('fileName', file.name);
        formData.append('file', file);

        return this.uploadAttachmentDataSet.upload<AttachmentFileDTO>(
            `${environment.gatewayUrl}/attachments/v1/files`,
            formData
        ).pipe(
            tap(event => {
                if (event.type === HttpEventType.UploadProgress) {
                    onProgress?.(event.loaded, event.total ?? file.size);
                }
            }),
            filter((event): event is HttpResponse<AttachmentFileDTO> => event.type === HttpEventType.Response),
            switchMap(response => {
                const attachmentId = response.body?.id;
                if (!attachmentId) {
                    return throwError(() => new Error('The uploaded file has no reference ID.'));
                }

                this.importAttachmentCache.set(file, attachmentId);
                onProgress?.(file.size, file.size);
                return of(attachmentId);
            })
        );
    }

    /** Fetches a book without error toasts (used for background status polling). */
    getBookQuietly(bookId: string): Observable<BookDTO | null> {
        return this.bookLookupDataSet.getById(bookId, {quiet: true}).pipe(catchError(() => of(null)));
    }

    /** Fetches a book file generation worker task without error toasts; null when missing (e.g. already cleaned up). */
    getBookFileTaskQuietly(taskId: string): Observable<BookFileUserWorkerTaskDTO | null> {
        return this.bookFileTaskDataSet.getById(taskId, {quiet: true}).pipe(catchError(() => of(null)));
    }

    /**
     * Uploads an image as an attachment and wraps it in a Media entity.
     * Results are cached per File, so retrying a failed save doesn't upload the same file twice.
     */
    uploadMedia(file: File): Observable<UploadedMedia> {
        const cached = this.uploadedMediaCache.get(file);
        if (cached) {
            return of(cached);
        }

        const cachedAttachment = this.uploadedAttachmentCache.get(file);
        const attachment$ = cachedAttachment
            ? of(cachedAttachment)
            : this.mediaUploadEndpointDataSet.sendRequest(() => this.attachmentService.saveWithUpload(file.name, file)).pipe(
                map(attachment => {
                    if (!attachment.id) {
                        throw new Error('The uploaded file has no reference ID.');
                    }
                    const uploaded = {fileReferenceId: attachment.id, fileUri: attachment.fileUri};
                    this.uploadedAttachmentCache.set(file, uploaded);
                    return uploaded;
                })
            );

        return attachment$.pipe(
            switchMap(attachment => this.mediaUploadEndpointDataSet.sendRequest(
                () => this.mediaService.save({priority: 0, fileReferenceId: attachment.fileReferenceId})
            ).pipe(
                map(media => {
                    if (!media.id) {
                        throw new Error('The media was created without an ID.');
                    }
                    const uploaded: UploadedMedia = {mediaId: media.id, ...attachment};
                    this.uploadedMediaCache.set(file, uploaded);
                    return uploaded;
                })
            ))
        );
    }

    uploadCover(file: File): Observable<string> {
        return this.uploadMedia(file).pipe(map(m => m.mediaId));
    }

    /**
     * Uploads an image for chapter content. `src` is ready to display in the editor (CDN-prefixed);
     * it is stored relative again when the version is saved.
     */
    uploadContentImage = (file: File): Observable<{ src: string, mediaId: string }> => {
        return this.uploadMedia(file).pipe(map(m => {
            if (!m.fileUri) {
                throw new Error('The uploaded image has no file URI yet.');
            }
            return {mediaId: m.mediaId, src: toDisplaySrc(m.fileUri)};
        }));
    }

    saveBook(result: BookEditorData): Observable<BookDTO> {
        const v = result.values;
        if (!v) {
            return throwError(() => new Error('Missing book form values.'));
        }

        const ids = (values: string[]) => values.map(id => ({id}));
        const cover$: Observable<{ id: string } | undefined> = result.coverFile
            ? this.uploadCover(result.coverFile).pipe(map(id => ({id})))
            : of(undefined);
        const likes = parseWholeNumber(v.likes);
        const dislikes = parseWholeNumber(v.dislikes);
        const bookId = result.book.id;

        return cover$.pipe(
            switchMap(cover => {
                const common = {
                    title: v.title.trim(),
                    externalId: v.externalId.trim() || undefined,
                    shortDescriptionHtml: v.shortDescriptionHtml,
                    descriptionHtml: v.descriptionHtml,
                    status: v.status as BookStatus,
                    rating: v.rating as BookRating,
                    views: parseWholeNumber(v.views) ?? 0,
                    publishDate: fromDateTimeLocal(v.publishDate),
                    tags: ids(v.tagIds),
                    artists: ids(v.artistIds),
                    prequels: ids(v.prequelIds),
                    sequels: ids(v.sequelIds),
                    ...(cover ? {cover} : {})
                };

                if (bookId) {
                    return this.booksDataSet.updateById(bookId, {
                        ...common,
                        ...(likes !== null ? {likes} : {}),
                        ...(dislikes !== null ? {dislikes} : {})
                    });
                }

                return this.booksDataSet.create({
                    ...common,
                    likes,
                    dislikes,
                    library: {id: result.libraryId}
                });
            })
        );
    }

    saveChapter(result: ChapterEditorData): Observable<BookChapterDTO> {
        const v = result.values;
        if (!v) {
            return throwError(() => new Error('Missing chapter form values.'));
        }

        // Keep the dataset scoped to this book so the automatic refetch after saving reloads the right list.
        this.setChaptersSpecification(result.bookId);

        const common = {
            title: v.title.trim(),
            externalId: v.externalId.trim() || undefined,
            chapterNumber: parseWholeNumber(v.chapterNumber) ?? 1,
            views: parseWholeNumber(v.views) ?? 0,
            publishDate: fromDateTimeLocal(v.publishDate)
        };

        const chapterId = result.chapter.id;
        return chapterId
            ? this.chaptersDataSet.updateById(chapterId, common)
            : this.chaptersDataSet.create({...common, book: {id: result.bookId}});
    }

    saveVersion(result: VersionEditorData): Observable<BookChapterVersionDTO> {
        const v = result.values;
        if (!v) {
            return throwError(() => new Error('Missing version form values.'));
        }

        this.setVersionsSpecification(result.chapterId);
        this.versionsLoadedForChapterId.set(result.chapterId);

        // The version being edited, or the template a new version was started from.
        const base = result.version;
        const media = mergeVersionMedia(
            (base.media ?? []).map(m => m.id!).filter(Boolean),
            extractMediaIds(base.contentHtml, base.authorNotesStart, base.authorNotesEnd),
            extractMediaIds(v.contentHtml, v.authorNotesStart, v.authorNotesEnd)
        ).map(id => ({id}));

        const common = {
            contentHtml: v.contentHtml,
            authorNotesStart: v.authorNotesStart,
            authorNotesEnd: v.authorNotesEnd,
            contentStylesheet: v.contentStylesheet,
            contentUpdatedAt: fromDateTimeLocal(v.contentUpdatedAt) ?? new Date(),
            media
        };

        return result.mode === 'edit' && result.version.id
            ? this.versionsDataSet.updateById(result.version.id, common)
            : this.versionsDataSet.create({...common, chapter: {id: result.chapterId}});
    }

    getCoverUri(fileReferenceId: string): Observable<{ uri?: string, thumbnailUri?: string }> {
        if (!this.coverCache.has(fileReferenceId)) {
            const obs = this.attachmentDataSet.getById(fileReferenceId).pipe(
                map((att: AttachmentFileDTO) => ({
                    uri: att.fileUri ? `${environment.cdnUrl}${att.fileUri}` : undefined,
                    thumbnailUri: att.thumbnailUri ? `${environment.cdnUrl}${att.thumbnailUri}` : undefined
                })),
                catchError(() => of({})),
                shareReplay(1)
            );
            this.coverCache.set(fileReferenceId, obs);
        }
        return this.coverCache.get(fileReferenceId)!;
    }

    downloadAttachment(fileReferenceId: string, book: any): Observable<boolean> {
        return this.attachmentDataSet.getById(fileReferenceId).pipe(
            switchMap((att: AttachmentFileDTO) => {
                if (att.fileUri) {
                    const fallbackName = att.fileName || att.fileUri;
                    const cleanPath = fallbackName.split('?')[0];
                    const ext = cleanPath.includes('.') ? cleanPath.split('.').pop() : 'epub';

                    const prefixId = book.externalId || book.id;
                    const sanitizedTitle = (book.title || 'book')
                        .toLowerCase()
                        .replace(/[^a-z0-9\s-]/g, '')
                        .replace(/\s+/g, '-')
                        .replace(/-+/g, '-');

                    const customFileName = `${prefixId}-${sanitizedTitle}.${ext}`;
                    const url = att.fileUri.startsWith('http') ? att.fileUri : `${environment.cdnUrl}${att.fileUri}`;

                    return new Observable<boolean>(observer => {
                        fetch(url)
                            .then(response => {
                                if (!response.ok) throw new Error('Network response was not ok');
                                return response.blob();
                            })
                            .then(blob => {
                                const blobUrl = window.URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = blobUrl;
                                link.download = customFileName;
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);
                                window.URL.revokeObjectURL(blobUrl);
                                observer.next(true);
                                observer.complete();
                            })
                            .catch(err => {
                                console.error('Blob download failed, falling back to direct link:', err);
                                const fallbackLink = document.createElement('a');
                                fallbackLink.href = url;
                                fallbackLink.download = customFileName;
                                fallbackLink.target = '_blank';
                                document.body.appendChild(fallbackLink);
                                fallbackLink.click();
                                document.body.removeChild(fallbackLink);
                                observer.next(true);
                                observer.complete();
                            });
                    });
                }
                return of(false);
            }),
            catchError(() => of(false))
        );
    }

    fetchBooks(query: string, libraryId: string, sortParam: string = 'newest', sortDirection: string = 'desc') {
        this.booksDataSet.setSpecification({
            connector: SpecConnector.AND,
            conditions: [
                {
                    field: 'library.id',
                    operator: SpecOperator.EQUALS,
                    value: libraryId
                },
                ...parseBookSearchQuery(query)
            ]
        });

        let sortArr: string[] = [];
        if (sortParam === 'newest' || sortParam === 'date') sortArr = [`publishDate,${sortDirection}`, 'id,asc'];
        if (sortParam === 'views') sortArr = [`views,${sortDirection}`, 'id,asc'];
        if (sortParam === 'rating') sortArr = [`likes,${sortDirection}`, 'id,asc'];

        this.booksDataSet.setPageable({
            ...this.booksDataSet.getPageableSignal()(),
            sort: sortArr
        });

        // Cancels any in-flight book search so an older, slower response can't overwrite this one.
        this.booksDataSet.refresh();
    }

    private setChaptersSpecification(bookId: string) {
        this.chaptersDataSet.setSpecification({
            connector: SpecConnector.AND,
            conditions: [
                {
                    field: 'book.id',
                    operator: SpecOperator.EQUALS,
                    value: bookId
                }
            ]
        });
    }

    private bookChaptersSpec(bookId: string) {
        return {field: 'book.id', operator: SpecOperator.EQUALS, value: bookId};
    }

    fetchChapterPage(bookId: string, page: number, size: number): Observable<Page<BookChapterDTO>> {
        this.chapterPagesDataSet.setSpecification(this.bookChaptersSpec(bookId));
        this.chapterPagesDataSet.setPageable({page, size, sort: ['chapterNumber,asc', 'id,asc']});
        return this.chapterPagesDataSet.fetch();
    }

    private setVersionsSpecification(chapterId: string) {
        this.versionsDataSet.setSpecification({
            connector: SpecConnector.AND,
            conditions: [
                {
                    field: 'chapter.id',
                    operator: SpecOperator.EQUALS,
                    value: chapterId
                }
            ]
        });
    }

    fetchChapterVersions(chapterId: string) {
        this.setVersionsSpecification(chapterId);

        this.versionsDataSet.setPageable({
            ...this.versionsDataSet.getPageableSignal()(),
            // Newest content first, so the newest version is on the first page even for long histories.
            sort: ['contentUpdatedAt,desc', 'chapterVersion,desc', 'id,asc']
        });

        this.versionsDataSet.fetch().subscribe({
            next: () => this.versionsLoadedForChapterId.set(chapterId),
            error: () => {}
        });
    }
}
