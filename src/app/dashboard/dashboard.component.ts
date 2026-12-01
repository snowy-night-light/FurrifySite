import {Component, computed, inject, OnInit} from '@angular/core';
import {CommonModule} from '@angular/common';
import {RouterModule} from '@angular/router';
import {SidebarComponent, SidebarItem} from '../../ui/sidebar/sidebar.component';
import {DashboardLibrariesService} from './libraries/dashboard-libraries.service';

@Component({
    selector: 'app-dashboard',
    imports: [CommonModule, RouterModule, SidebarComponent],
    templateUrl: './dashboard.component.html',
    styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
    private readonly librariesService = inject(DashboardLibrariesService);

    librariesDataSet = this.librariesService.librariesDataSet;
    areLibrariesFetching = computed(() => this.librariesDataSet.getIsFetchingSignal()());
    librariesData = computed(() => this.librariesDataSet.getPageSignal()());

    sidebarItems = computed<SidebarItem[]>(() => {
        const items: SidebarItem[] = [
            {labelKey: 'app.dashboard.sidebar.navigation', isTitle: true},
            {
                labelKey: 'app.dashboard.sidebar.overview',
                iconClass: 'bi bi-bar-chart-fill',
                route: ['/dashboard/overview']
            },
            {labelKey: 'app.dashboard.sidebar.libraries', isTitle: true},
        ];

        if (this.areLibrariesFetching() && (!this.librariesData() || this.librariesData()?.content?.length === 0)) {
            items.push({ isLoading: true });
        } else {
            this.librariesData()?.content?.forEach(library => {
                if (this.librariesService.isRemoving(library.id)) {
                    items.push({
                        labelKey: (library.title ?? 'app.dashboard.sidebar.library'),
                        iconClass: 'bi bi-hourglass-split',
                        isDisabled: true,
                        children: [{labelKey: this.librariesService.removalState(library)?.phase === 'running' ? 'app.dashboard.libraries.removing' : 'app.dashboard.libraries.removalScheduled', isDisabled: true}]
                    });
                    return;
                }
                items.push({
                    labelKey: library.title ?? 'app.dashboard.sidebar.library', iconClass: 'bi bi-folder2',
                    children: [
                        {labelKey: 'app.dashboard.sidebar.collections', iconClass: 'bi bi-collection'},
                        {labelKey: 'app.dashboard.sidebar.posts', iconClass: 'bi bi-file-earmark-text'},
                        {labelKey: 'app.dashboard.sidebar.tags', iconClass: 'bi bi-tags', route: ['/dashboard', library.id, 'tags']},
                        {labelKey: 'app.dashboard.sidebar.artists', iconClass: 'bi bi-palette', route: ['/dashboard', library.id, 'artists']},
                        {labelKey: 'app.dashboard.sidebar.books', iconClass: 'bi bi-book', route: ['/dashboard', library.id, 'books']},
                        {labelKey: 'app.dashboard.sidebar.brokers', iconClass: 'bi bi-robot', isDisabled: true}
                    ]
                });
            });
        }

        items.push(
            {isDivider: true},
            {labelKey: 'app.dashboard.sidebar.manageLibraries', iconClass: 'bi bi-gear', textClass: 'text-primary', route: ['/dashboard/libraries']}
        );

        return items;
    });

    ngOnInit(): void {
        this.fetchLibraries();
    }

    fetchLibraries() {
        this.librariesService.refresh();
    }
}
