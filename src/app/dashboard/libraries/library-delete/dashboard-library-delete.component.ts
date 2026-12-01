import {Component, computed, input, signal} from '@angular/core';
import {TranslatePipe} from '@ngx-translate/core';
import {ModalComponent} from '../../../../ui/core/interface/modal-component.interface';
import {LibraryDTO} from '../../../../openapi/generated/storage';

@Component({
    selector: 'app-dashboard-library-delete',
    imports: [TranslatePipe],
    template: `
        <div class="flex flex-col gap-5 pt-1 pb-4">
            <div class="alert alert-error bg-error/10 border-none text-sm text-base-content">
                <i class="bi bi-exclamation-octagon text-error"></i>
                <span>{{ 'app.dashboard.libraries.deleteWarning' | translate:{ title: data().data.title } }}</span>
            </div>
            <label class="flex flex-col gap-1">
                <span class="text-sm">{{ 'app.dashboard.libraries.typeToConfirm' | translate:{ title: data().data.title } }}</span>
                <input type="text" class="input input-bordered w-full" autocomplete="off"
                       [value]="confirmText()" (input)="confirmText.set($any($event.target).value)" />
            </label>
        </div>
    `
})
export class DashboardLibraryDeleteComponent implements ModalComponent<LibraryDTO> {
    data = input<{ data: LibraryDTO }>({data: {}});

    confirmText = signal('');
    readonly isValid = computed(() => this.confirmText().trim() === (this.data().data.title ?? '').trim());

    onSaveReturnValue(): LibraryDTO {
        return this.data().data;
    }
}
