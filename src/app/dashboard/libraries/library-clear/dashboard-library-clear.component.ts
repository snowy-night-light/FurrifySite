import {Component, computed, input, signal} from '@angular/core';
import {TranslatePipe} from '@ngx-translate/core';
import {ModalComponent} from '../../../../ui/core/interface/modal-component.interface';
import {LibraryContent, LibraryDTO} from '../../../../openapi/generated/storage';

export interface LibraryClearData {
    library: LibraryDTO;
    parts?: LibraryContent[];
}

interface PartOption {
    value: LibraryContent;
    icon: string;
    key: string;
}

@Component({
    selector: 'app-dashboard-library-clear',
    imports: [TranslatePipe],
    template: `
        <div class="flex flex-col gap-5 pt-1 pb-4">
            <p class="text-sm text-base-content/70">
                {{ 'app.dashboard.libraries.clearIntro' | translate:{ title: data().data.library.title } }}
            </p>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                @for (part of partOptions; track part.value) {
                    <label class="flex items-center gap-3 rounded-xl border-2 px-4 py-3 cursor-pointer transition-colors"
                           [class.border-error]="selected().has(part.value)" [class.bg-error/5]="selected().has(part.value)"
                           [class.border-base-200]="!selected().has(part.value)">
                        <input type="checkbox" class="checkbox checkbox-error checkbox-sm"
                               [checked]="selected().has(part.value)" (change)="toggle(part.value)" />
                        <i [class]="part.icon + ' text-lg opacity-70'"></i>
                        <span class="font-medium">{{ part.key | translate }}</span>
                    </label>
                }
            </div>
            <div class="flex gap-2">
                <button type="button" class="btn btn-xs btn-ghost" (click)="selectAll()">{{ 'app.dashboard.libraries.selectAll' | translate }}</button>
                <button type="button" class="btn btn-xs btn-ghost" (click)="selectNone()">{{ 'app.dashboard.libraries.selectNone' | translate }}</button>
            </div>

            @if (selected().has(LibraryContent.TAGS) || selected().has(LibraryContent.ARTISTS)) {
                <div class="alert alert-warning bg-warning/10 border-none text-sm py-2 text-base-content">
                    <i class="bi bi-exclamation-triangle text-warning"></i>
                    <span>{{ 'app.dashboard.libraries.clearReferencesHint' | translate }}</span>
                </div>
            }

            <label class="flex flex-col gap-1">
                <span class="text-sm">{{ 'app.dashboard.libraries.typeToConfirm' | translate:{ title: data().data.library.title } }}</span>
                <input type="text" class="input input-bordered w-full" autocomplete="off"
                       [value]="confirmText()" (input)="confirmText.set($any($event.target).value)" />
            </label>
        </div>
    `
})
export class DashboardLibraryClearComponent implements ModalComponent<LibraryClearData> {
    protected readonly LibraryContent = LibraryContent;

    data = input<{ data: LibraryClearData }>({data: {library: {}}});

    readonly partOptions: PartOption[] = [
        {value: LibraryContent.BOOKS, icon: 'bi bi-book', key: 'app.dashboard.sidebar.books'},
        {value: LibraryContent.POSTS, icon: 'bi bi-file-earmark-text', key: 'app.dashboard.sidebar.posts'},
        {value: LibraryContent.COLLECTIONS, icon: 'bi bi-collection', key: 'app.dashboard.sidebar.collections'},
        {value: LibraryContent.TAGS, icon: 'bi bi-tags', key: 'app.dashboard.sidebar.tags'},
        {value: LibraryContent.ARTISTS, icon: 'bi bi-palette', key: 'app.dashboard.sidebar.artists'}
    ];

    selected = signal<Set<LibraryContent>>(new Set());
    confirmText = signal('');

    readonly confirmed = computed(() => this.confirmText().trim() === (this.data().data.library.title ?? '').trim());
    readonly isValid = computed(() => this.selected().size > 0 && this.confirmed());

    toggle(part: LibraryContent) {
        this.selected.update(set => {
            const next = new Set(set);
            if (next.has(part)) next.delete(part); else next.add(part);
            return next;
        });
    }

    selectNone() {
        this.selected.set(new Set());
    }

    selectAll() {
        this.selected.set(new Set(this.partOptions.map(p => p.value)));
    }

    onSaveReturnValue(): LibraryClearData {
        return {...this.data().data, parts: this.partOptions.map(p => p.value).filter(v => this.selected().has(v))};
    }
}
