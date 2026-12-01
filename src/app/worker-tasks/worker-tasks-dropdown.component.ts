import {AfterViewInit, Component, effect, ElementRef, inject, OnDestroy, OnInit, signal, untracked, viewChild} from '@angular/core';
import {DatePipe, DecimalPipe, NgTemplateOutlet} from '@angular/common';
import {RouterLink} from '@angular/router';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {WorkStatus} from '../../openapi/generated/worker';
import {BookV1RestControllerService} from '../../openapi/generated/storage';
import {CrudDataSet} from '../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../store/common/crud/crud-data-source';
import {RefreshButtonComponent} from '../../ui/refresh-button/refresh-button.component';
import {WorkerTaskListItem, WorkerTasksService, WorkerTaskTimeFilter} from './worker-tasks.service';
import {parseTimestamp} from '../../shared/util/date.util';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

@Component({
    selector: 'app-worker-tasks-dropdown',
    standalone: true,
    imports: [RefreshButtonComponent, DatePipe, DecimalPipe, RouterLink, NgTemplateOutlet, TranslatePipe],
    templateUrl: './worker-tasks-dropdown.component.html',
    host: {class: 'block'}
})
export class WorkerTasksDropdownComponent implements OnInit, AfterViewInit, OnDestroy {
    readonly workerTasksService = inject(WorkerTasksService);
    private readonly translate = inject(TranslateService);
    private readonly bookDataSet = new CrudDataSet(new CrudDataSource(inject(BookV1RestControllerService)));
    protected readonly WorkStatus = WorkStatus;

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    scrollContainer = viewChild<ElementRef<HTMLElement>>('scrollContainer');

    readonly isOpen = signal(false);
    private dropdownElement: HTMLElement | null = null;
    private readonly onFocusIn = () => this.isOpen.set(true);
    private readonly onFocusOut = (event: FocusEvent) => {
        const next = event.relatedTarget as Node | null;
        if (!next || !this.dropdownElement?.contains(next)) this.isOpen.set(false);
    };

    readonly now = signal(Date.now());
    private nowTimer?: ReturnType<typeof setInterval>;
    private nowTimerMs = 0;

    readonly bookTitles = signal<Record<string, string>>({});
    private readonly requestedTitles = new Set<string>();

    readonly timeFilters: { value: WorkerTaskTimeFilter, labelKey: string, titleKey: string }[] = [
        {value: '24h', labelKey: 'app.workers.dropdown.timeTabs.last24Hours', titleKey: 'app.workers.tasks.list.filters.time.last24Hours'},
        {value: '48h', labelKey: 'app.workers.dropdown.timeTabs.last48Hours', titleKey: 'app.workers.tasks.list.filters.time.last48Hours'},
        {value: '1w', labelKey: 'app.workers.dropdown.timeTabs.lastWeek', titleKey: 'app.workers.tasks.list.filters.time.lastWeek'},
        {value: '1m', labelKey: 'app.workers.dropdown.timeTabs.lastMonth', titleKey: 'app.workers.tasks.list.filters.time.lastMonth'},
        {value: 'all', labelKey: 'app.workers.dropdown.timeTabs.allTime', titleKey: 'app.workers.tasks.list.filters.time.allTime'}
    ];

    constructor() {
        effect(() => {
            if (!this.isOpen()) return;
            untracked(() => {
                this.workerTasksService.refresh();
                this.now.set(Date.now());
                const el = this.scrollContainer()?.nativeElement;
                if (el) el.scrollTop = 0;
            });
        });

        effect(() => {
            const open = this.isOpen();
            const hasRunningTimer = this.workerTasksService.overview().running.some(t => !!t.startedAt);
            untracked(() => this.setTickRate(!open ? 0 : hasRunningTimer ? 1000 : 30_000));
        });

        effect(() => {
            const {running, recentFailedBookFiles} = this.workerTasksService.overview();
            untracked(() => [...running, ...recentFailedBookFiles].forEach(t => t.bookId && this.loadBookTitle(t.bookId)));
        });
    }

    ngOnInit(): void {
        this.workerTasksService.refresh();
    }

    /** 0 stops the clock. */
    private setTickRate(ms: number) {
        if (ms === this.nowTimerMs) return;
        clearInterval(this.nowTimer);
        this.nowTimer = undefined;
        this.nowTimerMs = ms;
        if (ms > 0) {
            this.now.set(Date.now());
            this.nowTimer = setInterval(() => this.now.set(Date.now()), ms);
        }
    }

    ngAfterViewInit(): void {
        this.dropdownElement = this.host.nativeElement.closest<HTMLElement>('.dropdown');
        this.dropdownElement?.addEventListener('focusin', this.onFocusIn);
        this.dropdownElement?.addEventListener('focusout', this.onFocusOut);
        if (this.dropdownElement?.contains(document.activeElement)) this.isOpen.set(true);
    }

    ngOnDestroy(): void {
        this.dropdownElement?.removeEventListener('focusin', this.onFocusIn);
        this.dropdownElement?.removeEventListener('focusout', this.onFocusOut);
        clearInterval(this.nowTimer);
    }

    private loadBookTitle(bookId: string) {
        if (this.requestedTitles.has(bookId)) return;
        this.requestedTitles.add(bookId);
        this.bookDataSet.getById(bookId, {quiet: true}).subscribe({
            next: book => book.title && this.bookTitles.update(t => ({...t, [bookId]: book.title!})),
            error: () => {}
        });
    }

    taskTitle(task: WorkerTaskListItem): string {
        if (task.source === 'book-file-generation') {
            return (task.bookId && this.bookTitles()[task.bookId]) || this.translate.instant('app.workers.dropdown.bookFiles');
        }
        return task.detail || this.importLabel(task);
    }

    taskSubtitle(task: WorkerTaskListItem): string {
        if (task.source === 'book-file-generation') return this.translate.instant('app.workers.dropdown.bookFileGeneration');
        return task.detail ? this.importLabel(task) : this.translate.instant('app.workers.dropdown.bookImport');
    }

    private importLabel(task: WorkerTaskListItem): string {
        return task.provider
            ? this.translate.instant('app.workers.dropdown.importWithProvider', {provider: task.provider})
            : this.translate.instant('app.workers.dropdown.import');
    }

    isActive(task: WorkerTaskListItem): boolean {
        return this.workerTasksService.isActive(task);
    }

    isCancelling(task: WorkerTaskListItem): boolean {
        return this.workerTasksService.cancellingTaskIds().has(task.id);
    }

    cancel(event: Event, task: WorkerTaskListItem): void {
        event.preventDefault();
        event.stopPropagation();
        // Keep the dropdown open (focus stays inside it) while cancelling.
        ((event.currentTarget as HTMLElement | null)?.closest('.dropdown-content') as HTMLElement | null)?.focus();
        this.workerTasksService.cancel(task);
    }

    getTaskRoute(task: WorkerTaskListItem): string[] | null {
        if (task.source === 'plugin-import') return ['/dashboard/workers/tasks/plugin/imports', task.id];
        if (task.source === 'book-file-generation') return ['/dashboard/workers/tasks/book/files', task.id];
        return null;
    }

    listQuery(status?: WorkStatus, source: 'plugin-import' | 'book-file-generation' = 'book-file-generation') {
        return {source, ...(status ? {status} : {})};
    }

    closeDropdown(event: Event): void {
        ((event.currentTarget as HTMLElement | null)?.closest('.dropdown-content') as HTMLElement | null)?.blur();
    }

    setFilter(filter: WorkerTaskTimeFilter) {
        if (filter !== this.workerTasksService.timeFilter()) {
            this.workerTasksService.setTimeFilter(filter);
        }
    }

    /**
     * Relative time in the current language ("now", "5 min. ago", "in 2 hr.", "3 days ago"...), via the browser's
     * Intl.RelativeTimeFormat, so no wording needs translating by hand.
     */
    relative(value?: Date | string): string {
        const time = parseTimestamp(value);
        if (time === null) return '';
        const diffMs = time - this.now();
        const absMs = Math.abs(diffMs);
        const format = this.relativeTimeFormat();
        if (absMs < MINUTE_MS) return format.format(0, 'second');
        if (absMs < HOUR_MS) return format.format(Math.round(diffMs / MINUTE_MS), 'minute');
        if (absMs < DAY_MS) return format.format(Math.round(diffMs / HOUR_MS), 'hour');
        return format.format(Math.round(diffMs / DAY_MS), 'day');
    }

    private relativeTimeFormatCache?: { language: string, format: Intl.RelativeTimeFormat };

    private relativeTimeFormat(): Intl.RelativeTimeFormat {
        const language = this.translate.getCurrentLang() || this.translate.getFallbackLang() || 'en-US';
        if (this.relativeTimeFormatCache?.language !== language) {
            this.relativeTimeFormatCache = {language, format: new Intl.RelativeTimeFormat(language, {numeric: 'auto', style: 'short'})};
        }
        return this.relativeTimeFormatCache.format;
    }

    /** Running time as "4:05" / "1:02:33". */
    elapsed(since?: Date | string): string {
        const start = parseTimestamp(since);
        if (start === null) return '';
        const total = Math.max(0, Math.floor((this.now() - start) / 1000));
        const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
        const pad = (n: number) => n.toString().padStart(2, '0');
        return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
    }

    statusIcon(status?: WorkStatus): string {
        switch (status) {
            case WorkStatus.COMPLETED: return 'bi bi-check-circle-fill text-success';
            case WorkStatus.FAILED: return 'bi bi-x-circle-fill text-error';
            case WorkStatus.CANCELLED: return 'bi bi-slash-circle text-base-content/50';
            case WorkStatus.NOT_STARTED: return 'bi bi-clock text-base-content/60';
            case WorkStatus.IN_PROGRESS: return 'bi bi-arrow-repeat text-warning';
            default: return 'bi bi-question-circle text-base-content/50';
        }
    }

    outcomeLabel(status: WorkStatus): string {
        switch (status) {
            case WorkStatus.COMPLETED: return this.translate.instant('app.workers.dropdown.outcomes.generated');
            case WorkStatus.FAILED: return this.translate.instant('app.workers.dropdown.outcomes.failed');
            case WorkStatus.CANCELLED: return this.translate.instant('app.workers.dropdown.outcomes.cancelled');
            default: return status.toLowerCase().replaceAll('_', ' ');
        }
    }

    outcomeClass(status: WorkStatus): string {
        switch (status) {
            case WorkStatus.COMPLETED: return 'badge-success badge-soft';
            case WorkStatus.FAILED: return 'badge-error badge-soft';
            default: return 'badge-ghost';
        }
    }
}
