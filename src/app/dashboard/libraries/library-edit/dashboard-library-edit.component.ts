import {Component, inject, input, OnInit, signal} from '@angular/core';
import {form, FormField, maxLength, required} from '@angular/forms/signals';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {ModalComponent} from '../../../../ui/core/interface/modal-component.interface';
import {InputFieldComponent} from '../../../../ui/input-field/input-field.component';
import {LabelComponent} from '../../../../ui/label/label.component';
import {CheckboxComponent} from '../../../../ui/checkbox/checkbox.component';
import {LibraryDTO} from '../../../../openapi/generated/storage';

interface LibraryFormModel {
    title: string;
    likesEnabled: boolean;
    dislikesEnabled: boolean;
}

@Component({
    selector: 'app-dashboard-library-edit',
    imports: [FormField, TranslatePipe, InputFieldComponent, LabelComponent, CheckboxComponent],
    template: `
        <form class="flex flex-col gap-5 pt-2 pb-4">
            <ui-label [text]="'app.dashboard.libraries.name' | translate" type="float">
                <ui-input-field [type]="'text'" [formField]="libraryForm.title" [placeholder]="'app.dashboard.libraries.name' | translate"></ui-input-field>
            </ui-label>
            <div class="flex flex-col gap-3">
                <ui-checkbox [formField]="libraryForm.likesEnabled" color="primary" [label]="'app.dashboard.libraries.likesEnabled' | translate"></ui-checkbox>
                <ui-checkbox [formField]="libraryForm.dislikesEnabled" color="primary" [label]="'app.dashboard.libraries.dislikesEnabled' | translate"></ui-checkbox>
            </div>
        </form>
    `
})
export class DashboardLibraryEditComponent implements ModalComponent<LibraryDTO>, OnInit {
    private readonly translate = inject(TranslateService);

    data = input<{ data: LibraryDTO }>({data: {}});

    libraryModel = signal<LibraryFormModel>({title: '', likesEnabled: true, dislikesEnabled: false});

    libraryForm = form(this.libraryModel, (path) => {
        required(path.title, {message: this.translate.instant('app.dashboard.libraries.errors.nameRequired')});
        maxLength(path.title, 256, {message: this.translate.instant('app.dashboard.libraries.errors.nameTooLong')});
    });

    ngOnInit() {
        const library = this.data().data;
        if (library.id) {
            this.libraryModel.set({
                title: library.title ?? '',
                likesEnabled: !!library.likesEnabled,
                dislikesEnabled: !!library.dislikesEnabled
            });
        }
    }

    get isValid(): boolean {
        return this.libraryForm().valid() && this.libraryModel().title.trim().length > 0;
    }

    onSaveReturnValue(): LibraryDTO {
        return {...this.data().data, ...this.libraryModel()};
    }
}
