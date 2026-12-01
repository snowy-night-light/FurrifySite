import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DashboardBooksImportComponent } from './dashboard-books-import.component';
import { provideTranslateService } from '@ngx-translate/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { DashboardBooksService } from '../dashboard-books.service';
import { WorkerTasksService } from '../../../worker-tasks/worker-tasks.service';
import { AuthService } from '../../../../shared/service/auth.service';
import { of } from 'rxjs';
import { signal } from '@angular/core';

describe('DashboardBooksImportComponent', () => {
    let component: DashboardBooksImportComponent;
    let fixture: ComponentFixture<DashboardBooksImportComponent>;
    let booksService: DashboardBooksService;
    let workerTasksService: WorkerTasksService;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DashboardBooksImportComponent],
            providers: [
                provideTranslateService(),
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: AuthService, useValue: { isAuthenticated: signal(false), username: signal('test'), avatarUrl: signal(''), logout: () => {} } }
            ]
        }).compileComponents();

        booksService = TestBed.inject(DashboardBooksService);
        workerTasksService = TestBed.inject(WorkerTasksService);

        vi.spyOn(workerTasksService, 'getInstalledPlugins').mockReturnValue(
            of([
                { provider: 'test-plugin', name: 'Test Plugin', allowedExtensions: ['.zip', '.cbz'] }
            ])
        );

        fixture = TestBed.createComponent(DashboardBooksImportComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should disable form controls and fieldset when uploading', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const testFile = new File(['dummy content'], 'test.zip', { type: 'application/zip' });
        component['selectedFiles'].set([testFile]);
        component.importModel.update(m => ({
            ...m,
            provider: 'test-plugin',
            files: 'test.zip'
        }));

        fixture.detectChanges();
        await fixture.whenStable();

        const fieldset = fixture.nativeElement.querySelector('fieldset') as HTMLFieldSetElement;
        const fileInput = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
        const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
        const dateInput = fixture.nativeElement.querySelector('input[type="datetime-local"]') as HTMLInputElement;
        const checkbox = fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement;
        const refreshButton = fixture.nativeElement.querySelector('.refresh-btn') as HTMLButtonElement;

        // Before upload
        expect(component.isUploading()).toBe(false);
        expect(fieldset.disabled).toBe(false);
        expect(fileInput.disabled).toBe(false);
        expect(select.disabled).toBe(false);
        expect(dateInput.disabled).toBe(false);
        expect(checkbox.disabled).toBe(false);
        expect(refreshButton.disabled).toBe(false);

        booksService.uploadProgress.set({
            percentage: 50,
            loadedBytes: 500,
            totalBytes: 1000,
            currentFileName: 'test.zip',
            currentFileIndex: 1,
            totalFiles: 1,
            status: 'uploading'
        });

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.isUploading()).toBe(true);
        expect(fieldset.disabled).toBe(true);
        expect(fileInput.disabled).toBe(true);
        expect(select.disabled).toBe(true);
        expect(dateInput.disabled).toBe(true);
        expect(checkbox.disabled).toBe(true);
        expect(refreshButton.disabled).toBe(true);
    });
});
