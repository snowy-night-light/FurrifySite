import {Component, computed, inject, OnDestroy, OnInit, Signal, signal} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {map} from 'rxjs/operators';
import {DatePipe, TitleCasePipe} from '@angular/common';
import {RouterLink, Router, ActivatedRoute} from '@angular/router';
import {WorkerTaskTimeFilter} from '../../../../worker-tasks/worker-tasks.service';
import {
    WorkStatus,
    PluginImportUserWorkerTaskV1RestControllerService,
    BookFileUserWorkerTaskV1RestControllerService,
    PluginImportUserWorkerTaskDTO,
    BookFileUserWorkerTaskDTO,
    CreatePluginImportUserWorkerTaskRequest,
    CreateBookFileUserWorkerTaskRequest
} from '../../../../../openapi/generated/worker';
import {RefreshButtonComponent} from '../../../../../ui/refresh-button/refresh-button.component';
import {SelectComponent} from '../../../../../ui/select/select.component';
import {PaginationComponent} from '../../../../../ui/pagination/pagination.component';
import {CrudDataSet} from '../../../../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../../../../store/common/crud/crud-data-source';
import {EndpointDataSet} from '../../../../../store/common/endpoint/endpoint-data-set';
import {EndpointDataSource} from '../../../../../store/common/endpoint/endpoint-data-source';
import {EntitySpecification, SpecConnector, SpecGroup, SpecOperator} from '../../../../../store/common/specification';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {toTimestamp} from '../../../../../shared/util/date.util';

export type WorkerTaskSourceFilter = 'all' | 'plugin-import' | 'book-file-generation';
export type WorkerTaskSortField = 'createdAt' | 'startedAt' | 'finishedAt';
export type WorkerTaskSortDirection = 'desc' | 'asc';
export type WorkerTaskStatusFilter = 'all' | WorkStatus;

export interface DashboardWorkerTaskListItem {
    id: string;
    source: 'plugin-import' | 'book-file-generation';
    label: string;
    status?: WorkStatus;
    createdAt?: Date | string;
    startedAt?: Date | string;
    finishedAt?: Date | string;
    errors?: string[];
    warnings?: string[];
}

@Component({
    selector: 'app-dashboard-worker-tasks',
    standalone: true,
    imports: [DatePipe, TitleCasePipe, RouterLink, RefreshButtonComponent, SelectComponent, PaginationComponent, TranslatePipe],
    templateUrl: './dashboard-worker-tasks.component.html'
})
export class DashboardWorkerTasksComponent implements OnInit, OnDestroy {
    private readonly pluginImportService = inject(PluginImportUserWorkerTaskV1RestControllerService);
    private readonly bookFileService = inject(BookFileUserWorkerTaskV1RestControllerService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly translate = inject(TranslateService);

    protected readonly WorkStatus = WorkStatus;

    readonly pluginImportDataSet = new CrudDataSet<PluginImportUserWorkerTaskDTO, CreatePluginImportUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.pluginImportService)
    );
    readonly bookFileDataSet = new CrudDataSet<BookFileUserWorkerTaskDTO, CreateBookFileUserWorkerTaskRequest, Record<string, unknown>>(
        new CrudDataSource(this.bookFileService)
    );
    private readonly cancelEndpointDataSet = new EndpointDataSet(new EndpointDataSource());

    /** Select options with translated labels; updates when translations load or the language changes. */
    private translatedOptions<T>(options: {value: T, labelKey: string}[]): Signal<{value: T, label: string}[]> {
        return toSignal(
            this.translate.stream(options.map(o => o.labelKey)).pipe(
                map((labels: Record<string, string>) => options.map(o => ({value: o.value, label: labels[o.labelKey]})))
            ),
            {initialValue: options.map(o => ({value: o.value, label: ''}))}
        );
    }

    timeFilters = this.translatedOptions<WorkerTaskTimeFilter>([
        {value: '24h', labelKey: 'app.workers.tasks.list.filters.time.last24Hours'},
        {value: '48h', labelKey: 'app.workers.tasks.list.filters.time.last48Hours'},
        {value: '1w', labelKey: 'app.workers.tasks.list.filters.time.lastWeek'},
        {value: '1m', labelKey: 'app.workers.tasks.list.filters.time.lastMonth'},
        {value: 'all', labelKey: 'app.workers.tasks.list.filters.time.allTime'}
    ]);

    sourceFilters = this.translatedOptions<WorkerTaskSourceFilter>([
        {value: 'all', labelKey: 'app.workers.tasks.list.filters.source.all'},
        {value: 'plugin-import', labelKey: 'app.workers.tasks.list.filters.source.pluginImports'},
        {value: 'book-file-generation', labelKey: 'app.workers.tasks.list.filters.source.bookFileGeneration'}
    ]);

    sortFields = this.translatedOptions<WorkerTaskSortField>([
        {value: 'createdAt', labelKey: 'app.workers.tasks.list.filters.sortField.createdAt'},
        {value: 'startedAt', labelKey: 'app.workers.tasks.list.filters.sortField.startedAt'},
        {value: 'finishedAt', labelKey: 'app.workers.tasks.list.filters.sortField.finishedAt'}
    ]);

    sortDirections = this.translatedOptions<WorkerTaskSortDirection>([
        {value: 'desc', labelKey: 'app.workers.tasks.list.filters.sortDirection.descending'},
        {value: 'asc', labelKey: 'app.workers.tasks.list.filters.sortDirection.ascending'}
    ]);

    timeFilter = signal<WorkerTaskTimeFilter>('24h');
    sourceFilter = signal<WorkerTaskSourceFilter>('all');
    sortField = signal<WorkerTaskSortField>('createdAt');
    sortDirection = signal<WorkerTaskSortDirection>('desc');
    statusFilter = signal<WorkerTaskStatusFilter>('all');

    currentPage = signal<number>(0);

    statusFilters = this.translatedOptions<WorkerTaskStatusFilter>([
        {value: 'all', labelKey: 'app.workers.tasks.list.filters.status.all'},
        {value: WorkStatus.NOT_STARTED, labelKey: 'app.workers.tasks.list.filters.status.notStarted'},
        {value: WorkStatus.IN_PROGRESS, labelKey: 'app.workers.tasks.list.filters.status.inProgress'},
        {value: WorkStatus.COMPLETED, labelKey: 'app.workers.tasks.list.filters.status.completed'},
        {value: WorkStatus.FAILED, labelKey: 'app.workers.tasks.list.filters.status.failed'},
        {value: WorkStatus.CANCELLED, labelKey: 'app.workers.tasks.list.filters.status.cancelled'}
    ]);

    readonly isRefreshing = computed(() =>
        this.pluginImportDataSet.getIsFetchingSignal()() || this.bookFileDataSet.getIsFetchingSignal()()
    );

    readonly cancellingTaskIds = signal<Set<string>>(new Set());

    readonly combinedTasks = computed<DashboardWorkerTaskListItem[]>(() => {
        const pluginImports = this.pluginImportDataSet.getPageSignal()()?.content ?? [];
        const bookFiles = this.bookFileDataSet.getPageSignal()()?.content ?? [];

        const tasks: DashboardWorkerTaskListItem[] = [];

        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'plugin-import') {
            for (const task of pluginImports) {
                if (task.id) {
                    tasks.push({
                        id: task.id,
                        source: 'plugin-import',
                        label: 'Import' + (task.provider ? ' · ' + task.provider : ''),
                        status: task.status,
                        createdAt: task.createdAt,
                        startedAt: task.startedAt,
                        finishedAt: task.finishedAt,
                        errors: task.errors,
                        warnings: task.warnings
                    });
                }
            }
        }

        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'book-file-generation') {
            for (const task of bookFiles) {
                if (task.id) {
                    tasks.push({
                        id: task.id,
                        source: 'book-file-generation',
                        label: 'Book File Generation',
                        status: task.status,
                        createdAt: task.createdAt,
                        startedAt: task.startedAt,
                        finishedAt: task.finishedAt,
                        errors: task.errors,
                        warnings: task.warnings
                    });
                }
            }
        }

        const sortField = this.sortField();
        const sortDirection = this.sortDirection();

        return tasks.sort((a, b) => {
            const aInProgress = a.status === WorkStatus.IN_PROGRESS ? 0 : 1;
            const bInProgress = b.status === WorkStatus.IN_PROGRESS ? 0 : 1;
            if (aInProgress !== bInProgress) return aInProgress - bInProgress;

            const valA = toTimestamp(a[sortField]);
            const valB = toTimestamp(b[sortField]);

            if (valA === valB) return 0;

            if (sortDirection === 'desc') {
                return valB - valA;
            } else {
                return valA - valB;
            }
        });
    });

    ngOnInit(): void {
        const params = this.route.snapshot.queryParamMap;
        if (params.has('time')) this.timeFilter.set(params.get('time') as any);
        if (params.has('source')) this.sourceFilter.set(params.get('source') as any);
        if (params.has('sort')) this.sortField.set(params.get('sort') as any);
        if (params.has('dir')) this.sortDirection.set(params.get('dir') as any);
        if (params.has('status')) this.statusFilter.set(params.get('status') as any);
        if (params.has('page')) this.currentPage.set(parseInt(params.get('page') || '0', 10));

        this.refresh();
    }

    ngOnDestroy(): void {
    }

    setTimeFilter(val: string): void {
        if (val === '24h' || val === '48h' || val === '1w' || val === '1m' || val === 'all') {
            this.timeFilter.set(val);
            this.refresh();
        }
    }

    setSourceFilter(val: string): void {
        if (val === 'all' || val === 'plugin-import' || val === 'book-file-generation') {
            this.sourceFilter.set(val);
            this.refresh();
        }
    }

    setSortField(val: string): void {
        if (val === 'createdAt' || val === 'startedAt' || val === 'finishedAt') {
            this.sortField.set(val);
            this.refresh();
        }
    }

    setSortDirection(val: string): void {
        if (val === 'desc' || val === 'asc') {
            this.sortDirection.set(val);
            this.refresh();
        }
    }

    setStatusFilter(val: string): void {
        this.statusFilter.set(val as WorkerTaskStatusFilter);
        this.currentPage.set(0);
        this.refresh();
    }

    setPage(page: number): void {
        this.currentPage.set(page);
        this.refresh();
    }

    refresh(): void {
        let startTimeISO: string | undefined = undefined;
        const filter = this.timeFilter();
        if (filter !== 'all') {
            const now = Date.now();
            let offset = 24 * 60 * 60 * 1000;
            switch (filter) {
                case '48h': offset = 48 * 60 * 60 * 1000; break;
                case '1w': offset = 7 * 24 * 60 * 60 * 1000; break;
                case '1m': offset = 30 * 24 * 60 * 60 * 1000; break;
            }
            startTimeISO = new Date(now - offset).toISOString();
        }

        const conditions: EntitySpecification[] = [];
        if (startTimeISO) {
            conditions.push({
                connector: SpecConnector.OR,
                conditions: [
                    { field: 'finishedAt', operator: SpecOperator.GREATER_EQUALS, value: startTimeISO },
                    { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.NOT_STARTED },
                    { field: 'status', operator: SpecOperator.EQUALS, value: WorkStatus.IN_PROGRESS }
                ]
            });
        }

        const status = this.statusFilter();
        if (status !== 'all') {
            conditions.push({ field: 'status', operator: SpecOperator.EQUALS, value: status });
        }

        const spec: SpecGroup = {
            connector: SpecConnector.AND,
            conditions
        };

        const sortValue = this.sortField() + ',' + this.sortDirection();
        const page = this.currentPage();

        this.pluginImportDataSet.setSpecification(spec);
        this.pluginImportDataSet.setPageable({page: page, size: 20, sort: [sortValue]});

        this.bookFileDataSet.setSpecification(spec);
        this.bookFileDataSet.setPageable({page: page, size: 20, sort: [sortValue]});

        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'plugin-import') {
            this.pluginImportDataSet.fetch().subscribe();
        }
        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'book-file-generation') {
            this.bookFileDataSet.fetch().subscribe();
        }

        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
                time: this.timeFilter() !== '24h' ? this.timeFilter() : null,
                source: this.sourceFilter() !== 'all' ? this.sourceFilter() : null,
                sort: this.sortField() !== 'createdAt' ? this.sortField() : null,
                dir: this.sortDirection() !== 'desc' ? this.sortDirection() : null,
                status: this.statusFilter() !== 'all' ? this.statusFilter() : null,
                page: this.currentPage() > 0 ? this.currentPage() : null,
            },
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    readonly totalPages = computed(() => {
        let plugin = 0;
        let book = 0;
        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'plugin-import') {
            plugin = this.pluginImportDataSet.getPageSignal()()?.page?.totalPages ?? 0;
        }
        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'book-file-generation') {
            book = this.bookFileDataSet.getPageSignal()()?.page?.totalPages ?? 0;
        }
        return Math.max(plugin, book);
    });

    readonly totalElements = computed(() => {
        let total = 0;
        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'plugin-import') {
            total += this.pluginImportDataSet.getPageSignal()()?.page?.totalElements ?? 0;
        }
        if (this.sourceFilter() === 'all' || this.sourceFilter() === 'book-file-generation') {
            total += this.bookFileDataSet.getPageSignal()()?.page?.totalElements ?? 0;
        }
        return total;
    });

    isActive(task: DashboardWorkerTaskListItem): boolean {
        return task.status === WorkStatus.NOT_STARTED || task.status === WorkStatus.IN_PROGRESS;
    }

    isCancelling(task: DashboardWorkerTaskListItem): boolean {
        return this.cancellingTaskIds().has(task.id);
    }

    cancel(event: Event, task: DashboardWorkerTaskListItem): void {
        event.stopPropagation();
        event.preventDefault();

        this.cancellingTaskIds.update(ids => new Set(ids).add(task.id));

        const request = this.cancelEndpointDataSet.sendRequest(() => task.source === 'plugin-import'
            ? this.pluginImportService.cancel(task.id)
            : this.bookFileService.cancel(task.id));

        request.subscribe({
            next: () => {
                this.cancellingTaskIds.update(ids => {
                    const updated = new Set(ids);
                    updated.delete(task.id);
                    return updated;
                });
                this.refresh();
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

    statusClass(status?: WorkStatus): string {
        switch (status) {
            case WorkStatus.NOT_STARTED:
                return 'badge-outline text-base-content/70 border-base-content/20';
            case WorkStatus.IN_PROGRESS:
                return 'badge-warning';
            case WorkStatus.COMPLETED:
                return 'badge-success';
            case WorkStatus.FAILED:
                return 'badge-error';
            case WorkStatus.CANCELLED:
                return 'badge-neutral';
            default:
                return 'badge-ghost';
        }
    }

    statusLabel(status?: WorkStatus): string {
        return status?.replaceAll('_', ' ') ?? 'Unknown';
    }
}
