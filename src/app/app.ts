import {Component, computed, inject, signal, TemplateRef, viewChild} from '@angular/core';
import {RouterOutlet} from '@angular/router';
import {LanguageData, NavbarComponent, NavbarRightAction, NavItem, NavUserItem} from '../ui/navbar/navbar.component';
import {AuthService} from '../shared/service/auth.service';
import {ToastQueueComponent} from '../ui/toast-queue/toast-queue.component';
import {WorkerTasksDropdownComponent} from './worker-tasks/worker-tasks-dropdown.component';
import {WorkerTasksService} from './worker-tasks/worker-tasks.service';

@Component({
    selector: 'app-root',
    imports: [RouterOutlet, NavbarComponent, ToastQueueComponent, WorkerTasksDropdownComponent],
    templateUrl: './app.html',
    styleUrl: './app.css'
})
export class App {
    protected readonly title = signal('FurrifySite');
    authService = inject(AuthService);
    private readonly workerTasksService = inject(WorkerTasksService);

    workerTasksDropdown = viewChild<TemplateRef<unknown>>('workerTasksDropdown');
    
    rightActions = computed<NavbarRightAction[]>(() => {
        const dropdownTemplate = this.workerTasksDropdown();

        if (!this.authService.isAuthenticated() || !dropdownTemplate) {
            return [];
        }

        return [{
            id: 'worker-tasks',
            ariaLabelKey: 'app.navbar.workerTasks.ariaLabel',
            iconClassList: ['bi', 'bi-server'],
            buttonClass: 'worker-tasks-btn',
            dropdownTemplate,
            dropdownClass: '!fixed !left-2 !right-2 !top-[72px] !w-auto sm:!absolute sm:!left-auto sm:!right-0 sm:!top-full sm:!w-96 p-0 shadow-[0_20px_60px_-10px_rgba(0,0,0,0.5)]',
            indicator: this.workerTasksService.hasActiveTasks()
                ? {type: 'spinner', colorClass: 'text-warning', labelKey: 'app.navbar.workerTasks.activeIndicator'}
                : undefined
        }];
    });

    languages: LanguageData[] = [
        {
            name: "English",
            languageCode: 'en-US',
            unicodeFlag: '🇺🇸'
        }
    ];

    userOptions: NavUserItem[] = [
        {
            textKey: 'app.navbar.logout',
            iconClassList: ['bi', 'bi-box-arrow-right'],
            onClick: () => {
                this.authService.logout();
            }
        }
    ];

    navItems: NavItem[] = [
        {
            nameKey: 'app.navbar.dashboard',
            route: '/dashboard',
            iconClassList: ['bi', 'bi-grid-1x2'],
            isRouteExact: false
        }
    ];
}
