import {Observable, Subject} from 'rxjs';
import {BaseDataSource} from './base-data-source';

class TestSource extends BaseDataSource {
    concurrent<T>(source: Observable<T>) { return source.pipe(this.track()); }
    exclusive<T>(source: Observable<T>) { return source.pipe(this.trackExclusive()); }
}

describe('BaseDataSource', () => {
    it('counts overlapping concurrent requests (e.g. writes)', () => {
        const ds = new TestSource();
        const a = new Subject<number>(), b = new Subject<number>();
        ds.concurrent(a).subscribe();
        ds.concurrent(b).subscribe();
        expect(ds.getIsFetchingSignal()()).toBe(true);
        a.complete();
        expect(ds.getIsFetchingSignal()()).toBe(true);
        b.complete();
        expect(ds.getIsFetchingSignal()()).toBe(false);
    });

    it('lets only the latest exclusive read through and cancels the previous one', () => {
        const ds = new TestSource();
        const first = new Subject<string>(), second = new Subject<string>();
        const got: string[] = [];
        let firstCompleted = false, firstAborted = false;

        ds.exclusive(new Observable<string>(sub => {
            const s = first.subscribe(sub);
            return () => { firstAborted = true; s.unsubscribe(); };
        })).subscribe({next: v => got.push(v), complete: () => firstCompleted = true});
        ds.exclusive(second).subscribe(v => got.push(v));

        expect(firstAborted).toBe(true);
        expect(firstCompleted).toBe(true);
        first.next('stale');
        expect(got).toEqual([]);
        expect(ds.getIsFetchingSignal()()).toBe(true);

        second.next('fresh');
        second.complete();
        expect(got).toEqual(['fresh']);
        expect(ds.getIsFetchingSignal()()).toBe(false);
    });

    it('keeps loading true while a write runs even after the exclusive read ends', () => {
        const ds = new TestSource();
        const write = new Subject<void>(), read = new Subject<void>();
        ds.concurrent(write).subscribe();
        ds.exclusive(read).subscribe();
        read.complete();
        expect(ds.getIsFetchingSignal()()).toBe(true);
        write.complete();
        expect(ds.getIsFetchingSignal()()).toBe(false);
    });
});
