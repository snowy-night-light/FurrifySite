import {Component, computed, inject, input, OnDestroy, OnInit, signal} from '@angular/core';
import {FormField, form, required, disabled} from '@angular/forms/signals';
import {InputFieldComponent} from '../../../../ui/input-field/input-field.component';
import {SelectComponent, SelectOption} from '../../../../ui/select/select.component';
import {CheckboxComponent} from '../../../../ui/checkbox/checkbox.component';
import {ModalComponent} from '../../../../ui/core/interface/modal-component.interface';
import {ImportWorkerPluginDTO} from '../../../../openapi/generated/worker';
import {RefreshButtonComponent} from '../../../../ui/refresh-button/refresh-button.component';
import {LabelComponent} from '../../../../ui/label/label.component';
import {WorkerTasksService} from '../../../worker-tasks/worker-tasks.service';
import {TranslatePipe} from '@ngx-translate/core';
import {DashboardBooksService} from '../dashboard-books.service';

export interface ImportFormModel {
    files: string;
    provider: string;
    startAt: string;
    downloadExternalMedia: boolean;
    retryAllMissingMedia: boolean;
}

export interface ImportSubmission {
    files: File[];
    provider: string;
    startAt: string;
    downloadExternalMedia: boolean;
    retryAllMissingMedia: boolean;
}

@Component({
    selector: 'app-dashboard-books-import',
    standalone: true,
    imports: [
        InputFieldComponent,
        SelectComponent,
        CheckboxComponent,
        RefreshButtonComponent,
        LabelComponent,
        FormField,
        TranslatePipe
    ],
    templateUrl: './dashboard-books-import.component.html'
})
export class DashboardBooksImportComponent implements ModalComponent<ImportSubmission>, OnInit, OnDestroy {
    private readonly workerTasksService = inject(WorkerTasksService);
    protected readonly booksService = inject(DashboardBooksService);

    data = input<{data: ImportSubmission}>({
        data: {
            files: [],
            provider: '',
            startAt: '',
            downloadExternalMedia: true,
            retryAllMissingMedia: false
        }
    });

    importModel = signal<ImportFormModel>({
        files: '',
        provider: '',
        startAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16),
        downloadExternalMedia: true,
        retryAllMissingMedia: false
    });

    protected readonly selectedFiles = signal<File[]>([]);
    readonly uploadProgress = this.booksService.uploadProgress;
    readonly isUploading = computed(() => this.uploadProgress() !== null);
    readonly totalSelectedFilesSize = computed(() =>
        this.selectedFiles().reduce((sum, file) => sum + file.size, 0)
    );

    arePluginsFetching = computed(() => this.workerTasksService.installedPluginsEndpointDataSet.getIsFetchingSignal()());

    plugins = signal<ImportWorkerPluginDTO[]>([]);

    pluginOptions = computed<SelectOption[]>(() =>
        this.plugins().map(plugin => ({
            label: plugin.name ?? plugin.provider ?? '',
            value: plugin.provider ?? ''
        }))
    );

    selectedStrategyAllowedExtensions = computed<string | undefined>(() => {
        const importModel = this.importModel();

        if (!importModel.provider) return undefined;

        const selectedProvider = importModel.provider;
        const plugin = this.plugins().find(p => p.provider === selectedProvider);
        if (!plugin?.allowedExtensions?.length) return '';
        return plugin.allowedExtensions.map(ext => ext.startsWith('.') ? ext : '.' + ext).join(',');
    });

    importForm = form(this.importModel, (schemaPath) => {
        required(schemaPath.files, {message: 'Please select at least one file.'});
        required(schemaPath.provider, {message: 'Please select an import plugin.'});
        required(schemaPath.startAt, {message: 'Please set a start date.'});

        disabled(schemaPath.provider, {when: () => this.arePluginsFetching() || this.isUploading()});
        disabled(schemaPath.files, {when: () => !this.selectedStrategyAllowedExtensions() || this.isUploading()});
        disabled(schemaPath.startAt, {when: () => this.isUploading()});
        disabled(schemaPath.downloadExternalMedia, {when: () => this.isUploading()});
        disabled(schemaPath.retryAllMissingMedia, {when: () => this.isUploading()});
    });

    ngOnInit(): void {
        this.refreshPlugins();
    }

    ngOnDestroy(): void {
        this.booksService.uploadProgress.set(null);
    }

    refreshPlugins(): void {
        this.workerTasksService.getInstalledPlugins().subscribe({
            next: (plugins) => {
                this.plugins.set(plugins || []);
                if (plugins?.length && !this.importModel().provider) {
                    this.importModel.update(m => ({...m, provider: plugins[0].provider ?? ''}));
                }
            }
        });
    }

    get isValid(): boolean {
        return this.importForm().valid() && this.selectedFiles().length > 0 && !this.isUploading();
    }

    onFilesChanged(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.selectedFiles.set(Array.from(input.files ?? []));
    }

    formatFileSize(bytes?: number): string {
        if (!bytes || bytes <= 0) return '0 B';
        const units = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
    }

    onSaveReturnValue(): ImportSubmission {
        const {provider, startAt, downloadExternalMedia, retryAllMissingMedia} = this.importModel();

        return {
            files: this.selectedFiles(),
            provider,
            startAt,
            downloadExternalMedia,
            retryAllMissingMedia
        };
    }
}
