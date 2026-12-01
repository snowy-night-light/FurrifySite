import {Component, computed, inject, input, OnInit, signal} from '@angular/core';
import {form, FormField, maxLength, pattern, required, validate} from '@angular/forms/signals';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {ModalComponent} from '../../../../../ui/core/interface/modal-component.interface';
import {InputFieldComponent} from '../../../../../ui/input-field/input-field.component';
import {LabelComponent} from '../../../../../ui/label/label.component';
import {BookChapterDTO} from '../../../../../openapi/generated/storage';
import {numberToInput, parseWholeNumber, toDateTimeLocal, WHOLE_NUMBER_PATTERN} from '../editor-form.util';

export interface ChapterFormModel {
    title: string;
    chapterNumber: string;
    publishDate: string;
    views: string;
    externalId: string;
}

export interface ChapterEditorData {
    chapter: BookChapterDTO;
    bookId: string;
    suggestedChapterNumber?: number;
    values?: ChapterFormModel;
}

@Component({
    selector: 'app-dashboard-chapter-edit',
    imports: [FormField, TranslatePipe, InputFieldComponent, LabelComponent],
    templateUrl: './dashboard-chapter-edit.component.html'
})
export class DashboardChapterEditComponent implements ModalComponent<ChapterEditorData>, OnInit {
    private readonly translate = inject(TranslateService);

    data = input<{ data: ChapterEditorData }>({data: {chapter: {}, bookId: ''}});

    isEdit = computed(() => !!this.data().data.chapter.id);

    chapterModel = signal<ChapterFormModel>({
        title: '',
        chapterNumber: '1',
        publishDate: toDateTimeLocal(new Date()),
        views: '0',
        externalId: ''
    });

    chapterForm = form(this.chapterModel, (path) => {
        required(path.title, {message: this.translate.instant('app.dashboard.books.editor.errors.titleRequired')});
        maxLength(path.title, 1024, {message: this.translate.instant('app.dashboard.books.editor.errors.titleTooLong')});
        required(path.chapterNumber, {message: this.translate.instant('app.dashboard.books.editor.errors.chapterNumberRequired')});
        validate(path.chapterNumber, (ctx) => {
            const value = parseWholeNumber(ctx.value());
            return value !== null && value < 1
                ? {kind: 'min', message: this.translate.instant('app.dashboard.books.editor.errors.chapterNumberPositive')} as any
                : null;
        });
        pattern(path.chapterNumber, WHOLE_NUMBER_PATTERN, {message: this.translate.instant('app.dashboard.books.editor.errors.wholeNumber')});
        pattern(path.views, WHOLE_NUMBER_PATTERN, {message: this.translate.instant('app.dashboard.books.editor.errors.wholeNumber')});
    });

    ngOnInit() {
        const {chapter, suggestedChapterNumber} = this.data().data;
        if (chapter.id) {
            this.chapterModel.set({
                title: chapter.title ?? '',
                chapterNumber: numberToInput(chapter.chapterNumber ?? 1),
                publishDate: toDateTimeLocal(chapter.publishDate),
                views: numberToInput(chapter.views ?? 0),
                externalId: chapter.externalId ?? ''
            });
        } else if (suggestedChapterNumber) {
            this.chapterModel.update(m => ({...m, chapterNumber: String(suggestedChapterNumber)}));
        }
    }

    get isValid(): boolean {
        return this.chapterForm().valid();
    }

    onSaveReturnValue(): ChapterEditorData {
        return {...this.data().data, values: this.chapterModel()};
    }
}
