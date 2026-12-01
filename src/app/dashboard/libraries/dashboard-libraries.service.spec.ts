import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideTranslateService} from '@ngx-translate/core';
import {LibraryContent, LibraryDTO, provideStorageClient} from '../../../openapi/generated/storage';
import {DashboardLibrariesService} from './dashboard-libraries.service';

describe('DashboardLibrariesService removals', () => {
    let service: DashboardLibrariesService;
    let http: HttpTestingController;

    const page = (libs: LibraryDTO[]) =>
        ({content: libs.map(l => ({...l, title: l.id})), page: {number: 0, size: 100, totalElements: libs.length, totalPages: 1}});
    const flushList = (libs: LibraryDTO[]) => {
        http.match(r => r.method === 'GET').forEach(req => req.flush(page(libs)));
        TestBed.tick();
    };

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(), provideTranslateService(), provideStorageClient({basePath: '/api'})]
        });
        service = TestBed.inject(DashboardLibrariesService);
        http = TestBed.inject(HttpTestingController);
    });

    it('uses the backend flag', () => {
        service.refresh();
        flushList([{id: 'l1', scheduledForRemoval: true}, {id: 'l2'}]);
        expect(service.isRemoving('l1')).toBe(true);
        expect(service.isRemoving('l2')).toBe(false);

        service.refresh();
        flushList([{id: 'l2'}]);
        expect(service.isRemoving('l1')).toBe(false);
    });

    it('blocks right away on delete and hands over to the flag once accepted', () => {
        service.delete('l1').subscribe();
        expect(service.isRemoving('l1')).toBe(true);

        http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('/v1/libraries/l1')).flush(null, {status: 202, statusText: 'Accepted'});
        flushList([{id: 'l1'}]);
        flushList([{id: 'l1', scheduledForRemoval: true}]);
        expect(service.isRemoving('l1')).toBe(true);

        service.refresh();
        flushList([{id: 'l1'}]);
        expect(service.isRemoving('l1')).toBe(false);
    });

    it('unblocks when the request fails', () => {
        service.clear('l1', [LibraryContent.TAGS]).subscribe({error: () => {}});
        expect(service.isRemoving('l1')).toBe(true);
        http.expectOne(r => r.method === 'POST' && r.url.includes('/v1/libraries/l1/clear'))
            .flush({message: 'already running'}, {status: 409, statusText: 'Conflict'});
        expect(service.isRemoving('l1')).toBe(false);
    });

    it('loads statistics from the statistics endpoint', () => {
        service.loadCounts(['l1', 'l2']);
        expect(service.counts()['l1']).toBeUndefined();

        http.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/libraries/l1/statistics'))
            .flush({libraryId: 'l1', booksCount: 12, chaptersCount: 340, tagsCount: 40});
        http.expectOne(r => r.method === 'GET' && r.url.endsWith('/v1/libraries/l2/statistics'))
            .flush({message: 'boom'}, {status: 500, statusText: 'Error'});

        expect(service.counts()['l1']?.chaptersCount).toBe(340);
        expect(service.counts()['l2']).toBeNull();
    });

    it('treats scheduled and running removals as busy, with their phase and parts', () => {
        service.refresh();
        flushList([
            {id: 'a', scheduledForRemoval: true},
            {id: 'b', removalInProgress: true, contentRemoval: [LibraryContent.BOOKS, LibraryContent.TAGS]},
            {id: 'c'}
        ]);
        expect(service.isRemoving('a')).toBe(true);
        expect(service.isRemoving('b')).toBe(true);
        expect(service.isRemoving('c')).toBe(false);
        expect(service.removalState({id: 'a', scheduledForRemoval: true})).toEqual({phase: 'scheduled', parts: []});
        expect(service.removalState({id: 'b', removalInProgress: true, contentRemoval: [LibraryContent.BOOKS, LibraryContent.TAGS]}))
            .toEqual({phase: 'running', parts: [LibraryContent.BOOKS, LibraryContent.TAGS]});
    });

    it('reports a successful delete to the caller (so its dialog can close)', () => {
        const events: string[] = [];
        service.delete('l1').subscribe({next: () => events.push('next'), complete: () => events.push('complete')});
        http.expectOne(r => r.method === 'DELETE').flush(null, {status: 202, statusText: 'Accepted'});
        flushList([{id: 'l1', scheduledForRemoval: true}]);
        expect(events).toEqual(['next', 'complete']);
        flushList([{id: 'l1', scheduledForRemoval: true}]);
    });

    it('labels a just-sent clear as clearing before the flags arrive', () => {
        service.clear('l1', [LibraryContent.ARTISTS]).subscribe();
        expect(service.removalState({id: 'l1'})).toEqual({phase: 'scheduled', parts: [LibraryContent.ARTISTS]});
        http.expectOne(r => r.method === 'POST').flush(null, {status: 202, statusText: 'Accepted'});
    });
});
