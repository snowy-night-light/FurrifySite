import {Component, inject, OnDestroy, OnInit, signal} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {DatePipe, TitleCasePipe, Location} from '@angular/common';
import {PluginImportUserWorkerTaskV1RestControllerService, BookFileUserWorkerTaskV1RestControllerService, PluginImportUserWorkerTaskDTO, BookFileUserWorkerTaskDTO, CreatePluginImportUserWorkerTaskRequest, CreateBookFileUserWorkerTaskRequest, WorkStatus} from '../../../../../openapi/generated/worker';
import {Subscription, interval} from 'rxjs';
import {BookV1RestControllerService} from '../../../../../openapi/generated/storage';
import {CrudDataSet} from '../../../../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../../../../store/common/crud/crud-data-source';
import {EndpointDataSet} from '../../../../../store/common/endpoint/endpoint-data-set';
import {EndpointDataSource} from '../../../../../store/common/endpoint/endpoint-data-source';

import {RefreshButtonComponent} from '../../../../../ui/refresh-button/refresh-button.component';
import {HttpErrorResponse} from '@angular/common/http';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {parseTimestamp} from '../../../../../shared/util/date.util';

@Component({
    selector: 'app-dashboard-worker-task-details',
    standalone: true,
    imports: [DatePipe, TitleCasePipe, RefreshButtonComponent, TranslatePipe],
    templateUrl: './dashboard-worker-task-details.component.html'
})
export class DashboardWorkerTaskDetailsComponent implements OnInit, OnDestroy {
    private readonly route = inject(ActivatedRoute);
    private readonly location = inject(Location);
    private readonly pluginImportService = inject(PluginImportUserWorkerTaskV1RestControllerService);
    private readonly bookFileService = inject(BookFileUserWorkerTaskV1RestControllerService);
    private readonly pluginImportDataSet = new CrudDataSet<PluginImportUserWorkerTaskDTO, CreatePluginImportUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.pluginImportService)
    );
    private readonly bookFileDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );

    readonly task = signal<PluginImportUserWorkerTaskDTO | BookFileUserWorkerTaskDTO | null>(null);
    readonly error = signal<string | null>(null);
    readonly isLoading = signal<boolean>(true);

    readonly currentTime = signal<number>(Date.now());
    readonly isNavigatingToBook = signal<boolean>(false);

    protected readonly WorkStatus = WorkStatus;

    private readonly router = inject(Router);
    private readonly translate = inject(TranslateService);
    private readonly bookDataSet = new CrudDataSet(new CrudDataSource(inject(BookV1RestControllerService)));
    private readonly cancelEndpointDataSet = new EndpointDataSet(new EndpointDataSource());

    private refreshSub?: Subscription;
    private timerSub?: Subscription;

    readonly taskId = signal<string | null>(null);
    readonly taskSource = signal<string | null>(null);

    ngOnInit(): void {
        this.timerSub = interval(1000).subscribe(() => {
            this.currentTime.set(Date.now());
        });

        this.route.paramMap.subscribe(params => {
            const id = params.get('id');
            const source = this.route.snapshot.data['source'];
            this.taskId.set(id);
            this.taskSource.set(source);

            if (id) {
                this.loadTask(id, source, true);
                if (this.refreshSub) {
                    this.refreshSub.unsubscribe();
                }
                this.refreshSub = interval(5000).subscribe(() => {
                    const currentTask = this.task();
                    if (currentTask && (currentTask.status === WorkStatus.IN_PROGRESS || currentTask.status === WorkStatus.NOT_STARTED)) {
                        this.loadTask(id, source, false);
                    }
                });
            } else {
                this.error.set(this.translate.instant('app.workers.tasks.details.loadErrors.taskIdMissing'));
                this.isLoading.set(false);
            }
        });
    }

    refresh(): void {
        const id = this.taskId();
        const source = this.taskSource();
        if (id) {
            this.loadTask(id, source, true);
        }
    }

    ngOnDestroy(): void {
        if (this.refreshSub) {
            this.refreshSub.unsubscribe();
        }
        if (this.timerSub) {
            this.timerSub.unsubscribe();
        }
    }

    goBack(): void {
        this.location.back();
    }

    navigateToBook(bookId: string): void {
        if (this.isNavigatingToBook()) return;
        this.isNavigatingToBook.set(true);
        this.bookDataSet.getById(bookId, {quiet: true}).subscribe({
            next: (book) => {
                this.isNavigatingToBook.set(false);
                if (book.library?.id) {
                    this.router.navigate(['/dashboard', book.library.id, 'books', bookId]);
                } else {
                    this.error.set(this.translate.instant('app.workers.tasks.details.loadErrors.bookLibraryUnknown'));
                }
            },
            error: () => {
                this.isNavigatingToBook.set(false);
                this.error.set(this.translate.instant('app.workers.tasks.details.loadErrors.bookNotFound'));
            }
        });
    }

    getRemainingTime(targetDate?: Date | string): string | null {
        const target = parseTimestamp(targetDate);
        if (target === null) return null;
        const now = this.currentTime();
        const diff = target - now;

        if (diff <= 0) return '00:00:00';
        return this.formatDuration(diff);
    }

    getElapsedTime(startDate?: Date | string): string | null {
        const start = parseTimestamp(startDate);
        if (start === null) return null;
        const now = this.currentTime();
        const diff = now - start;

        if (diff <= 0) return '00:00:00';
        return this.formatDuration(diff);
    }

    getTotalDuration(startDate?: Date | string, endDate?: Date | string): string | null {
        const start = parseTimestamp(startDate);
        const end = parseTimestamp(endDate);
        if (start === null || end === null) return null;
        const diff = end - start;

        if (diff <= 0) return '00:00:00';
        return this.formatDuration(diff);
    }

    private formatDuration(ms: number): string {
        const totalSeconds = Math.floor(ms / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        const pad = (n: number) => n.toString().padStart(2, '0');

        if (hours > 0) {
            return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
        }
        return `${pad(minutes)}:${pad(seconds)}`;
    }

    private loadTask(id: string, source: string | null, showLoading = true): void {
        if (showLoading) {
            this.isLoading.set(true);
        }

        const observer = {
            next: (data: PluginImportUserWorkerTaskDTO | BookFileUserWorkerTaskDTO) => {
                this.task.set(data);
                this.error.set(null);
                this.isLoading.set(false);
            },
            error: (err: HttpErrorResponse) => {
                if (err.status === 404) {
                    this.error.set(this.translate.instant('app.workers.tasks.details.loadErrors.taskLoadFailed'));
                }
                this.isLoading.set(false);
            }
        };

        if (source === 'book-file-generation') {
            this.bookFileDataSet.getById(id).subscribe(observer);
        } else {
            this.pluginImportDataSet.getById(id).subscribe(observer);
        }
    }

    statusClass(status?: WorkStatus): string {
        switch (status) {
            case WorkStatus.NOT_STARTED: return 'badge-outline text-base-content/70 border-base-content/20';
            case WorkStatus.IN_PROGRESS: return 'badge-warning';
            case WorkStatus.COMPLETED: return 'badge-success';
            case WorkStatus.FAILED: return 'badge-error';
            case WorkStatus.CANCELLED: return 'badge-neutral';
            default: return 'badge-ghost';
        }
    }

    readonly isCancelling = signal<boolean>(false);

    cancel(task: PluginImportUserWorkerTaskDTO | BookFileUserWorkerTaskDTO): void {
        if (!task.id) return;

        this.isCancelling.set(true);
        const source = this.route.snapshot.data['source'];
        const taskId = task.id;

        const request = this.cancelEndpointDataSet.sendRequest(() => source === 'book-file-generation'
            ? this.bookFileService.cancel(taskId)
            : this.pluginImportService.cancel(taskId));

        request.subscribe({
            next: () => {
                this.isCancelling.set(false);
                this.loadTask(taskId, source, false);
            },
            error: () => {
                this.isCancelling.set(false);
                this.loadTask(taskId, source, false);
            }
        });
    }

    isPluginImportTask(task: PluginImportUserWorkerTaskDTO | BookFileUserWorkerTaskDTO): task is PluginImportUserWorkerTaskDTO {
        return 'provider' in task;
    }

    isBookFileTask(task: PluginImportUserWorkerTaskDTO | BookFileUserWorkerTaskDTO): task is BookFileUserWorkerTaskDTO {
        return 'sourceBookReferenceId' in task;
    }
}
