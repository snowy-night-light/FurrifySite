import {Component, computed, inject, input, OnInit, signal} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {form, FormField, required, validate} from '@angular/forms/signals';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {ModalComponent} from '../../../../../ui/core/interface/modal-component.interface';
import {InputFieldComponent} from '../../../../../ui/input-field/input-field.component';
import {LabelComponent} from '../../../../../ui/label/label.component';
import {TextareaComponent} from '../../../../../ui/textarea/textarea.component';
import {HtmlEditorComponent} from '../../../../../ui/html-editor/html-editor.component';
import {DashboardBooksService} from '../../dashboard-books.service';
import {toDisplayHtml, toStoredHtml} from '../content-media.util';
import {BookChapterVersionDTO} from '../../../../../openapi/generated/storage';
import {toDateTimeLocal} from '../editor-form.util';

export interface VersionFormModel {
    contentHtml: string;
    authorNotesStart: string;
    authorNotesEnd: string;
    contentStylesheet: string;
    contentUpdatedAt: string;
}

export interface VersionEditorData {
    mode: 'create' | 'edit';
    version: BookChapterVersionDTO;
    chapterId: string;
    values?: VersionFormModel;
}

const countWords = (html: string): number => {
    if (!html.trim()) return 0;
    const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
    return text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
};

@Component({
    selector: 'app-dashboard-version-edit',
    imports: [DecimalPipe, FormField, TranslatePipe, InputFieldComponent, LabelComponent, TextareaComponent, HtmlEditorComponent],
    templateUrl: './dashboard-version-edit.component.html'
})
export class DashboardVersionEditComponent implements ModalComponent<VersionEditorData>, OnInit {
    private readonly translate = inject(TranslateService);

    data = input<{ data: VersionEditorData }>({data: {mode: 'create', version: {}, chapterId: ''}});

    private readonly booksService = inject(DashboardBooksService);

    readonly uploadImage = this.booksService.uploadContentImage;
    readonly toDisplay = (html: string) => toDisplayHtml(html);
    readonly toStored = (html: string) => toStoredHtml(html);

    versionModel = signal<VersionFormModel>({
        contentHtml: '',
        authorNotesStart: '',
        authorNotesEnd: '',
        contentStylesheet: '',
        contentUpdatedAt: toDateTimeLocal(new Date())
    });

    wordCount = computed(() => countWords(this.versionModel().contentHtml));

    versionForm = form(this.versionModel, (path) => {
        required(path.contentHtml, {message: this.translate.instant('app.dashboard.books.editor.errors.contentRequired')});
        validate(path.contentHtml, (ctx) => countWords(ctx.value() ?? '') === 0 && (ctx.value() ?? '').trim() !== ''
            ? {kind: 'empty', message: this.translate.instant('app.dashboard.books.editor.errors.contentRequired')} as any
            : null);
    });

    ngOnInit() {
        const {mode, version} = this.data().data;
        this.versionModel.set({
            contentHtml: version.contentHtml ?? '',
            authorNotesStart: version.authorNotesStart ?? '',
            authorNotesEnd: version.authorNotesEnd ?? '',
            contentStylesheet: version.contentStylesheet ?? '',
            contentUpdatedAt: mode === 'edit' ? toDateTimeLocal(version.contentUpdatedAt) : toDateTimeLocal(new Date())
        });
    }

    get isValid(): boolean {
        return this.versionForm().valid();
    }

    onSaveReturnValue(): VersionEditorData {
        return {...this.data().data, values: this.versionModel()};
    }
}
