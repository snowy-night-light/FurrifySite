import {Component, inject, input, signal, Type, viewChild, ViewContainerRef, ComponentRef, ChangeDetectorRef} from '@angular/core';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {ModalComponent} from '../core/interface/modal-component.interface';
import {Observable} from 'rxjs';
import {UiToastService} from '../core/service/ui-toast.service';

@Component({
    selector: 'ui-modal-dialog',
    imports: [
        TranslatePipe
    ],
    templateUrl: './modal-dialog.component.html',
    styleUrl: './modal-dialog.component.css',
})
export class ModalDialogComponent<RETURN_TYPE, DATA> {
    private readonly toastService = inject(UiToastService);
    private readonly translate = inject(TranslateService);
    private readonly cdr = inject(ChangeDetectorRef);

    id: string = self.crypto.randomUUID();

    component = input<Type<ModalComponent<RETURN_TYPE>>>();

    onSave = input<(value: RETURN_TYPE) => Observable<boolean>>();
    onClose = input<() => void>();
    data = input<{data: DATA}>();
    titleKey = input<string>();

    boxClass = input<string>('modal-box overflow-visible focus:outline-none');
    backdropClass = input<string>('');
    showActions = input<boolean>(true);
    saveKey = input<string>('ui.modal.save');
    /** Extra classes of the confirm button, e.g. 'btn-error' for destructive actions. */
    saveClass = input<string>('btn-primary btn-secondary');

    isOpen = signal(false);
    isSaving = signal(false);

    container = viewChild('container', { read: ViewContainerRef });
    componentRef?: ComponentRef<ModalComponent<RETURN_TYPE>>;

    getIsInstanceValid(): boolean {
        const instance = this.componentRef?.instance;
        if (!instance || instance.isValid === undefined) return true;
        return typeof instance.isValid === 'function' ? instance.isValid() : instance.isValid;
    }

    openModal(): void {
        this.isOpen.set(true);
        const container = this.container();
        const componentClass = this.component();
        if (container && componentClass) {
            container.clear();
            this.componentRef = container.createComponent(componentClass);
            (this.componentRef.location.nativeElement as HTMLElement).classList.add('block');
            if (this.data()) {
                this.componentRef.setInput('data', this.data());
            }
            this.cdr.detectChanges();
        }
        (document.getElementById(this.id) as HTMLDialogElement).showModal();
    }

    closeModal(): void {
        const dialog = document.getElementById(this.id) as HTMLDialogElement;
        dialog.classList.add('!opacity-0');
        setTimeout(() => {
            dialog.close();
            dialog.classList.remove('!opacity-0');
        }, 200);
    }

    onDialogClose(): void {
        this.isOpen.set(false);
        const container = this.container();
        if (container) {
            container.clear();
        }
        this.componentRef = undefined;
    }

    handleSave(event: Event) {
        event.stopPropagation();
        event.preventDefault();

        if (!this.componentRef || !this.onSave()) return;

        const instance = this.componentRef.instance;

        if (!this.getIsInstanceValid()) {
            return;
        }

        if (!instance.onSaveReturnValue) {
            return;
        }

        const value = instance.onSaveReturnValue();
        const saveFn = this.onSave();

        if (saveFn) {
            this.isSaving.set(true);
            saveFn(value).subscribe({
                next: (success) => {
                    this.isSaving.set(false);
                    if (success) {
                        (document.getElementById(this.id) as HTMLDialogElement).close();
                    } else {
                        this.toastService.addToast({
                            iconClassList: ['bi', 'bi-exclamation-triangle'],
                            text: this.translate.instant('ui.modal.saveFailed'),
                            duration: 5000,
                            color: 'error'
                        });
                    }
                },
                complete: () => this.isSaving.set(false),
                error: (err) => {
                    this.isSaving.set(false);
                    const message = err?.error?.message || err?.message || this.translate.instant('ui.modal.saveFailed');
                    this.toastService.addToast({
                        iconClassList: ['bi', 'bi-exclamation-triangle'],
                        text: message,
                        duration: 5000,
                        color: 'error'
                    });
                }
            });
        }
    }
}
