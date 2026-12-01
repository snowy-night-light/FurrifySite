import {inject, Injectable} from '@angular/core';
import {Observable, of} from 'rxjs';
import {map, tap} from 'rxjs/operators';
import {CrudDataSet} from '../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../store/common/crud/crud-data-source';
import {PagedRestService} from '../../openapi/base/paged-rest-service.interface';
import {AttachmentFileDTO, AttachmentFileV1RestControllerService} from '../../openapi/generated/attachment';

/** Attachment create/patch body: multipart form with `fileName` and `file` fields. */
export type AttachmentUploadForm = FormData;

export type AttachmentDataSet = CrudDataSet<AttachmentFileDTO, AttachmentUploadForm, AttachmentUploadForm>;

/**
 * Builds attachment data sets. The attachment controller uploads through `saveWithUpload` / `patchWithUpload`
 * instead of plain `save` / `patch`, so it is adapted to the CRUD service shape here once.
 */
@Injectable({
    providedIn: 'root'
})
export class AttachmentService {
    private readonly attachmentController = inject(AttachmentFileV1RestControllerService);

    private readonly restService = {
        getAllPaged: (pageable, observe, options) =>
            this.attachmentController.getAllPaged(pageable, observe as any, options as any) as Observable<any>,
        save: (requestBody) =>
            this.attachmentController.saveWithUpload(fileNameOf(requestBody)!, fileOf(requestBody)!) as Observable<any>,
        getById: (id) =>
            this.attachmentController.getById(id) as Observable<any>,
        patch: (id, requestBody) =>
            this.attachmentController.patchWithUpload(id, fileNameOf(requestBody), fileOf(requestBody)) as Observable<any>,
        delete: (id) =>
            this.attachmentController.delete(id) as Observable<any>,
    } as PagedRestService<AttachmentFileDTO, AttachmentUploadForm, AttachmentUploadForm>;

    /**
     * Attachment ids of files already uploaded this session, so a retry after a later step fails
     * (e.g. media or artist creation) reuses the attachment instead of uploading the file again.
     */
    private readonly uploadedAttachmentIds = new Map<File, string>();

    /** Returns a new data set with its own page and loading state; each place that needs one should create its own. */
    createDataSet(): AttachmentDataSet {
        return new CrudDataSet(new CrudDataSource(this.restService));
    }

    /** Uploads the file through the given data set unless it was already uploaded; emits the attachment id. */
    uploadOnce(dataSet: AttachmentDataSet, file: File): Observable<string> {
        const cachedId = this.uploadedAttachmentIds.get(file);
        if (cachedId) {
            return of(cachedId);
        }

        const form: AttachmentUploadForm = new FormData();
        form.append('fileName', file.name);
        form.append('file', file);

        return dataSet.create(form).pipe(
            map(attachment => attachment.id ?? ''),
            tap(id => {
                if (id) {
                    this.uploadedAttachmentIds.set(file, id);
                }
            })
        );
    }
}

const fileNameOf = (form: AttachmentUploadForm) => form.get('fileName') as string | undefined ?? undefined;
const fileOf = (form: AttachmentUploadForm) => form.get('file') as Blob | undefined ?? undefined;
