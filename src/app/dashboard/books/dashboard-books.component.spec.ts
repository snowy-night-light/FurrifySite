import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DashboardBooksComponent } from './dashboard-books.component';

describe('Books', () => {
    let component: DashboardBooksComponent;
    let fixture: ComponentFixture<DashboardBooksComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DashboardBooksComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(DashboardBooksComponent);
        component = fixture.componentInstance;
        await fixture.whenStable();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });
});
