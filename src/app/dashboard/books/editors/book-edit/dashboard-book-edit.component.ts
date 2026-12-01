import {Component, computed, inject, input, OnDestroy, OnInit, signal} from '@angular/core';
import {AsyncPipe} from '@angular/common';
import {form, FormField, maxLength, pattern, required} from '@angular/forms/signals';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {forkJoin, of} from 'rxjs';
import {ModalComponent} from '../../../../../ui/core/interface/modal-component.interface';
import {InputFieldComponent} from '../../../../../ui/input-field/input-field.component';
import {LabelComponent} from '../../../../../ui/label/label.component';
import {SelectComponent, SelectOption} from '../../../../../ui/select/select.component';
import {HtmlEditorComponent} from '../../../../../ui/html-editor/html-editor.component';
import {DynamicMultiSelectDropdownComponent} from '../../../../../ui/dynamic-multi-select-dropdown/dynamic-multi-select-dropdown.component';
import {DynamicDropdownItem} from '../../../../../ui/dynamic-dropdown/dynamic-dropdown.component';
import {CrudDataSet} from '../../../../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../../../../store/common/crud/crud-data-source';
import {EntitySpecification, SpecConnector, SpecOperator} from '../../../../../store/common/specification';
import {
    ArtistDTO,
    ArtistV1RestControllerService,
    BookDTO,
    BookRating,
    BookStatus,
    BookV1RestControllerService,
    TagDTO,
    TagV1RestControllerService
} from '../../../../../openapi/generated/storage';
import {DashboardBooksService} from '../../dashboard-books.service';
import {numberToInput, toDateTimeLocal, WHOLE_NUMBER_PATTERN} from '../editor-form.util';
import {primaryNickname} from '../../../artists/artist.util';

export interface BookFormModel {
    title: string;
    externalId: string;
    shortDescriptionHtml: string;
    descriptionHtml: string;
    status: string;
    rating: string;
    publishDate: string;
    views: string;
    likes: string;
    dislikes: string;
    tagIds: string[];
    artistIds: string[];
    prequelIds: string[];
    sequelIds: string[];
}

export interface BookEditorData {
    book: BookDTO;
    libraryId: string;
    values?: BookFormModel;
    coverFile?: File | null;
}

const MAX_COVER_BYTES = 20 * 1024 * 1024;

@Component({
    selector: 'app-dashboard-book-edit',
    imports: [
        AsyncPipe,
        FormField,
        TranslatePipe,
        InputFieldComponent,
        LabelComponent,
        SelectComponent,
        HtmlEditorComponent,
        DynamicMultiSelectDropdownComponent
    ],
    templateUrl: './dashboard-book-edit.component.html'
})
export class DashboardBookEditComponent implements ModalComponent<BookEditorData>, OnInit, OnDestroy {
    private readonly translate = inject(TranslateService);
    protected readonly booksService = inject(DashboardBooksService);

    data = input<{ data: BookEditorData }>({data: {book: {}, libraryId: ''}});

    isEdit = computed(() => !!this.data().data.book.id);

    bookModel = signal<BookFormModel>({
        title: '',
        externalId: '',
        shortDescriptionHtml: '',
        descriptionHtml: '',
        status: BookStatus.IN_PROGRESS,
        rating: BookRating.UNRATED,
        publishDate: toDateTimeLocal(new Date()),
        views: '0',
        likes: '',
        dislikes: '',
        tagIds: [],
        artistIds: [],
        prequelIds: [],
        sequelIds: []
    });

    bookForm = form(this.bookModel, (path) => {
        required(path.title, {message: this.translate.instant('app.dashboard.books.editor.errors.titleRequired')});
        maxLength(path.title, 1024, {message: this.translate.instant('app.dashboard.books.editor.errors.titleTooLong')});
        required(path.status, {message: this.translate.instant('app.dashboard.books.editor.errors.statusRequired')});
        required(path.rating, {message: this.translate.instant('app.dashboard.books.editor.errors.ratingRequired')});
        pattern(path.views, WHOLE_NUMBER_PATTERN, {message: this.translate.instant('app.dashboard.books.editor.errors.wholeNumber')});
        pattern(path.likes, WHOLE_NUMBER_PATTERN, {message: this.translate.instant('app.dashboard.books.editor.errors.wholeNumber')});
        pattern(path.dislikes, WHOLE_NUMBER_PATTERN, {message: this.translate.instant('app.dashboard.books.editor.errors.wholeNumber')});
    });

    statusOptions: SelectOption[] = [
        {label: this.translate.instant('app.dashboard.books.details.inProgress'), value: BookStatus.IN_PROGRESS},
        {label: this.translate.instant('app.dashboard.books.details.completed'), value: BookStatus.COMPLETED},
        {label: this.translate.instant('app.dashboard.books.details.onHold'), value: BookStatus.ON_HOLD},
        {label: this.translate.instant('app.dashboard.books.details.cancelled'), value: BookStatus.CANCELED}
    ];

    ratingOptions: SelectOption[] = [
        {label: this.translate.instant('app.dashboard.books.editor.unrated'), value: BookRating.UNRATED},
        {label: this.translate.instant('app.dashboard.books.details.safe'), value: BookRating.SAFE},
        {label: this.translate.instant('app.dashboard.books.details.teen'), value: BookRating.TEEN},
        {label: this.translate.instant('app.dashboard.books.details.mature'), value: BookRating.MATURE},
        {label: this.translate.instant('app.dashboard.books.details.explicit'), value: BookRating.EXPLICIT}
    ];

    readonly tagsDataSet = new CrudDataSet(new CrudDataSource(inject(TagV1RestControllerService)));
    readonly artistsDataSet = new CrudDataSet(new CrudDataSource(inject(ArtistV1RestControllerService)));
    readonly prequelsDataSet = new CrudDataSet(new CrudDataSource(inject(BookV1RestControllerService)));
    readonly sequelsDataSet = new CrudDataSet(new CrudDataSource(inject(BookV1RestControllerService)));

    libraryOrGlobalSpec = computed<EntitySpecification>(() => ({
        connector: SpecConnector.OR,
        conditions: [
            {field: 'library.id', operator: SpecOperator.EQUALS, value: this.data().data.libraryId},
            {field: 'library', operator: SpecOperator.EQUALS, value: null}
        ]
    }));

    relatedBooksSpec = computed<EntitySpecification>(() => {
        const self = this.data().data.book.id;
        const library: EntitySpecification = {field: 'library.id', operator: SpecOperator.EQUALS, value: this.data().data.libraryId};
        return self
            ? {connector: SpecConnector.AND, conditions: [library, {field: 'id', operator: SpecOperator.NOT_EQUALS, value: self}]}
            : library;
    });

    initialTags = signal<DynamicDropdownItem<string>[]>([]);
    initialArtists = signal<DynamicDropdownItem<string>[]>([]);
    initialPrequels = signal<DynamicDropdownItem<string>[]>([]);
    initialSequels = signal<DynamicDropdownItem<string>[]>([]);

    coverFile = signal<File | null>(null);
    coverError = signal<string | null>(null);
    coverPreviewUrl = signal<string | null>(null);
    existingCoverUri$ = computed(() => {
        const refId = this.data().data.book.cover?.fileReferenceId;
        return refId ? this.booksService.getCoverUri(refId) : of(null);
    });

    ngOnInit() {
        const book = this.data().data.book;
        if (!book.id) {
            return;
        }

        this.bookModel.set({
            title: book.title ?? '',
            externalId: book.externalId ?? '',
            shortDescriptionHtml: book.shortDescriptionHtml ?? '',
            descriptionHtml: book.descriptionHtml ?? '',
            status: book.status ?? BookStatus.IN_PROGRESS,
            rating: book.rating ?? BookRating.UNRATED,
            publishDate: toDateTimeLocal(book.publishDate),
            views: numberToInput(book.views ?? 0),
            likes: numberToInput(book.likes),
            dislikes: numberToInput(book.dislikes),
            tagIds: (book.tags ?? []).map(t => t.id!).filter(Boolean),
            artistIds: (book.artists ?? []).map(a => a.id!).filter(Boolean),
            prequelIds: [...(book.prequels ?? [])],
            sequelIds: [...(book.sequels ?? [])]
        });

        this.initialTags.set((book.tags ?? []).filter(t => t.id).map(this.mapTag));
        this.initialArtists.set((book.artists ?? []).filter(a => a.id).map(this.mapArtist));
        this.loadRelatedDisplayItems(book.prequels ?? [], this.initialPrequels);
        this.loadRelatedDisplayItems(book.sequels ?? [], this.initialSequels);
    }

    ngOnDestroy() {
        this.revokePreview();
    }

    private loadRelatedDisplayItems(ids: string[], target: typeof this.initialPrequels) {
        if (ids.length === 0) return;
        target.set(ids.map(id => ({text: id, value: id, iconClasses: ['bi', 'bi-book']})));
        forkJoin(ids.map(id => this.booksService.getBookQuietly(id))).subscribe(books => {
            target.set(ids.map((id, i) => ({text: books[i]?.title || id, value: id, iconClasses: ['bi', 'bi-book']})));
        });
    }

    protected mapTag = (tag: TagDTO): DynamicDropdownItem<string> => ({
        text: tag.name ?? 'Tag ' + tag.id,
        value: tag.id!,
        colorHex: tag.category?.hexColor
    });

    protected mapArtist = (artist: ArtistDTO): DynamicDropdownItem<string> => ({
        text: primaryNickname(artist) ?? 'Artist ' + (artist.id ?? ''),
        value: artist.id!,
        iconClasses: ['bi', 'bi-person-fill']
    });

    protected mapBook = (book: BookDTO): DynamicDropdownItem<string> => ({
        text: book.title ?? 'Book ' + book.id,
        value: book.id!,
        iconClasses: ['bi', 'bi-book']
    });

    onCoverSelected(event: Event) {
        const file = (event.target as HTMLInputElement).files?.[0] ?? null;
        this.coverError.set(null);

        if (file && !file.type.startsWith('image/')) {
            this.coverError.set(this.translate.instant('app.dashboard.books.editor.errors.coverNotImage'));
            this.setCover(null);
            return;
        }
        if (file && file.size > MAX_COVER_BYTES) {
            this.coverError.set(this.translate.instant('app.dashboard.books.editor.errors.coverTooLarge'));
            this.setCover(null);
            return;
        }
        this.setCover(file);
    }

    clearNewCover() {
        this.setCover(null);
    }

    private setCover(file: File | null) {
        this.revokePreview();
        this.coverFile.set(file);
        this.coverPreviewUrl.set(file ? URL.createObjectURL(file) : null);
    }

    private revokePreview() {
        const url = this.coverPreviewUrl();
        if (url) URL.revokeObjectURL(url);
    }

    get isValid(): boolean {
        return this.bookForm().valid() && !this.coverError();
    }

    onSaveReturnValue(): BookEditorData {
        return {
            ...this.data().data,
            values: this.bookModel(),
            coverFile: this.coverFile()
        };
    }
}
