import {TestBed} from '@angular/core/testing';
import {provideTranslateService} from '@ngx-translate/core';
import {LibraryContent} from '../../../openapi/generated/storage';
import {DashboardLibraryClearComponent} from './library-clear/dashboard-library-clear.component';
import {DashboardLibraryDeleteComponent} from './library-delete/dashboard-library-delete.component';
import {DashboardLibraryEditComponent} from './library-edit/dashboard-library-edit.component';

const setup = async <T>(component: new (...args: any[]) => T, data: unknown) => {
    await TestBed.configureTestingModule({imports: [component], providers: [provideTranslateService()]}).compileComponents();
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('data', {data});
    fixture.detectChanges();
    return fixture.componentInstance;
};

describe('library modals', () => {
    it('clear requires at least one part and the typed name', async () => {
        const c = await setup(DashboardLibraryClearComponent, {library: {id: 'l1', title: 'My Lib'}});
        expect(c.isValid()).toBe(false);
        c.toggle(LibraryContent.TAGS);
        expect(c.isValid()).toBe(false);
        c.confirmText.set(' My Lib ');
        expect(c.isValid()).toBe(true);
        c.selectAll();
        expect(c.onSaveReturnValue().parts).toEqual([
            LibraryContent.BOOKS, LibraryContent.POSTS, LibraryContent.COLLECTIONS, LibraryContent.TAGS, LibraryContent.ARTISTS
        ]);
        c.selectNone();
        expect(c.isValid()).toBe(false);
    });

    it('delete requires the exact name', async () => {
        const c = await setup(DashboardLibraryDeleteComponent, {id: 'l1', title: 'My Lib'});
        c.confirmText.set('my lib');
        expect(c.isValid()).toBe(false);
        c.confirmText.set('My Lib');
        expect(c.isValid()).toBe(true);
    });

    it('edit prefills and requires a name', async () => {
        const c = await setup(DashboardLibraryEditComponent, {id: 'l1', title: 'Old', likesEnabled: false, dislikesEnabled: true});
        expect(c.libraryModel()).toEqual({title: 'Old', likesEnabled: false, dislikesEnabled: true});
        c.libraryModel.update(m => ({...m, title: '   '}));
        expect(c.isValid).toBe(false);
    });
});
