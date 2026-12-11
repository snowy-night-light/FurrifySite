import {computed, inject, Injectable, signal} from '@angular/core';
import {finalize, forkJoin, Observable} from 'rxjs';
import {
    BookFileUserWorkerTaskV1RestControllerService,
    BookFileUserWorkerTaskDTO,
    CreateBookFileUserWorkerTaskRequest,
    CreatePluginImportUserWorkerTaskRequest,
    ImportWorkerPluginDTO,
    PluginImportUserWorkerTaskDTO,
    PluginImportUserWorkerTaskV1RestControllerService,
    WorkStatus
} from '../../openapi/generated/worker';
import {Page} from '../../openapi/base/page.interface';
import {CrudDataSet} from '../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../store/common/crud/crud-data-source';
import {EndpointDataSet} from '../../store/common/endpoint/endpoint-data-set';
import {EndpointDataSource} from '../../store/common/endpoint/endpoint-data-source';
import {SpecConnector, SpecGroup, SpecOperator, SpecCondition, EntitySpecification} from '../../store/common/specification';
import {AuthService} from '../../shared/service/auth.service';
import {toTimestamp} from '../../shared/util/date.util';

export type WorkerTaskSource = 'plugin-import' | 'book-file-generation';

export type WorkerTaskTimeFilter = '24h' | '48h' | '1w' | '1m' | 'all';

export interface WorkerTaskListItem {
    id: string;
    source: WorkerTaskSource;
    provider?: string;
    status?: WorkStatus;
    createdAt?: Date | string;
    errors?: string[];
    warnings?: string[];
    /** Detail line, e.g. the imported file name. */
    detail?: string;
    startAt?: Date | string;
    startedAt?: Date | string;
    finishedAt?: Date | string;
    bookId?: string;
}

export interface WorkerTaskOutcome {
    status: WorkStatus;
    count: number;
    latestAt?: Date | string;
}

export interface WorkerTasksOverview {
    running: WorkerTaskListItem[];
    runningMore: number;
    queued: WorkerTaskListItem[];
    /** Queued book file generations, shown as one grouped row. */
    queuedBookFiles: number;
    queuedBookFilesNextAt?: Date | string;
    recentImports: WorkerTaskListItem[];
    recentFailedBookFiles: WorkerTaskListItem[];
    bookFileOutcomes: WorkerTaskOutcome[];
}

const BOOK_FILE_RUNNING_SHOWN = 3;
const BOOK_FILE_FAILED_SHOWN = 3;

@Injectable({providedIn: 'root'})
export class WorkerTasksService {
    private readonly pluginImportService = inject(PluginImportUserWorkerTaskV1RestControllerService);
    private readonly bookFileService = inject(BookFileUserWorkerTaskV1RestControllerService);
    private readonly authService = inject(AuthService);

    readonly timeFilter = signal<WorkerTaskTimeFilter>('24h');

    readonly pluginImportTaskDataSet = new CrudDataSet<PluginImportUserWorkerTaskDTO, CreatePluginImportUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.pluginImportService)
    );
    readonly pluginImportActiveTaskDataSet = new CrudDataSet<PluginImportUserWorkerTaskDTO, CreatePluginImportUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.pluginImportService)
    );
    readonly bookFileFailedTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    readonly bookFileInProgressTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    readonly bookFileNotStartedTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    readonly bookFileCompletedTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    readonly bookFileCancelledTaskDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    readonly installedPluginsEndpointDataSet = new EndpointDataSet(new EndpointDataSource());
    private readonly cancelEndpointDataSet = new EndpointDataSet(new EndpointDataSource());

    constructor() {
        const activeSpecPlugin: SpecGroup = {
            connector: SpecConnector.OR,
            conditions: [
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.IN_PROGRESS },
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.NOT_STARTED }
            ]
        };
        this.pluginImportActiveTaskDataSet.setSpecification(activeSpecPlugin);

        const inProgressSpecBookFile: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: [
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.IN_PROGRESS }
            ]
        };
        this.bookFileInProgressTaskDataSet.setSpecification(inProgressSpecBookFile);

        const notStartedSpecBookFile: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: [
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.NOT_STARTED }
            ]
        };
        this.bookFileNotStartedTaskDataSet.setSpecification(notStartedSpecBookFile);

        setInterval(() => {
            if (this.authService.isAuthenticated()) {
                this.refresh();
            }
        }, 10000);
    }

    setTimeFilter(filter: WorkerTaskTimeFilter): void {
        this.timeFilter.set(filter);
        this.refresh();
    }

    private toImportItem(task: PluginImportUserWorkerTaskDTO): WorkerTaskListItem {
        return {
            id: task.id!,
            source: 'plugin-import',
            provider: task.provider,
            detail: task.fileName,
            status: task.status,
            createdAt: task.createdAt,
            startAt: task.startAt,
            startedAt: task.startedAt,
            finishedAt: task.finishedAt,
            errors: task.errors,
            warnings: task.warnings
        };
    }

    private toBookFileItem(task: BookFileUserWorkerTaskDTO): WorkerTaskListItem {
        return {
            id: task.id!,
            source: 'book-file-generation',
            status: task.status,
            createdAt: task.createdAt,
            startAt: task.startAt,
            startedAt: task.startedAt,
            finishedAt: task.finishedAt,
            errors: task.errors,
            warnings: task.warnings,
            bookId: task.sourceBookReferenceId
        };
    }

    readonly overview = computed<WorkerTasksOverview>(() => {
        const imports = Array.from(new Map([
            ...(this.pluginImportActiveTaskDataSet.getPageSignal()()?.content ?? []),
            ...(this.pluginImportTaskDataSet.getPageSignal()()?.content ?? [])
        ].filter(t => t.id).map(t => [t.id!, t])).values())
            .filter(t => !this.cancellingTaskIds().has(t.id!))
            .map(t => this.toImportItem(t));

        const byNewest = (a: WorkerTaskListItem, b: WorkerTaskListItem) =>
            toTimestamp(b.finishedAt ?? b.startedAt ?? b.createdAt) - toTimestamp(a.finishedAt ?? a.startedAt ?? a.createdAt);
        const bySoonest = (a: WorkerTaskListItem, b: WorkerTaskListItem) =>
            toTimestamp(a.startAt ?? a.createdAt) - toTimestamp(b.startAt ?? b.createdAt);

        const runningPage = this.bookFileInProgressTaskDataSet.getPageSignal()();
        const runningBookFiles = (runningPage?.content ?? []).filter(t => t.id && !this.cancellingTaskIds().has(t.id))
            .slice(0, BOOK_FILE_RUNNING_SHOWN).map(t => this.toBookFileItem(t));

        const queuedPage = this.bookFileNotStartedTaskDataSet.getPageSignal()();
        const failedPage = this.bookFileFailedTaskDataSet.getPageSignal()();

        const outcome = (status: WorkStatus, page?: Page<BookFileUserWorkerTaskDTO>): WorkerTaskOutcome =>
            ({status, count: this.extractTotalElements(page), latestAt: page?.content?.[0]?.finishedAt ?? page?.content?.[0]?.createdAt});

        return {
            running: [
                ...imports.filter(t => t.status === WorkStatus.IN_PROGRESS),
                ...runningBookFiles
            ].sort(byNewest),
            runningMore: Math.max(0, this.extractTotalElements(runningPage) - runningBookFiles.length),
            queued: imports.filter(t => t.status === WorkStatus.NOT_STARTED).sort(bySoonest),
            queuedBookFiles: this.extractTotalElements(queuedPage),
            queuedBookFilesNextAt: queuedPage?.content?.[0]?.startAt,
            recentImports: imports.filter(t => !this.isActive(t)).sort(byNewest),
            recentFailedBookFiles: (failedPage?.content ?? []).filter(t => t.id).slice(0, BOOK_FILE_FAILED_SHOWN).map(t => this.toBookFileItem(t)),
            bookFileOutcomes: [
                outcome(WorkStatus.COMPLETED, this.bookFileCompletedTaskDataSet.getPageSignal()()),
                outcome(WorkStatus.FAILED, failedPage),
                outcome(WorkStatus.CANCELLED, this.bookFileCancelledTaskDataSet.getPageSignal()())
            ].filter(o => o.count > 0)
        };
    });

    readonly isRefreshing = computed(() =>
        this.pluginImportTaskDataSet.getIsFetchingSignal()() || this.bookFileFailedTaskDataSet.getIsFetchingSignal()() ||
        this.pluginImportActiveTaskDataSet.getIsFetchingSignal()() || this.bookFileInProgressTaskDataSet.getIsFetchingSignal()() ||
        this.bookFileNotStartedTaskDataSet.getIsFetchingSignal()() || this.bookFileCompletedTaskDataSet.getIsFetchingSignal()() ||
        this.bookFileCancelledTaskDataSet.getIsFetchingSignal()()
    );
    readonly cancellingTaskIds = signal<Set<string>>(new Set());
    /**
     * Running + queued tasks according to the backend's totals, minus the ones being cancelled right now (their
     * status only changes once the cancel request finishes and the lists are refetched).
     */
    readonly activeTasksCount = computed(() => {
        const activeTotal = this.extractTotalElements(this.pluginImportActiveTaskDataSet.getPageSignal()())
            + this.extractTotalElements(this.bookFileInProgressTaskDataSet.getPageSignal()())
            + this.extractTotalElements(this.bookFileNotStartedTaskDataSet.getPageSignal()());
        return Math.max(0, activeTotal - this.cancellingTaskIds().size);
    });
    readonly hasActiveTasks = computed(() => this.activeTasksCount() > 0);

    refresh(): void {
        let startTimeISO: string | undefined = undefined;
        const filter = this.timeFilter();
        if (filter !== 'all') {
            const now = Date.now();
            let offset = 24 * 60 * 60 * 1000; // 24h
            switch (filter) {
                case '48h': offset = 48 * 60 * 60 * 1000; break;
                case '1w': offset = 7 * 24 * 60 * 60 * 1000; break;
                case '1m': offset = 30 * 24 * 60 * 60 * 1000; break;
            }
            startTimeISO = new Date(now - offset).toISOString();
        }

        const buildConditions = (baseConditions: SpecCondition[]): EntitySpecification[] => {
            if (startTimeISO) {
                return [...baseConditions, { field: 'finishedAt', operator: SpecOperator.GREATER_EQUALS, value: startTimeISO }];
            }
            return baseConditions;
        };

        const pluginHistorySpec: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: buildConditions([
                { field: 'status', operator: SpecOperator.NOT_EQUALS, value: WorkStatus.IN_PROGRESS },
                { field: 'status', operator: SpecOperator.NOT_EQUALS, value: WorkStatus.NOT_STARTED }
            ])
        };
        this.pluginImportTaskDataSet.setSpecification(pluginHistorySpec);
        this.pluginImportTaskDataSet.setPageable({page: 0, size: 10, sort: ['createdAt,desc']});

        const historySpec: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: buildConditions([
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.FAILED }
            ])
        };
        this.bookFileFailedTaskDataSet.setSpecification(historySpec);
        this.bookFileFailedTaskDataSet.setPageable({page: 0, size: BOOK_FILE_FAILED_SHOWN, sort: ['createdAt,desc']});

        const completedSpecBookFile: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: buildConditions([
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.COMPLETED }
            ])
        };
        this.bookFileCompletedTaskDataSet.setSpecification(completedSpecBookFile);
        this.bookFileCompletedTaskDataSet.setPageable({page: 0, size: 1, sort: ['createdAt,desc']});

        const cancelledSpecBookFile: SpecGroup = {
            connector: SpecConnector.AND,
            conditions: buildConditions([
                { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.CANCELLED }
            ])
        };
        this.bookFileCancelledTaskDataSet.setSpecification(cancelledSpecBookFile);
        this.bookFileCancelledTaskDataSet.setPageable({page: 0, size: 1, sort: ['createdAt,desc']});

        this.pluginImportActiveTaskDataSet.setPageable({page: 0, size: 50, sort: ['createdAt,desc']});
        this.bookFileInProgressTaskDataSet.setPageable({page: 0, size: BOOK_FILE_RUNNING_SHOWN, sort: ['createdAt,desc']});
        this.bookFileNotStartedTaskDataSet.setPageable({page: 0, size: 1, sort: ['startAt,asc', 'createdAt,asc']});

        // refresh() cancels the previous poll's request if it's still running, so slow responses don't pile up.
        this.pluginImportTaskDataSet.refresh();
        this.bookFileFailedTaskDataSet.refresh();
        this.pluginImportActiveTaskDataSet.refresh();
        this.bookFileInProgressTaskDataSet.refresh();
        this.bookFileNotStartedTaskDataSet.refresh();
        this.bookFileCompletedTaskDataSet.refresh();
        this.bookFileCancelledTaskDataSet.refresh();
    }

    getInstalledPlugins(): Observable<ImportWorkerPluginDTO[]> {
        return this.installedPluginsEndpointDataSet.sendRequest(() => this.pluginImportService.getInstalledPlugins());
    }

    cancel(task: WorkerTaskListItem): void {
        this.cancellingTaskIds.update(ids => new Set(ids).add(task.id));

        const request = this.cancelEndpointDataSet.sendRequest(() => task.source === 'plugin-import'
            ? this.pluginImportService.cancel(task.id)
            : this.bookFileService.cancel(task.id));

        request.subscribe({
            next: () => {
                forkJoin([
                    this.pluginImportTaskDataSet.fetch(),
                    this.bookFileFailedTaskDataSet.fetch(),
                    this.pluginImportActiveTaskDataSet.fetch(),
                    this.bookFileInProgressTaskDataSet.fetch(),
                    this.bookFileNotStartedTaskDataSet.fetch(),
                    this.bookFileCompletedTaskDataSet.fetch(),
                    this.bookFileCancelledTaskDataSet.fetch()
                ]).pipe(
                    // Runs on success, error, and when a fetch was superseded by a newer one (forkJoin then
                    // completes without emitting), so the task never stays stuck as "cancelling".
                    finalize(() => this.cancellingTaskIds.update(ids => {
                        const updated = new Set(ids);
                        updated.delete(task.id);
                        return updated;
                    }))
                ).subscribe({error: () => {}});
            },
            error: () => {
                this.cancellingTaskIds.update(ids => {
                    const updated = new Set(ids);
                    updated.delete(task.id);
                    return updated;
                });
                this.refresh();
            }
        });
    }

    isActive(task: WorkerTaskListItem): boolean {
        return task.status === WorkStatus.NOT_STARTED || task.status === WorkStatus.IN_PROGRESS;
    }

    private extractTotalElements(page?: { content?: unknown[]; page?: { totalElements?: number }; totalElements?: number }): number {
        if (!page) {
            return 0;
        }
        if (typeof page.page?.totalElements === 'number') {
            return page.page.totalElements;
        }
        if (typeof page.totalElements === 'number') {
            return page.totalElements;
        }
        return page.content?.length ?? 0;
    }
}
