import {Injectable, signal} from '@angular/core';
import {ToastItem} from '../../toast-queue/toast-queue.component';

@Injectable({
    providedIn: 'root'
})
export class UiToastService {
    private queue = signal<ToastItem[]>([]);
    private timeoutIds = new Map<string, ReturnType<typeof setTimeout>>();

    addToast(toastItem: ToastItem) {
        const currentQueue = this.queue();
        const lastItem = currentQueue.length > 0 ? currentQueue[currentQueue.length - 1] : undefined;
        const originalText = toastItem.originalText ?? toastItem.text;

        // If the same text toast occurs in a row with the last active toast
        if (lastItem && (lastItem.originalText ?? lastItem.text) === originalText && lastItem.color === toastItem.color) {
            const count = (lastItem.count ?? 1) + 1;
            const updatedItem: ToastItem = {
                ...lastItem,
                originalText: lastItem.originalText ?? lastItem.text,
                count,
                duration: toastItem.duration
            };

            // Clear the previous timeout so it stays visible for duration of the latest occurrence
            if (lastItem.id && this.timeoutIds.has(lastItem.id)) {
                clearTimeout(this.timeoutIds.get(lastItem.id));
                this.timeoutIds.delete(lastItem.id);
            }

            this.queue.update(queue => [...queue.slice(0, -1), updatedItem]);

            const timeoutId = setTimeout(() => {
                this.removeToast(updatedItem.id!);
            }, toastItem.duration);
            this.timeoutIds.set(updatedItem.id!, timeoutId);
            return;
        }

        const id = toastItem.id || self.crypto.randomUUID();
        const newItem: ToastItem = {
            ...toastItem,
            id,
            originalText,
            count: 1
        };

        this.queue.update(queue => [...queue, newItem]);

        const timeoutId = setTimeout(() => {
            this.removeToast(newItem.id!);
        }, newItem.duration);
        this.timeoutIds.set(newItem.id!, timeoutId);
    }

    removeToast(id: string) {
        if (this.timeoutIds.has(id)) {
            clearTimeout(this.timeoutIds.get(id));
            this.timeoutIds.delete(id);
        }
        this.queue.update(queue => queue.filter(item => item.id !== id));
    }

    getQueueSignal() {
        return this.queue.asReadonly();
    }
}
