import {Routes} from '@angular/router';
import {AuthComponent} from './auth/auth.component';
import {canActivateAuthRole, canActivateNoAuth} from '../shared/guard/auth.guard';
import {NotFoundComponent} from './not-found/not-found.component';
import {DashboardComponent} from './dashboard/dashboard.component';

export const routes: Routes = [
    {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
    },
    {
        path: 'dashboard',
        component: DashboardComponent,
        canActivate: [canActivateAuthRole],
        data: {
            redirect: '/login'
        },
        children: [
            {
                path: '',
                redirectTo: 'overview',
                pathMatch: 'full'
            },
            {
                path: 'overview',
                loadComponent: () => import('./dashboard/overview/dashboard-overview.component').then(m => m.DashboardOverviewComponent)
            },
            {
                path: 'libraries',
                loadComponent: () => import('./dashboard/libraries/dashboard-libraries.component').then(m => m.DashboardLibrariesComponent)
            },
            {
                path: ':libraryId/tags',
                loadComponent: () => import('./dashboard/tags/dashboard-tags.component').then(m => m.DashboardTagsComponent),
                children: [
                    {
                        path: '',
                        redirectTo: 'tab/tags',
                        pathMatch: 'full'
                    },
                    {
                        path: 'tab/tags',
                        loadComponent: () => import('./dashboard/tags/tabs/tag-tab/dashboard-tags-tab.component').then(m => m.DashboardTagsTabComponent)
                    },
                    {
                        path: 'tab/categories',
                        loadComponent: () => import('./dashboard/tags/tabs/tag-categories-tab/dashboard-tag-categories').then(m => m.DashboardTagCategories)
                    },
                    {
                        path: 'tab/aliases',
                        loadComponent: () => import('./dashboard/tags/tabs/tag-aliases-tab/dashboard-tag-aliases').then(m => m.DashboardTagAliases)
                    }
                ]
            },
            {
                path: ':libraryId/artists',
                loadComponent: () => import('./dashboard/artists/dashboard-artists.component').then(m => m.DashboardArtistsComponent)
            },
            {
                path: ':libraryId/books',
                loadComponent: () => import('./dashboard/books/dashboard-books.component').then(m => m.DashboardBooksComponent),
                children: [
                    {
                        path: '',
                        loadComponent: () => import('./dashboard/books/browse/dashboard-books-browse.component').then(m => m.DashboardBooksBrowseComponent)
                    },
                    {
                        path: ':bookId',
                        loadComponent: () => import('./dashboard/books/details/dashboard-book-details.component').then(m => m.DashboardBookDetailsComponent)
                    },
                    {
                        path: ':bookId/chapters/:chapterId',
                        loadComponent: () => import('./dashboard/books/chapter/dashboard-book-chapter.component').then(m => m.DashboardBookChapterComponent)
                    }
                ]
            },
            {
                path: 'workers/tasks',
                loadComponent: () => import('./dashboard/workers/tasks/list/dashboard-worker-tasks.component').then(m => m.DashboardWorkerTasksComponent)
            },
            {
                path: 'workers/tasks/plugin/imports/:id',
                loadComponent: () => import('./dashboard/workers/tasks/details/dashboard-worker-task-details.component').then(m => m.DashboardWorkerTaskDetailsComponent),
                data: { source: 'plugin-import' }
            },
            {
                path: 'workers/tasks/book/files/:id',
                loadComponent: () => import('./dashboard/workers/tasks/details/dashboard-worker-task-details.component').then(m => m.DashboardWorkerTaskDetailsComponent),
                data: { source: 'book-file-generation' }
            }
        ]
    },
    {
        path: 'login',
        component: AuthComponent,
        canActivate: [canActivateNoAuth],
        data: {
            redirect: '/'
        }
    },
    {
        path: '**',
        component: NotFoundComponent
    }
];
