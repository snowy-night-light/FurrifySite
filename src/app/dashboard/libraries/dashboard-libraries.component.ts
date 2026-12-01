import {Component, computed, effect, inject, OnInit, signal, untracked, viewChild} from '@angular/core';
import {DatePipe, DecimalPipe} from '@angular/common';
import {Router, RouterLink} from '@angular/router';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {Observable, of} from 'rxjs';
import {catchError, map} from 'rxjs/operators';
import {LibraryContent, LibraryDTO, LibraryStatisticsDto} from '../../../openapi/generated/storage';
import {ModalDialogComponent} from '../../../ui/modal-dialog/modal-dialog.component';
import {RefreshButtonComponent} from '../../../ui/refresh-button/refresh-button.component';
import {UiToastService} from '../../../ui/core/service/ui-toast.service';
import {DashboardLibrariesService, LibraryRemovalState} from './dashboard-libraries.service';
import {DashboardLibraryEditComponent} from './library-edit/dashboard-library-edit.component';
import {DashboardLibraryClearComponent, LibraryClearData} from './library-clear/dashboard-library-clear.component';
import {DashboardLibraryDeleteComponent} from './library-delete/dashboard-library-delete.component';

@Component({
    selector: 'app-dashboard-libraries',
    imports: [DatePipe, DecimalPipe, RouterLink, TranslatePipe, ModalDialogComponent, RefreshButtonComponent],
    templateUrl: './dashboard-libraries.component.html'
})
export class DashboardLibrariesComponent implements OnInit {
    private readonly librariesService = inject(DashboardLibrariesService);
    private readonly toastService = inject(UiToastService);
    private readonly translate = inject(TranslateService);
    private readonly router = inject(Router);

    readonly libraries = computed(() => this.librariesService.librariesDataSet.getPageSignal()()?.content ?? []);
    readonly removingIds = this.librariesService.removingIds;
    readonly counts = this.librariesService.counts;

    readonly countItems: {
        field: keyof LibraryStatisticsDto, icon: string, key: string, route?: string,
        secondary?: { field: keyof LibraryStatisticsDto, key: string }
    }[] = [
        {field: 'booksCount', icon: 'bi bi-book', key: 'app.dashboard.sidebar.books', route: 'books',
            secondary: {field: 'chaptersCount', key: 'app.dashboard.libraries.chaptersCount'}},
        {field: 'postsCount', icon: 'bi bi-file-earmark-text', key: 'app.dashboard.sidebar.posts'},
        {field: 'collectionsCount', icon: 'bi bi-collection', key: 'app.dashboard.sidebar.collections'},
        {field: 'tagsCount', icon: 'bi bi-tags', key: 'app.dashboard.sidebar.tags', route: 'tags',
            secondary: {field: 'tagCategoriesCount', key: 'app.dashboard.libraries.categoriesCount'}},
        {field: 'artistsCount', icon: 'bi bi-palette', key: 'app.dashboard.sidebar.artists', route: 'artists'}
    ];

    private readonly partKeys: Record<LibraryContent, string> = {
        [LibraryContent.BOOKS]: 'app.dashboard.sidebar.books',
        [LibraryContent.POSTS]: 'app.dashboard.sidebar.posts',
        [LibraryContent.COLLECTIONS]: 'app.dashboard.sidebar.collections',
        [LibraryContent.TAGS]: 'app.dashboard.sidebar.tags',
        [LibraryContent.ARTISTS]: 'app.dashboard.sidebar.artists'
    };

    removalState(library: LibraryDTO): LibraryRemovalState | null {
        return this.librariesService.removalState(library);
    }

    removalLabelKey(state: LibraryRemovalState): string {
        const kind = state.parts.length ? 'clearing' : 'deletion';
        return `app.dashboard.libraries.removal.${kind}.${state.phase}`;
    }

    removalParts(state: LibraryRemovalState): string {
        return state.parts.map(p => this.translate.instant(this.partKeys[p])).join(', ');
    }

    stat(stats: LibraryStatisticsDto | null | undefined, field: keyof LibraryStatisticsDto): number | null {
        const value = stats?.[field];
        return typeof value === 'number' ? value : null;
    }

    private previouslyRemoving: ReadonlySet<string> = new Set();

    /**
     * Libraries seen being deleted (a removal that clears no particular parts). Remembered rather than read from the
     * current state: right after the deletion finishes the library can briefly still be listed without its removal
     * flags, and counting it then fails with "not found".
     */
    private readonly deletedLibraryIds = new Set<string>();

    private isBeingDeleted(library: LibraryDTO): boolean {
        if (!library.id) return false;
        const removal = this.removalState(library);
        if (removal && removal.parts.length === 0) this.deletedLibraryIds.add(library.id);
        return this.deletedLibraryIds.has(library.id);
    }

    /**
     * Counts libraries not counted yet (first visit, new ones), recounts ones being cleared on every poll so the
     * numbers drop as content goes, and once more when clearing finishes. Libraries being deleted are skipped:
     * they keep their last counts until they disappear from the list.
     */
    private readonly countLoader = effect(() => {
        const libs = this.libraries();
        const removing = this.removingIds();
        untracked(() => {
            const known = this.counts();
            const ids = libs
                .filter(library => library.id && !this.isBeingDeleted(library))
                .map(library => library.id!)
                .filter(id => !(id in known) || removing.has(id) || this.previouslyRemoving.has(id));
            this.previouslyRemoving = removing;
            if (ids.length) this.librariesService.loadCounts(ids);
        });
    });
    readonly isFetching = computed(() => this.librariesService.librariesDataSet.getIsFetchingSignal()());

    editDialog = viewChild<ModalDialogComponent<LibraryDTO, LibraryDTO>>('editDialog');
    editDialogData = signal<{ data: LibraryDTO } | undefined>(undefined);
    readonly LibraryEdit = DashboardLibraryEditComponent;

    clearDialog = viewChild<ModalDialogComponent<LibraryClearData, LibraryClearData>>('clearDialog');
    clearDialogData = signal<{ data: LibraryClearData } | undefined>(undefined);
    readonly LibraryClear = DashboardLibraryClearComponent;

    deleteDialog = viewChild<ModalDialogComponent<LibraryDTO, LibraryDTO>>('deleteDialog');
    deleteDialogData = signal<{ data: LibraryDTO } | undefined>(undefined);
    readonly LibraryDelete = DashboardLibraryDeleteComponent;

    ngOnInit() {
        this.librariesService.refresh();
    }

    refresh() {
        this.librariesService.refresh();
        this.librariesService.loadCounts(this.libraries()
            .filter(library => library.id && !this.isBeingDeleted(library))
            .map(library => library.id!));
    }

    openCreate() {
        this.editDialogData.set({data: {likesEnabled: true, dislikesEnabled: false}});
        setTimeout(() => this.editDialog()?.openModal());
    }

    openEdit(library: LibraryDTO) {
        this.editDialogData.set({data: library});
        setTimeout(() => this.editDialog()?.openModal());
    }

    openClear(library: LibraryDTO) {
        if (this.librariesService.isRemoving(library.id)) return;
        this.clearDialogData.set({data: {library}});
        setTimeout(() => this.clearDialog()?.openModal());
    }

    openDelete(library: LibraryDTO) {
        if (this.librariesService.isRemoving(library.id)) return;
        this.deleteDialogData.set({data: library});
        setTimeout(() => this.deleteDialog()?.openModal());
    }

    onSave = (library: LibraryDTO): Observable<boolean> =>
        this.librariesService.save(library).pipe(map(() => true), catchError(() => of(false)));

    onClear = (result: LibraryClearData): Observable<boolean> => {
        const id = result.library.id;
        if (!id || !result.parts?.length) return of(false);
        return this.librariesService.clear(id, result.parts).pipe(
            map(() => {
                this.toastService.addToast({
                    iconClassList: ['bi', 'bi-hourglass-split'],
                    text: this.translate.instant('app.dashboard.libraries.clearStarted', {title: result.library.title}),
                    duration: 6000,
                    color: 'success'
                });
                return true;
            }),
            catchError(() => of(false))
        );
    };

    onDelete = (library: LibraryDTO): Observable<boolean> => {
        if (!library.id) return of(false);
        this.deletedLibraryIds.add(library.id);
        const viewingDeleted = this.router.url.startsWith(`/dashboard/${library.id}/`);
        return this.librariesService.delete(library.id).pipe(
            map(() => {
                this.toastService.addToast({
                    iconClassList: ['bi', 'bi-hourglass-split'],
                    text: this.translate.instant('app.dashboard.libraries.deleteScheduled', {title: library.title}),
                    duration: 7000,
                    color: 'success'
                });
                if (viewingDeleted) this.router.navigate(['/dashboard/libraries']);
                return true;
            }),
            catchError(() => of(false))
        );
    };
}
