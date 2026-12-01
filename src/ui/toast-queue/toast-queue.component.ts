import {Component, computed, effect, inject} from '@angular/core';
import { CommonModule } from '@angular/common';
import {UiToastService} from '../core/service/ui-toast.service';

export interface ToastItem {
    id?: string;
    iconClassList?: string[];
    text: string;
    originalText?: string;
    duration: number;
    color: 'info' | 'success' | 'error' | 'warning';
    count?: number;
}


@Component({
    selector: 'ui-toast-queue',
    imports: [CommonModule],
    templateUrl: './toast-queue.component.html',
    styleUrl: './toast-queue.component.css',
})
export class ToastQueueComponent {
    private readonly toastService = inject(UiToastService);

    queue = computed(() => this.toastService.getQueueSignal()().slice(-3));

    constructor() {
        effect(() => {
            const items = this.queue();
            const popover = document.getElementById('toast-popover');
            if (popover) {
                const popoverEl = popover as HTMLElement & { showPopover?: () => void; hidePopover?: () => void };
                if (items.length > 0) {
                    try { popoverEl.showPopover?.(); } catch(e) {}
                } else {
                    try { popoverEl.hidePopover?.(); } catch(e) {}
                }
            }
        });
    }
}
