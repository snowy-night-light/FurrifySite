import {BaseEntity} from '../../../openapi/base/base-entity.interface';
import {Page} from '../../../openapi/base/page.interface';
import {Signal, signal} from '@angular/core';
import {HttpHeaders} from '@angular/common/http';
import {PagedRestService} from '../../../openapi/base/paged-rest-service.interface';
import {CreateRequest} from '../../../openapi/base/create-request.interface';
import {PatchRequest} from '../../../openapi/base/patch-request.interface';
import {Observable, tap} from 'rxjs';
import {defaultIfEmpty, switchMap, map} from 'rxjs/operators';
import { Pageable } from "../../../openapi/base/pageable.interface";
import {buildSpecString, encodeSpecString, EntitySpecification, SPEC_HEADER} from '../specification';
import {BaseDataSource} from '../base-data-source';

export class CrudDataSource<DTO extends BaseEntity, CREATE_REQ extends CreateRequest, PATCH_REQ extends PatchRequest> extends BaseDataSource {
    private page = signal<Page<DTO> | undefined>(undefined);
    private pageable = signal<Pageable>({
        page: 0,
        size: 50
    });
    private specification = signal<EntitySpecification | undefined>(undefined);

    constructor(private service: PagedRestService<DTO, CREATE_REQ, PATCH_REQ>) {
        super();
    }

    getById(id: string): Observable<DTO> {
        return this.service.getById(id).pipe(this.track());
    }

    deleteById(id: string): Observable<void> {
        return this.service.delete(id).pipe(this.track(), this.fetchAfter());
    }

    updateById(id: string, request: PATCH_REQ): Observable<DTO> {
        return this.service.patch(id, request).pipe(this.track(), this.fetchAfter());
    }

    create(request: CREATE_REQ): Observable<DTO> {
        return this.service.save(request).pipe(this.track(), this.fetchAfter());
    }

    fetch(): Observable<Page<DTO>> {
        let specString = '';

        const specification = this.specification();
        if (specification) {
            specString = buildSpecString(specification) ?? '';
        }

        let headers = new HttpHeaders();
        if (specString) {
            headers = headers.set(SPEC_HEADER, encodeSpecString(specString));
        }

        const pageable = this.pageable();

        return this.service.getAllPaged(pageable, 'body', {headers}).pipe(this.trackExclusive(), map(response => {
            const rawResponse = response as any;
            if (rawResponse && !rawResponse.page && (typeof rawResponse.totalElements === 'number' || typeof rawResponse.totalPages === 'number')) {
                // Normalize standard Spring Data Page root properties into HATEOAS PagedModel format
                rawResponse.page = {
                    size: rawResponse.size,
                    number: rawResponse.number,
                    totalElements: rawResponse.totalElements,
                    totalPages: rawResponse.totalPages
                };
            }
            return rawResponse as Page<DTO>;
        }), tap(response => {
            this.page.set(response);
        }));
    }

    getSpecificationSignal() {
        return this.specification.asReadonly();
    }

    setSpecification(spec: EntitySpecification | undefined): void {
        this.specification.set(spec);
    }

    setPageable(pageable: Pageable) {
        this.pageable.set(pageable);
    }

    getPageableSignal(): Signal<Pageable> {
        return this.pageable.asReadonly();
    }

    protected fetchAfter<O>(): (source: Observable<O>) => Observable<O> {
        return (source: Observable<O>) => source.pipe(
            // The follow-up list read may be superseded by a newer one (completing empty); the write itself
            // still succeeded, so always emit its result.
            switchMap((value) => this.fetch().pipe(
                map(() => value),
                defaultIfEmpty(value)
            ))
        );
    }

    getPageSignal(): Signal<Page<DTO> | undefined> {
        return this.page.asReadonly();
    }
}
