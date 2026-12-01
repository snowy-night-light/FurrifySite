import {inject, Injectable} from '@angular/core';
import {CrudDataSet} from '../../../store/common/crud/crud-data-set';
import {CrudDataSource} from '../../../store/common/crud/crud-data-source';
import {
    ArtistV1RestControllerService,
    MediaV1RestControllerService,
    ArtistDTO, CreateArtistRequest, PatchArtistRequest
} from '../../../openapi/generated/storage';
import {AttachmentFileDTO} from '../../../openapi/generated/attachment';
import {AttachmentService} from '../../../shared/service/attachment.service';
import {SpecConnector, SpecOperator} from '../../../store/common/specification';
import {Observable, from, firstValueFrom, of} from 'rxjs';
import {map, catchError, shareReplay} from 'rxjs/operators';

@Injectable({
    providedIn: 'root',
})
export class DashboardArtistsService {
    private readonly artistV1RestControllerService = inject(ArtistV1RestControllerService);
    private readonly mediaService = inject(MediaV1RestControllerService);

    readonly artistsDataSet = new CrudDataSet(new CrudDataSource(this.artistV1RestControllerService));

    private readonly attachmentService = inject(AttachmentService);
    readonly attachmentDataSet = this.attachmentService.createDataSet();
    readonly mediaDataSet = new CrudDataSet(new CrudDataSource(this.mediaService));

    // Cache File instances to their created media IDs to skip re-uploading if creation fails later
    private readonly avatarCache = new Map<File, string>();
    private readonly thumbnailCache = new Map<string, Observable<string | undefined>>();

    getAttachmentThumbnailUri(fileReferenceId: string): Observable<string | undefined> {
        if (!this.thumbnailCache.has(fileReferenceId)) {
            const obs = this.attachmentDataSet.getById(fileReferenceId).pipe(
                map((att: AttachmentFileDTO) => att.thumbnailUri),
                catchError(() => of(undefined)),
                shareReplay(1)
            );
            this.thumbnailCache.set(fileReferenceId, obs);
        }
        return this.thumbnailCache.get(fileReferenceId)!;
    }

    fetchArtists(query: string, libraryId: string) {
        this.artistsDataSet.setSpecification({
            connector: SpecConnector.AND,
            conditions: [
                {
                    connector: SpecConnector.OR,
                    conditions: [
                        {
                            field: 'library.id',
                            operator: SpecOperator.EQUALS,
                            value: libraryId
                        },
                        {
                            field: 'library',
                            operator: SpecOperator.EQUALS,
                            value: null
                        }
                    ]
                },
                {
                    field: 'nicknames.nickname',
                    operator: SpecOperator.LIKE_IGNORE_CASE,
                    value: `%${query}%`
                }
            ]
        });
        this.artistsDataSet.fetch().subscribe();
    }

    private async processAvatar(dto: ArtistDTO & { _avatarFile?: File }): Promise<string | undefined> {
        if (!dto._avatarFile) return dto.avatar?.id;

        const file = dto._avatarFile as File;
        if (this.avatarCache.has(file)) {
            return this.avatarCache.get(file);
        }

        try {
            const attachmentId = await firstValueFrom(this.attachmentService.uploadOnce(this.attachmentDataSet, file));

            const media = await firstValueFrom(this.mediaDataSet.create({
                priority: 0,
                fileReferenceId: attachmentId
            }));

            this.avatarCache.set(file, media.id!);
            return media.id;
        } catch (e) {
            console.error("Failed to process avatar", e);
            throw e;
        }
    }

    createArtist(dto: ArtistDTO): Observable<ArtistDTO> {
        return from(this.processAvatar(dto).then(avatarId => {
            const request: CreateArtistRequest = {
                nicknames: dto.nicknames || [],
                followersCount: dto.followersCount ?? 0,
                avatar: avatarId ? { id: avatarId } : undefined,
                library: {
                    id: dto.library?.id
                }
            };
            return firstValueFrom(this.artistsDataSet.create(request));
        }));
    }

    updateArtist(dto: ArtistDTO): Observable<ArtistDTO> {
        return from(this.processAvatar(dto).then(avatarId => {
            const request: PatchArtistRequest = {
                nicknames: dto.nicknames,
                followersCount: dto.followersCount,
                avatar: avatarId ? { id: avatarId } : undefined,
            };

            if (dto.id) {
                return firstValueFrom(this.artistsDataSet.updateById(dto.id, request));
            } else {
                throw Error('Cannot update artist without id');
            }
        }));
    }

    deleteArtist(id: string): Observable<void> {
        return this.artistsDataSet.deleteById(id);
    }
}

